import crypto from "node:crypto";
import { createServer } from "node:http";
import WebSocket from "ws";
import { describe, expect, it, vi } from "vitest";
import { SecretBox } from "../../packages/shared/src/crypto/aes.js";
import {
  WSS_PROTOCOL_VERSION,
  WssDeviceGateway,
  computeEnvelopeSignature,
  computeHandshakeSignature,
} from "../../apps/worker/src/wss/gateway.js";

describe("Fase 5 — Integração E2E WSS Gateway (HMAC, drift >30s, 256KB, revogação 4001 e Kill Switch)", () => {
  it("valida handshake HMAC, rejeita drift >30s com 4003, propaga Kill Switch cancel e fecha em 4001 na revogação", async () => {
    const masterKey = crypto.randomBytes(32).toString("hex");
    const box = new SecretBox(masterKey);
    const deviceId = "55555555-5555-5555-5555-555555555555";
    const deviceToken = "devtok_e2e_valid_token";
    const deviceSecret = crypto.randomBytes(32).toString("hex");
    const tokenHash = crypto.createHash("sha256").update(deviceToken).digest("hex");
    const encryptedSecret = box.encrypt(deviceSecret);

    const pool = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes("FROM devices")) {
          return {
            rows: [
              {
                id: deviceId,
                user_id: "u-1",
                name: "Pixel Termux",
                platform: "android_termux",
                allowed_root: "/workspace",
                token_hash: tokenHash,
                device_secret_encrypted: encryptedSecret,
                status: "offline",
                revoked_at: null,
              },
            ],
          };
        }
        return { rows: [], rowCount: 1 };
      }),
    } as unknown as ConstructorParameters<typeof WssDeviceGateway>[0];

    const httpServer = createServer();
    const gateway = new WssDeviceGateway(pool, masterKey, httpServer);

    await new Promise<void>((resolve) => httpServer.listen(0, "127.0.0.1", () => resolve()));
    const address = httpServer.address() as { port: number };
    const wsUrl = `ws://127.0.0.1:${address.port}`;

    try {
      // 1. Handshake com clock drift > 30s deve fechar com 4003
      const staleTs = String(Date.now() - 45_000);
      const staleSig = computeHandshakeSignature(deviceSecret, deviceId, staleTs, WSS_PROTOCOL_VERSION);
      const staleCode = await new Promise<number>((resolve) => {
        const wsBad = new WebSocket(wsUrl, {
          headers: {
            "X-Device-Id": deviceId,
            "X-Device-Token": deviceToken,
            "X-Protocol-Version": WSS_PROTOCOL_VERSION,
            "X-Timestamp": staleTs,
            "X-Signature": staleSig,
          },
        });
        wsBad.on("close", (code) => resolve(code));
      });
      expect(staleCode).toBe(4003);

      // 2. Handshake válido conecta e recebe mensagem cancel do Kill Switch
      const validTs = String(Date.now());
      const validSig = computeHandshakeSignature(deviceSecret, deviceId, validTs, WSS_PROTOCOL_VERSION);
      const wsGood = new WebSocket(wsUrl, {
        headers: {
          "X-Device-Id": deviceId,
          "X-Device-Token": deviceToken,
          "X-Protocol-Version": WSS_PROTOCOL_VERSION,
          "X-Timestamp": validTs,
          "X-Signature": validSig,
        },
      });

      await new Promise<void>((resolve) => wsGood.on("open", () => resolve()));
      // Aguarda registro da sessão no servidor
      await new Promise((r) => setTimeout(r, 30));
      expect(gateway.connectedCount).toBe(1);

      const receivedCancel = new Promise<Record<string, unknown>>((resolve) => {
        wsGood.once("message", (data) => {
          resolve(JSON.parse(data.toString("utf8")) as Record<string, unknown>);
        });
      });

      const notified = await gateway.broadcastCancelAll("KILL_SWITCH");
      expect(notified).toBe(1);
      const cancelMsg = await receivedCancel;
      expect(cancelMsg.type).toBe("cancel");

      // Envia heartbeat assinado válido do device
      const hbUnsigned = {
        version: WSS_PROTOCOL_VERSION as const,
        type: "heartbeat" as const,
        messageId: crypto.randomUUID(),
        timestamp: Date.now(),
        payload: { deviceId, uptimeSec: 12 },
      };
      wsGood.send(
        JSON.stringify({
          ...hbUnsigned,
          signature: computeEnvelopeSignature(deviceSecret, hbUnsigned),
        })
      );
      await new Promise((r) => setTimeout(r, 20));

      // 3. Revogação imediata fecha socket ativo com código 4001
      const closeAfterRevoke = new Promise<number>((resolve) => {
        wsGood.once("close", (code) => resolve(code));
      });
      expect(gateway.disconnectRevokedDevice(deviceId)).toBe(true);
      expect(await closeAfterRevoke).toBe(4001);
    } finally {
      await gateway.close();
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    }
  });
});
