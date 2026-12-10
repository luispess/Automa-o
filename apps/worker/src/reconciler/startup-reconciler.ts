import type { Pool } from "pg";

export interface ReconcilerStorageProbe {
  objectExists(r2Key: string): Promise<boolean>;
}

export interface StartupReconciliationReport {
  orphanBranches: Array<{ taskId: string; branchName: string }>;
  pendingDriveOperations: Array<{ auditId: string; target: string }>;
  missingSnapshots: Array<{ snapshotId: string; r2Key: string }>;
  deletionsPerformed: 0;
}

/**
 * Reconciliador somente-leitura executado no boot do worker.
 * Detecta divergências (branches órfãs, operações Drive pendentes, snapshots ausentes no R2)
 * e emite alertas/auditoria sem NUNCA deletar artefatos automaticamente.
 */
export class StartupReconciler {
  constructor(
    private readonly pool: Pool,
    private readonly storageProbe: ReconcilerStorageProbe
  ) {}

  async reconcile(userId: string): Promise<StartupReconciliationReport> {
    // 1. Detecta tasks falhas/canceladas com branch criada sem PR mesclado
    const branchRes = await this.pool.query<{ id: string; branch_name: string }>(
      `SELECT id, branch_name
       FROM tasks
       WHERE user_id = $1
         AND branch_name IS NOT NULL
         AND pr_url IS NULL
         AND status IN ('failed', 'cancelled')`,
      [userId]
    );

    const orphanBranches = branchRes.rows.map((r) => ({
      taskId: r.id,
      branchName: r.branch_name,
    }));

    // 2. Detecta operações Drive pendentes registradas em audit_log
    const driveRes = await this.pool.query<{ id: string; target: string }>(
      `SELECT id, target
       FROM audit_log
       WHERE user_id = $1
         AND action = 'drive_operation_pending'`,
      [userId]
    );

    const pendingDriveOperations = driveRes.rows.map((r) => ({
      auditId: r.id,
      target: r.target,
    }));

    // 3. Verifica integridade dos snapshots referenciados no Postgres vs R2
    const snapRes = await this.pool.query<{ id: string; r2_key: string }>(
      `SELECT id, r2_key
       FROM snapshots
       WHERE user_id = $1`,
      [userId]
    );

    const missingSnapshots: Array<{ snapshotId: string; r2Key: string }> = [];
    for (const snap of snapRes.rows) {
      const exists = await this.storageProbe.objectExists(snap.r2_key);
      if (!exists) {
        missingSnapshots.push({
          snapshotId: snap.id,
          r2Key: snap.r2_key,
        });
      }
    }

    if (
      orphanBranches.length > 0 ||
      pendingDriveOperations.length > 0 ||
      missingSnapshots.length > 0
    ) {
      await this.pool.query(
        `INSERT INTO audit_log (user_id, action, outcome, integration, target, metadata)
         VALUES ($1, 'startup_reconciliation_detected', 'executed', 'system', 'reconciler', $2::jsonb)`,
        [
          userId,
          JSON.stringify({
            orphanBranchesCount: orphanBranches.length,
            pendingDriveOperationsCount: pendingDriveOperations.length,
            missingSnapshotsCount: missingSnapshots.length,
          }),
        ]
      );
    }

    return {
      orphanBranches,
      pendingDriveOperations,
      missingSnapshots,
      deletionsPerformed: 0,
    };
  }
}
