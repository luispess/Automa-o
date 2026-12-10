import { describe, expect, it, vi } from "vitest";
import { StartupReconciler } from "../../apps/worker/src/reconciler/startup-reconciler.js";

describe("Fase 4 — StartupReconciler (Detecção de Branch Órfã, Drive Pendente e Snapshot Ausente sem Deletar)", () => {
  it("detecta inconsistências no boot e registra auditoria sem executar nenhuma deleção", async () => {
    const executedSqls: string[] = [];

    const mockPool = {
      query: vi.fn(async (sql: string) => {
        executedSqls.push(sql);
        if (sql.includes("FROM tasks")) {
          return {
            rows: [{ id: "task-orphan-1", branch_name: "automator/task-orphan-1" }],
          };
        }
        if (sql.includes("action = 'drive_operation_pending'")) {
          return {
            rows: [{ id: "audit-drive-1", target: "drive-file-99" }],
          };
        }
        if (sql.includes("FROM snapshots")) {
          return {
            rows: [
              { id: "snap-ok", r2_key: "snapshots/u-1/t-1/ok.bin" },
              { id: "snap-missing", r2_key: "snapshots/u-1/t-2/missing.bin" },
            ],
          };
        }
        return { rows: [], rowCount: 1 };
      }),
    };

    const deleteObjectSpy = vi.fn();
    const storageProbe = {
      objectExists: vi.fn(async (key: string) => key.endsWith("ok.bin")),
      deleteObject: deleteObjectSpy,
    };

    const reconciler = new StartupReconciler(mockPool as never, storageProbe);
    const report = await reconciler.reconcile("user-1");

    expect(report.orphanBranches).toEqual([
      { taskId: "task-orphan-1", branchName: "automator/task-orphan-1" },
    ]);
    expect(report.pendingDriveOperations).toEqual([
      { auditId: "audit-drive-1", target: "drive-file-99" },
    ]);
    expect(report.missingSnapshots).toEqual([
      { snapshotId: "snap-missing", r2Key: "snapshots/u-1/t-2/missing.bin" },
    ]);
    expect(report.deletionsPerformed).toBe(0);

    // Garante que NENHUM comando DELETE no banco ou deleteObject no storage foi executado
    expect(deleteObjectSpy).not.toHaveBeenCalled();
    expect(executedSqls.some((s) => /\bDELETE\b/i.test(s))).toBe(false);
  });
});
