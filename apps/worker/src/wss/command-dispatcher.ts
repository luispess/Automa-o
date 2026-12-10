import crypto from "node:crypto";
import type { Pool } from "pg";
import type { StorageClient } from "@automator/shared";
import type { WssDeviceGateway, WssEnvelope } from "./gateway.js";

export type LocalCommandOperation = "read_file" | "write_file" | "delete_file" | "run_repo_check";

export interface DispatchLocalCommandInput {
  userId: string;
  taskId: string;
  agentId: string;
  deviceId: string;
  operation: LocalCommandOperation;
  targetPath: string;
  expectedBeforeHash?: string | null;
  stagingR2Key?: string;
  repoCheckCommand?: string;
  timeoutMs?: number;
}

export interface LocalCommandResultPayload {
  taskId: string;
  commandId: string;
  status: "ok" | "error";
  errorCode: string | null;
  beforeHash: string | null;
  afterHash: string | null;
  outputTruncated: boolean;
  output: string;
  readPresignedR2Key?: string;
}

export class WssCommandDispatcher {
  private readonly pending = new Map<
    string,
    {
      resolve: (res: LocalCommandResultPayload) => void;
      reject: (err: Error) => void;
      timer: NodeJS.Timeout;
    }
  >();

  constructor(
    private readonly pool: Pool,
    private readonly gateway: WssDeviceGateway,
    private readonly storage: StorageClient
  ) {
    this.gateway.onCommandResult((_deviceId, envelope) => {
      this.handleResultEnvelope(envelope);
    });
  }

  private handleResultEnvelope(envelope: WssEnvelope): void {
    const payload = envelope.payload as unknown as LocalCommandResultPayload;
    if (!payload?.commandId) return;

    const waiter = this.pending.get(payload.commandId);
    if (!waiter) return;

    clearTimeout(waiter.timer);
    this.pending.delete(payload.commandId);
    waiter.resolve(payload);
  }

  async dispatch(input: DispatchLocalCommandInput): Promise<LocalCommandResultPayload> {
    const session = this.gateway.getConnectedDevice(input.deviceId);
    if (!session) {
      throw new Error(`DEVICE_OFFLINE:${input.deviceId}`);
    }

    const commandId = crypto.randomUUID();
    const timeoutMs = Math.min(Math.max(1000, input.timeoutMs ?? 30_000), 120_000);

    // Gera presigned URL R2 quando houver transferência de conteúdo (nunca envia binário inline no WSS)
    let presignedUrl: string | null = null;
    let transferR2Key: string | null = null;

    if (input.operation === "write_file") {
      if (!input.stagingR2Key) {
        throw new Error("STAGING_R2_KEY_REQUIRED_FOR_WRITE");
      }
      transferR2Key = input.stagingR2Key;
      presignedUrl = await this.storage.getPresignedReadUrl(input.stagingR2Key, 300);
    } else if (input.operation === "read_file") {
      transferR2Key = `transfers/${input.userId}/${input.taskId}/${commandId}.bin`;
      presignedUrl = await this.storage.getPresignedPutUrl(transferR2Key, 300);
    }

    const resultPromise = new Promise<LocalCommandResultPayload>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(commandId);
        reject(new Error(`WSS_COMMAND_TIMEOUT:${commandId}`));
      }, timeoutMs);

      this.pending.set(commandId, { resolve, reject, timer });
    });

    this.gateway.sendSignedEnvelope(session, "command", {
      taskId: input.taskId,
      commandId,
      operation: input.operation,
      targetPath: input.targetPath,
      expectedBeforeHash: input.expectedBeforeHash ?? null,
      presignedUrl,
      transferR2Key,
      repoCheckCommand: input.repoCheckCommand ?? null,
      timeoutMs,
    });

    const result = await resultPromise;

    await this.pool.query(
      `INSERT INTO audit_log (user_id, task_id, agent_id, action, outcome, integration, target, before_hash, after_hash, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)`,
      [
        input.userId,
        input.taskId,
        input.agentId,
        `local_${input.operation}`,
        result.status === "ok" ? "executed" : "failed",
        session.device.platform === "android_termux" ? "local_phone" : "local_pc",
        input.targetPath,
        result.beforeHash,
        result.afterHash,
        JSON.stringify({
          deviceId: input.deviceId,
          commandId,
          errorCode: result.errorCode,
        }),
      ]
    );

    if (transferR2Key && input.operation === "read_file") {
      result.readPresignedR2Key = transferR2Key;
    }

    return result;
  }

  cancelAllPending(reason = "KILL_SWITCH"): void {
    for (const [commandId, waiter] of this.pending.entries()) {
      clearTimeout(waiter.timer);
      waiter.reject(new Error(`COMMAND_CANCELLED:${reason}:${commandId}`));
    }
    this.pending.clear();
  }
}
