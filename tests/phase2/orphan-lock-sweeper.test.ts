import { describe, expect, it, vi } from "vitest";
import { FileLockManager } from "../../packages/shared/src/locks/file-lock-manager.js";
import {
  OrphanLockSweeper,
  type OrphanSweepAuditEvent,
} from "../../packages/shared/src/locks/orphan-lock-sweeper.js";

describe("Fase 2 — OrphanLockSweeper (liberação de lock órfão, auditoria e idempotência)", () => {
  it("libera locks de tasks inativas/órfãs, grava lock_released_orphan e mantém idempotência", async () => {
    const lockManager = new FileLockManager();
    const auditEvents: OrphanSweepAuditEvent[] = [];

    // Task ativa (não deve ser removida antes do TTL)
    await lockManager.acquire({
      userId: "u-1",
      taskId: "task-running",
      resourcePath: "/workspace/active.ts",
      nowMs: 1000,
    });

    // Task órfã (já encerrou/caiu)
    await lockManager.acquire({
      userId: "u-1",
      taskId: "task-crashed",
      resourcePath: "/workspace/orphan.ts",
      nowMs: 1000,
    });

    const isTaskActive = vi.fn(async (taskId: string) => taskId === "task-running");
    const recordAudit = vi.fn(async (ev: OrphanSweepAuditEvent) => {
      auditEvents.push(ev);
    });

    const sweeper = new OrphanLockSweeper(lockManager, isTaskActive, recordAudit);

    // Primeira varredura em t=2000ms
    const firstSweep = await sweeper.sweep(2000);
    expect(firstSweep.releasedCount).toBe(1);
    expect(firstSweep.releasedKeys).toEqual(["lock:u-1:/workspace/orphan.ts"]);
    expect(auditEvents).toHaveLength(1);
    expect(auditEvents[0]?.action).toBe("lock_released_orphan");

    // Segunda varredura imediata (idempotência: não duplica evento nem falha)
    const secondSweep = await sweeper.sweep(2005);
    expect(secondSweep.releasedCount).toBe(0);
    expect(auditEvents).toHaveLength(1);
  });
});
