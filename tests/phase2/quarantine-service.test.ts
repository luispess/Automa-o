import { describe, expect, it, vi } from "vitest";
import {
  QuarantineGuardError,
  QuarantineService,
} from "../../apps/worker/src/quarantine/quarantine-service.js";

describe("Fase 2 — QuarantineService (4 Bloqueios Obrigatórios + Retenção 30d + Restore)", () => {
  function createHarness() {
    const r2Bucket = new Map<string, Buffer>();
    const dbRows = new Map<
      string,
      { r2_key: string; original_path: string; restored_at: Date | null }
    >();

    const pool = {
      query: vi.fn(async (sql: string, params: unknown[]) => {
        if (sql.includes("INSERT INTO quarantine")) {
          dbRows.set(String(params[0]), {
            r2_key: String(params[6]),
            original_path: String(params[5]),
            restored_at: null,
          });
          return { rows: [], rowCount: 1 };
        }
        if (sql.includes("SELECT r2_key")) {
          const row = dbRows.get(String(params[0]));
          return { rows: row ? [row] : [] };
        }
        if (sql.includes("UPDATE quarantine SET restored_at")) {
          const row = dbRows.get(String(params[0]));
          if (row) row.restored_at = new Date();
          return { rows: [], rowCount: row ? 1 : 0 };
        }
        return { rows: [] };
      }),
    };

    const storage = {
      putObject: vi.fn(async (key: string, body: Buffer) => {
        r2Bucket.set(key, Buffer.from(body));
        return { contentMd5: "", byteLength: body.byteLength };
      }),
      getObjectBuffer: vi.fn(async (key: string) => r2Bucket.get(key)!),
    };

    return {
      service: new QuarantineService(pool as never, storage as never),
      r2Bucket,
      dbRows,
    };
  }

  it("aplica os 4 bloqueios obrigatórios: ROOT, FOLDER, PROTECTED_FILE e FOREIGN_FILE", async () => {
    const { service } = createHarness();
    const baseInput = {
      userId: "user-1",
      fileOwnerUserId: "user-1",
      taskId: "task-1",
      agentId: "agent-1",
      integration: "local_pc",
      scopeRootPath: "/workspace/repo",
      originalPath: "/workspace/repo/src/old.ts",
      content: Buffer.from("const a = 1;"),
    };

    // 1. ERR_FOREIGN_FILE
    await expect(
      service.moveToQuarantine({ ...baseInput, fileOwnerUserId: "other-user" })
    ).rejects.toMatchObject({ name: "QuarantineGuardError", code: "ERR_FOREIGN_FILE" });

    // 2. ERR_ROOT_DELETE_FORBIDDEN
    await expect(
      service.moveToQuarantine({ ...baseInput, originalPath: "/workspace/repo" })
    ).rejects.toMatchObject({ name: "QuarantineGuardError", code: "ERR_ROOT_DELETE_FORBIDDEN" });

    // 3. ERR_FOLDER_DELETE_FORBIDDEN
    await expect(
      service.moveToQuarantine({ ...baseInput, isDirectory: true })
    ).rejects.toMatchObject({ name: "QuarantineGuardError", code: "ERR_FOLDER_DELETE_FORBIDDEN" });

    // 4. ERR_PROTECTED_FILE
    await expect(
      service.moveToQuarantine({ ...baseInput, isProtected: true })
    ).rejects.toMatchObject({ name: "QuarantineGuardError", code: "ERR_PROTECTED_FILE" });
  });

  it("move arquivo válido para R2 com retenção de 30 dias e permite restauração", async () => {
    const { service, dbRows } = createHarness();

    const moved = await service.moveToQuarantine({
      userId: "user-1",
      fileOwnerUserId: "user-1",
      taskId: "task-1",
      agentId: "agent-1",
      integration: "local_pc",
      scopeRootPath: "/workspace/repo",
      originalPath: "/workspace/repo/src/obsolete.ts",
      content: Buffer.from("export const legacy = true;"),
    });

    expect(moved.retentionDays).toBe(30);
    expect(moved.r2Key).toContain("quarantine/user-1/task-1/");

    const restored = await service.restoreFromQuarantine({
      userId: "user-1",
      quarantineId: moved.quarantineId,
    });

    expect(restored.restored).toBe(true);
    expect(restored.originalPath).toBe("/workspace/repo/src/obsolete.ts");
    expect(restored.content.toString("utf8")).toBe("export const legacy = true;");
    expect(dbRows.get(moved.quarantineId)?.restored_at).toBeInstanceOf(Date);
  });
});
