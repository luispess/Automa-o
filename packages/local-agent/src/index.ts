import crypto from "node:crypto";
import fs from "node:fs";
import WebSocket from "ws";
import { LocalAgentHeartbeatMonitor } from "./heartbeat/monitor.js";
import {
  LocalGuardError,
  resolveAndGuardLocalPath,
  verifyToctouBeforeHash,
} from "./local-guard.js";
import { runAllowlistedRepoCheck } from "./local-repo-runner.js";
import {
  streamLocalFileToPresignedUrl,
  streamPresignedUrlToLocalFile,
} from "./r2-stream-transfer.js";

const PROTOCOL_VERSION = "1.0.0";
const MAX_FRAME_BYTES = 256 * 1024;

export interface LocalAgentConfig {
  wssUrl: string;
  deviceId: string;
  deviceToken: string;
  deviceSecret: string;
  allowedRoot: string;
  reconnectBaseMs?: number;
}

interface SignedEnvelope {
  version: "1.0.0";
  type: "command" | "result" | "heartbeat" | "cancel";
  messageId: string;
  timestamp: number;
  signature: string;
  payload: Record<string, unknown>;
}

function signEnvelope(deviceSecret: string, unsigned: Omit<SignedEnvelope, "signature">): string {
  const canonical = JSON.stringify({
    version: unsigned.version,
    type: unsigned.type,
    messageId: unsigned.messageId,
    timestamp: unsigned.timestamp,
    payload: unsigned.payload,
  });
  return crypto.createHmac("sha256", deviceSecret).update(canonical).digest("hex");
}

export class LocalAgentDaemon {
  private ws: WebSocket | null = null;
  private heartbeat: LocalAgentHeartbeatMonitor | null = null;
  private activeAbortController: AbortController | null = null;
  private stopped = false;
  private reconnectAttempt = 0;

  constructor(private readonly config: LocalAgentConfig) {}

  private sendSigned(type: SignedEnvelope["type"], payload: Record<string, unknown>): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const unsigned: Omit<SignedEnvelope, "signature"> = {
      version: PROTOCOL_VERSION,
      type,
      messageId: crypto.randomUUID(),
      timestamp: Date.now(),
      payload,
    };
    const signature = signEnvelope(this.config.deviceSecret, unsigned);
    this.ws.send(JSON.stringify({ ...unsigned, signature }));
  }

  async connectOnce(): Promise<void> {
    const timestamp = String(Date.now());
    const signature = crypto
      .createHmac("sha256", this.config.deviceSecret)
      .update(`${this.config.deviceId}:${timestamp}:${PROTOCOL_VERSION}`)
      .digest("hex");

    const ws = new WebSocket(this.config.wssUrl, {
      maxPayload: MAX_FRAME_BYTES,
      headers: {
        "X-Device-Id": this.config.deviceId,
        "X-Device-Token": this.config.deviceToken,
        "X-Protocol-Version": PROTOCOL_VERSION,
        "X-Timestamp": timestamp,
        "X-Signature": signature,
      },
    });
    this.ws = ws;

    this.heartbeat = new LocalAgentHeartbeatMonitor(
      this.config.deviceId,
      (snap) => this.sendSigned("heartbeat", { ...snap }),
      () => ws.close(4001, "CLIENT_HEARTBEAT_STALE")
    );

    ws.on("open", () => {
      this.reconnectAttempt = 0;
      this.heartbeat?.start();
    });

    ws.on("message", (raw) => {
      void this.handleMessage(raw.toString("utf8"));
    });

    ws.on("close", (code) => {
      this.heartbeat?.stop();
      // 4001 = revogado/inválido: não reconectar automaticamente
      if (this.stopped || code === 4001) return;
      const delay = Math.min(30_000, (this.config.reconnectBaseMs ?? 1000) * Math.pow(2, this.reconnectAttempt++));
      setTimeout(() => {
        if (!this.stopped) void this.connectOnce();
      }, delay);
    });
  }

  private async handleMessage(rawJson: string): Promise<void> {
    let envelope: SignedEnvelope;
    try {
      envelope = JSON.parse(rawJson) as SignedEnvelope;
    } catch {
      return;
    }

    const { signature, ...unsigned } = envelope;
    if (signEnvelope(this.config.deviceSecret, unsigned) !== signature) {
      this.ws?.close(4003, "INVALID_SERVER_SIGNATURE");
      return;
    }

    this.heartbeat?.recordServerAck();

    if (envelope.type === "cancel") {
      this.activeAbortController?.abort("KILL_SWITCH");
      return;
    }

    if (envelope.type === "command") {
      await this.executeCommand(envelope.payload);
    }
  }

  private async executeCommand(payload: Record<string, unknown>): Promise<void> {
    const taskId = String(payload.taskId ?? "");
    const commandId = String(payload.commandId ?? "");
    const operation = String(payload.operation ?? "");
    const targetPath = String(payload.targetPath ?? "");
    const expectedBeforeHash =
      typeof payload.expectedBeforeHash === "string" ? payload.expectedBeforeHash : null;
    const presignedUrl = typeof payload.presignedUrl === "string" ? payload.presignedUrl : null;
    const repoCheckCommand =
      typeof payload.repoCheckCommand === "string" ? payload.repoCheckCommand : "git_status";
    const timeoutMs = typeof payload.timeoutMs === "number" ? payload.timeoutMs : 30_000;

    const controller = new AbortController();
    this.activeAbortController = controller;
    this.heartbeat?.setActiveCommand(commandId);

    try {
      if (operation === "read_file") {
        if (!presignedUrl) throw new Error("ERR_MISSING_PRESIGNED_URL");
        const res = await streamLocalFileToPresignedUrl({
          rawTargetPath: targetPath,
          allowedRoot: this.config.allowedRoot,
          presignedPutUrl: presignedUrl,
        });
        this.sendSigned("result", {
          taskId,
          commandId,
          status: "ok",
          errorCode: null,
          beforeHash: res.beforeHash,
          afterHash: res.beforeHash,
          outputTruncated: false,
          output: `Uploaded ${res.byteSize} bytes to R2`,
        });
      } else if (operation === "write_file") {
        if (!presignedUrl) throw new Error("ERR_MISSING_PRESIGNED_URL");
        const res = await streamPresignedUrlToLocalFile({
          rawTargetPath: targetPath,
          allowedRoot: this.config.allowedRoot,
          presignedGetUrl: presignedUrl,
          expectedBeforeHash,
        });
        this.sendSigned("result", {
          taskId,
          commandId,
          status: "ok",
          errorCode: null,
          beforeHash: res.beforeHash,
          afterHash: res.afterHash,
          outputTruncated: false,
          output: "File written atomically",
        });
      } else if (operation === "delete_file") {
        const canonical = resolveAndGuardLocalPath(targetPath, this.config.allowedRoot);
        const stat = fs.lstatSync(canonical);
        if (stat.isDirectory()) {
          throw new LocalGuardError("ERR_DIRECTORY_DELETE_FORBIDDEN", "Directory deletion forbidden");
        }
        const beforeHash = await verifyToctouBeforeHash(canonical, expectedBeforeHash);
        fs.unlinkSync(canonical);
        this.sendSigned("result", {
          taskId,
          commandId,
          status: "ok",
          errorCode: null,
          beforeHash,
          afterHash: null,
          outputTruncated: false,
          output: "File deleted after R2 quarantine",
        });
      } else if (operation === "run_repo_check") {
        const checkRes = await runAllowlistedRepoCheck({
          repoSubdir: targetPath || ".",
          allowedRoot: this.config.allowedRoot,
          checkId: repoCheckCommand,
          timeoutMs,
          abortSignal: controller.signal,
        });
        this.sendSigned("result", {
          taskId,
          commandId,
          status: checkRes.exitCode === 0 ? "ok" : "error",
          errorCode: checkRes.exitCode === 0 ? null : `EXIT_${checkRes.exitCode}`,
          beforeHash: null,
          afterHash: null,
          outputTruncated: checkRes.outputTruncated,
          output: checkRes.output,
        });
      } else {
        throw new Error(`ERR_UNKNOWN_OPERATION:${operation}`);
      }
    } catch (err) {
      const code =
        err instanceof LocalGuardError
          ? err.code
          : err instanceof Error
            ? err.message.split(":")[0]
            : "ERR_LOCAL_COMMAND_FAILED";
      this.sendSigned("result", {
        taskId,
        commandId,
        status: "error",
        errorCode: code,
        beforeHash: null,
        afterHash: null,
        outputTruncated: false,
        output: err instanceof Error ? err.message : String(err),
      });
    } finally {
      this.heartbeat?.setActiveCommand(null);
      this.activeAbortController = null;
    }
  }

  stop(): void {
    this.stopped = true;
    this.heartbeat?.stop();
    this.ws?.close(1000, "AGENT_STOPPED");
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const daemon = new LocalAgentDaemon({
    wssUrl: process.env.WSS_PUBLIC_URL ?? "",
    deviceId: process.env.DEVICE_ID ?? "",
    deviceToken: process.env.DEVICE_TOKEN ?? "",
    deviceSecret: process.env.DEVICE_SECRET ?? "",
    allowedRoot: process.env.LOCAL_AGENT_ALLOWED_ROOT ?? process.cwd(),
  });
  void daemon.connectOnce();
}
