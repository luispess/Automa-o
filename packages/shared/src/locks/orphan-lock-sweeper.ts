import type { FileLockManager, LockEntry } from "./file-lock-manager.js";

export interface OrphanSweepAuditEvent {
  userId: string;
  taskId: string;
  action: "lock_released_orphan";
  outcome: "executed";
  target: string;
  metadata: {
    resourceKey: string;
    reason: "expired_ttl" | "inactive_task";
  };
}

export class OrphanLockSweeper {
  constructor(
    private readonly lockManager: FileLockManager,
    private readonly isTaskActive: (taskId: string) => Promise<boolean>,
    private readonly recordAudit: (event: OrphanSweepAuditEvent) => Promise<void>
  ) {}

  async sweep(nowMs = Date.now()): Promise<{ releasedCount: number; releasedKeys: string[] }> {
    const locks: LockEntry[] = await this.lockManager.listAllLocks();
    const releasedKeys: string[] = [];

    for (const lock of locks) {
      const isExpired = lock.expiresAtMs <= nowMs;
      const taskStillRunning = isExpired ? false : await this.isTaskActive(lock.taskId);

      if (isExpired || !taskStillRunning) {
        const deleted = await this.lockManager.forceDeleteByKey(lock.resourceKey);
        if (!deleted) {
          // Idempotência: se outra execução já liberou este lock, não duplica auditoria
          continue;
        }

        releasedKeys.push(lock.resourceKey);
        await this.recordAudit({
          userId: lock.userId,
          taskId: lock.taskId,
          action: "lock_released_orphan",
          outcome: "executed",
          target: lock.resourceKey,
          metadata: {
            resourceKey: lock.resourceKey,
            reason: isExpired ? "expired_ttl" : "inactive_task",
          },
        });
      }
    }

    return {
      releasedCount: releasedKeys.length,
      releasedKeys,
    };
  }
}
