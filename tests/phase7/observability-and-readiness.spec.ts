import crypto from "node:crypto";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  StructuredLogger,
  redactSensitiveString,
  redactValue,
} from "../../packages/shared/src/observability/logger.js";
import { collectSystemSliSnapshot } from "../../packages/shared/src/observability/metrics.js";
import { createWorkerHealthServer } from "../../apps/worker/src/health/server.js";
import {
  checkEnvExampleCompleteness,
  checkRequiredArtifacts,
} from "../../scripts/verify-production-readiness.js";

describe("Fase 7 — Observabilidade, Redação de Segredos, Health Probes e Readiness", () => {
  it("redige chaves de API, tokens de device e URIs com senha nos logs estruturados", () => {
    const raw =
      "Falha ao conectar postgres://admin:SuperSecretPass@db.neon.tech/app com token devtok_abcdef1234567890abcdef e sk-proj-1234567890abcdef";
    const cleaned = redactSensitiveString(raw);

    expect(cleaned).not.toContain("SuperSecretPass");
    expect(cleaned).not.toContain("devtok_abcdef1234567890abcdef");
    expect(cleaned).not.toContain("sk-proj-1234567890abcdef");
    expect(cleaned).toContain("[REDACTED]");

    const obj = redactValue({
      apiKey: "AIzaSyDummySecretKey1234567890123",
      nested: { deviceToken: "devtok_999999999999999999", safeCount: 3 },
    }) as Record<string, unknown>;
    expect(obj.apiKey).toBe("[REDACTED]");
    expect((obj.nested as Record<string, unknown>).deviceToken).toBe("[REDACTED]");
    expect((obj.nested as Record<string, unknown>).safeCount).toBe(3);

    const logger = new StructuredLogger({ service: "worker", taskId: "t-1" });
    const spy = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const jsonLine = logger.info("task_step", { authorization: "Bearer secret-jwt-token" });
    const parsed = JSON.parse(jsonLine) as Record<string, unknown>;
    expect(parsed.service).toBe("worker");
    expect(parsed.authorization).toBe("[REDACTED]");
    spy.mockRestore();
  });

  it("coleta snapshot consolidado de SLIs (filas, taxa de sucesso, bloqueios, devices e budget)", async () => {
    const mockPool = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes("FROM tasks")) {
          return {
            rows: [{ total: "10", completed: "9", failed: "1", cancelled: "0", avg_iter: "4.5" }],
          };
        }
        if (sql.includes("FROM audit_log")) {
          return { rows: [{ blocked: "2", timeouts: "0" }] };
        }
        if (sql.includes("FROM devices")) {
          return { rows: [{ online: "1", offline: "1", revoked: "0" }] };
        }
        return { rows: [{ spent: "3.4500" }] };
      }),
    } as unknown as Parameters<typeof collectSystemSliSnapshot>[0];

    const sli = await collectSystemSliSnapshot(mockPool, "user-1", {
      async getCounts() {
        return { lightWaiting: 2, heavyWaiting: 1, active: 1, delayed: 0, failed: 0 };
      },
    });

    expect(sli.tasksLast24h.successRatePct).toBe(90);
    expect(sli.securityLast24h.blockedActions).toBe(2);
    expect(sli.devices.online).toBe(1);
    expect(sli.currentMonthSpendUsd).toBe(3.45);
    expect(sli.queueDepth.lightWaiting).toBe(2);
  });

  it("responde 200 em /healthz quando saudável e 503 durante graceful shutdown", async () => {
    let shuttingDown = false;
    const server = createWorkerHealthServer({
      pool: { query: vi.fn(async () => ({ rows: [{ "?column?": 1 }] })) } as never,
      redis: { ping: vi.fn(async () => "PONG") } as never,
      gateway: { connectedCount: 2 } as never,
      isShuttingDown: () => shuttingDown,
    });

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const { port } = server.address() as { port: number };

    try {
      const okRes = await fetch(`http://127.0.0.1:${port}/healthz`);
      expect(okRes.status).toBe(200);
      const okBody = (await okRes.json()) as { status: string; connectedDevices: number };
      expect(okBody.status).toBe("ready");
      expect(okBody.connectedDevices).toBe(2);

      shuttingDown = true;
      const downRes = await fetch(`http://127.0.0.1:${port}/healthz`);
      expect(downRes.status).toBe(503);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("valida presença de artefatos críticos de produção e variáveis em .env.example", () => {
    const repoRoot = path.resolve(process.cwd());
    const artifacts = checkRequiredArtifacts(repoRoot);
    expect(artifacts.missingFiles).toEqual([]);
    expect(artifacts.ok).toBe(true);

    const envCheck = checkEnvExampleCompleteness(
      [
        "DATABASE_URL=x",
        "REDIS_URL=x",
        "ENCRYPTION_MASTER_KEY=x",
        "AUTH_SECRET=x",
        "CSRF_SECRET=x",
        "CRON_SECRET=x",
        "GOOGLE_CLIENT_ID=x",
        "GOOGLE_CLIENT_SECRET=x",
        "ALLOWED_USER_EMAIL=x",
        "R2_ENDPOINT=x",
        "R2_ACCESS_KEY_ID=x",
        "R2_SECRET_ACCESS_KEY=x",
        "R2_BUCKET_NAME=x",
        `RANDOM_EXTRA=${crypto.randomUUID()}`,
      ].join("\n")
    );
    expect(envCheck.ok).toBe(true);
  });
});
