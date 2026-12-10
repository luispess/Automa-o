import crypto from "node:crypto";
import type { IncomingMessage, Server as HttpServer } from "node:http";
import type { Server as HttpsServer } from "node:https";
import type { Pool } from "pg";
import { WebSocketServer, WebSocket, type RawData } from "ws";
import { SecretBox } from "@automator/shared";

export const WSS_PROTOCOL_VERSION = "1.0.0";
export const MAX_WSS_FRAME_BYTES = 256 * 1024; // 256 KB
export const MAX_CLOCK_DRIFT_MS = 30_000; // ±30s
export const HEARTBEAT_INTERVAL_MS = 30_000; // 30s
export const HEARTBEAT_TIMEOUT_MS = 90_000; // 90s

export type WssMessageType = "command" | "result" | "heartbeat" | "cancel";

export interface WssEnvelope<T = Record<string, unknown>> {
  version: "1.0.0";
  type: WssMessageType;
  messageId: string;
  timestamp: number;
  signature: string;
  payload: T;
}

export interface AuthenticatedDeviceRecord {
  id: string;
  userId: string;
  name: string;
  platform: string;
  allowedRoot: string;
  deviceSecret: string;
}

export interface ConnectedDeviceSession {
  device: AuthenticatedDeviceRecord;
  socket: WebSocket;
  lastHeartbeatAt: number;
}

export function computeHandshakeSignature(
  deviceSecret: string,
  deviceId: string,
  timestamp: string,
  protocolVersion: string
): string {
  return crypto
    .createHmac("sha256", deviceSecret)
    .update(`${deviceId}:${timestamp}:${protocolVersion}`)
    .digest("hex");
}

export function computeEnvelopeSignature(
  deviceSecret: string,
  envelope: Omit<WssEnvelope, "signature">
): string {
  const canonical = JSON.stringify({
    version: envelope.version,
    type: envelope.type,
    messageId: envelope.messageId,
    timestamp: envelope.timestamp,
    payload: envelope.payload,
  });
  return crypto.createHmac("sha256", deviceSecret).update(canonical).digest("hex");
}

export function timingSafeHexEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length || !/^[0-9a-f]+$/i.test(a) || !/^[0-9a-f]+$/i.test(b)) {
    return false;
  }
  return crypto.timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
}

export class WssDeviceGateway {
  private readonly wss: WebSocketServer;
  private readonly sessions = new Map<string, ConnectedDeviceSession>();
  private readonly secretBox: SecretBox;
  private heartbeatSweepTimer: NodeJS.Timeout | null = null;
  private onResultCallback?: (deviceId: string, envelope: WssEnvelope) => void;

  constructor(
    private readonly pool: Pool,
    masterKeyHex: string,
    server?: HttpServer | HttpsServer
  ) {
    this.secretBox = new SecretBox(masterKeyHex);
    this.wss = new WebSocketServer({
      ...(server ? { server } : { noServer: true }),
      maxPayload: MAX_WSS_FRAME_BYTES,
    });

    this.wss.on("connection", (socket, request) => {
      void this.handleConnection(socket, request);
    });
  }

  onCommandResult(cb: (deviceId: string, envelope: WssEnvelope) => void): void {
    this.onResultCallback = cb;
  }

  getConnectedDevice(deviceId: string): ConnectedDeviceSession | undefined {
    return this.sessions.get(deviceId);
  }

  get connectedCount(): number {
    return this.sessions.size;
  }

  startHeartbeatMonitor(): void {
    if (this.heartbeatSweepTimer) return;
    this.heartbeatSweepTimer = setInterval(() => {
      const now = Date.now();
      for (const [deviceId, session] of this.sessions.entries()) {
        if (now - session.lastHeartbeatAt > HEARTBEAT_TIMEOUT_MS) {
          session.socket.close(4001, "HEARTBEAT_TIMEOUT");
          this.sessions.delete(deviceId);
          void this.markDeviceOffline(deviceId);
        } else if (session.socket.readyState === WebSocket.OPEN) {
          this.sendSignedEnvelope(session, "heartbeat", {
            serverTime: now,
            intervalMs: HEARTBEAT_INTERVAL_MS,
          });
        }
      }
    }, HEARTBEAT_INTERVAL_MS);
  }

  stopHeartbeatMonitor(): void {
    if (this.heartbeatSweepTimer) {
      clearInterval(this.heartbeatSweepTimer);
      this.heartbeatSweepTimer = null;
    }
  }

  private async markDeviceOffline(deviceId: string): Promise<void> {
    await this.pool
      .query(
        "UPDATE devices SET status = 'offline' WHERE id = $1 AND status = 'online'",
        [deviceId]
      )
      .catch(() => undefined);
  }

  async authenticateHandshake(headers: IncomingMessage["headers"]): Promise<
    | { ok: true; device: AuthenticatedDeviceRecord }
    | { ok: false; closeCode: 4001 | 4003 | 4004; reason: string }
  > {
    const deviceId = String(headers["x-device-id"] ?? "").trim();
    const deviceToken = String(headers["x-device-token"] ?? "").trim();
    const protocolVersion = String(headers["x-protocol-version"] ?? "").trim();
    const timestampRaw = String(headers["x-timestamp"] ?? "").trim();
    const signature = String(headers["x-signature"] ?? "").trim();

    if (protocolVersion !== WSS_PROTOCOL_VERSION) {
      return { ok: false, closeCode: 4004, reason: "INCOMPATIBLE_PROTOCOL_VERSION" };
    }

    if (!deviceId || !deviceToken || !timestampRaw || !signature) {
      return { ok: false, closeCode: 4001, reason: "MISSING_AUTH_HEADERS" };
    }

    const timestampMs = Number(timestampRaw);
    if (!Number.isFinite(timestampMs) || Math.abs(Date.now() - timestampMs) > MAX_CLOCK_DRIFT_MS) {
      return { ok: false, closeCode: 4003, reason: "CLOCK_DRIFT_EXCEEDED" };
    }

    const tokenHash = crypto.createHash("sha256").update(deviceToken, "utf8").digest("hex");
    const res = await this.pool.query<{
      id: string;
      user_id: string;
      name: string;
      platform: string;
      allowed_root: string;
      token_hash: string;
      device_secret_encrypted: string;
      status: string;
      revoked_at: Date | null;
    }>(
      `SELECT id, user_id, name, platform, allowed_root, token_hash, device_secret_encrypted, status, revoked_at
       FROM devices
       WHERE id = $1`,
      [deviceId]
    );

    const row = res.rows[0];
    if (!row || row.revoked_at !== null || row.status === "revoked") {
      return { ok: false, closeCode: 4001, reason: "DEVICE_INVALID_OR_REVOKED" };
    }

    if (!timingSafeHexEqual(tokenHash, row.token_hash)) {
      return { ok: false, closeCode: 4001, reason: "INVALID_DEVICE_TOKEN" };
    }

    const deviceSecret = this.secretBox.decrypt(row.device_secret_encrypted);
    const expectedSig = computeHandshakeSignature(
      deviceSecret,
      deviceId,
      timestampRaw,
      protocolVersion
    );

    if (!timingSafeHexEqual(signature, expectedSig)) {
      return { ok: false, closeCode: 4003, reason: "INVALID_HMAC_SIGNATURE" };
    }

    return {
      ok: true,
      device: {
        id: row.id,
        userId: row.user_id,
        name: row.name,
        platform: row.platform,
        allowedRoot: row.allowed_root,
        deviceSecret,
      },
    };
  }

  async handleConnection(socket: WebSocket, request: IncomingMessage): Promise<void> {
    const authRes = await this.authenticateHandshake(request.headers);
    if (!authRes.ok) {
      socket.close(authRes.closeCode, authRes.reason);
      return;
    }

    const { device } = authRes;
    const previous = this.sessions.get(device.id);
    if (previous) {
      previous.socket.close(4001, "SUPERSEDED_BY_NEW_SESSION");
    }

    const session: ConnectedDeviceSession = {
      device,
      socket,
      lastHeartbeatAt: Date.now(),
    };
    this.sessions.set(device.id, session);

    await this.pool.query(
      "UPDATE devices SET status = 'online', last_seen_at = NOW() WHERE id = $1",
      [device.id]
    );

    socket.on("message", (raw: RawData) => {
      void this.handleIncomingFrame(session, raw);
    });

    socket.on("close", () => {
      const current = this.sessions.get(device.id);
      if (current?.socket === socket) {
        this.sessions.delete(device.id);
        void this.markDeviceOffline(device.id);
      }
    });
  }

  private async handleIncomingFrame(session: ConnectedDeviceSession, raw: RawData): Promise<void> {
    const byteLength = Buffer.isBuffer(raw)
      ? raw.byteLength
      : Array.isArray(raw)
        ? raw.reduce((acc, b) => acc + b.byteLength, 0)
        : raw.byteLength;

    if (byteLength > MAX_WSS_FRAME_BYTES) {
      session.socket.close(4004, "FRAME_SIZE_EXCEEDED");
      this.sessions.delete(session.device.id);
      return;
    }

    let envelope: WssEnvelope;
    try {
      envelope = JSON.parse(raw.toString("utf8")) as WssEnvelope;
    } catch {
      session.socket.close(4004, "MALFORMED_JSON_FRAME");
      return;
    }

    if (envelope.version !== WSS_PROTOCOL_VERSION) {
      session.socket.close(4004, "INCOMPATIBLE_PROTOCOL_VERSION");
      return;
    }

    if (Math.abs(Date.now() - Number(envelope.timestamp)) > MAX_CLOCK_DRIFT_MS) {
      session.socket.close(4003, "FRAME_CLOCK_DRIFT_EXCEEDED");
      return;
    }

    const { signature, ...unsigned } = envelope;
    const expectedSig = computeEnvelopeSignature(session.device.deviceSecret, unsigned);
    if (!timingSafeHexEqual(signature, expectedSig)) {
      session.socket.close(4003, "INVALID_FRAME_SIGNATURE");
      return;
    }

    session.lastHeartbeatAt = Date.now();
    await this.pool
      .query("UPDATE devices SET last_seen_at = NOW() WHERE id = $1", [session.device.id])
      .catch(() => undefined);

    if (envelope.type === "result" && this.onResultCallback) {
      this.onResultCallback(session.device.id, envelope);
    }
  }

  sendSignedEnvelope<T extends Record<string, unknown>>(
    session: ConnectedDeviceSession,
    type: WssMessageType,
    payload: T
  ): WssEnvelope<T> {
    const unsigned: Omit<WssEnvelope<T>, "signature"> = {
      version: WSS_PROTOCOL_VERSION,
      type,
      messageId: crypto.randomUUID(),
      timestamp: Date.now(),
      payload,
    };
    const signature = computeEnvelopeSignature(session.device.deviceSecret, unsigned);
    const full: WssEnvelope<T> = { ...unsigned, signature };
    const serialized = JSON.stringify(full);

    if (Buffer.byteLength(serialized, "utf8") > MAX_WSS_FRAME_BYTES) {
      throw new Error("OUTBOUND_FRAME_EXCEEDS_256KB");
    }

    session.socket.send(serialized);
    return full;
  }

  disconnectRevokedDevice(deviceId: string): boolean {
    const session = this.sessions.get(deviceId);
    if (!session) return false;
    session.socket.close(4001, "DEVICE_REVOKED");
    this.sessions.delete(deviceId);
    return true;
  }

  async broadcastCancelAll(reason = "KILL_SWITCH"): Promise<number> {
    let notified = 0;
    for (const session of this.sessions.values()) {
      if (session.socket.readyState === WebSocket.OPEN) {
        this.sendSignedEnvelope(session, "cancel", {
          reason,
          taskId: null,
        });
        notified++;
      }
    }
    return notified;
  }

  async close(): Promise<void> {
    this.stopHeartbeatMonitor();
    for (const session of this.sessions.values()) {
      session.socket.close(1001, "SERVER_SHUTDOWN");
    }
    this.sessions.clear();
    await new Promise<void>((resolve) => this.wss.close(() => resolve()));
  }
}
