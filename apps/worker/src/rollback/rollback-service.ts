import type { Pool } from "pg";
import type { StorageClient } from "@automator/shared";

export class RollbackConflictError extends Error {
  public readonly statusCode = 409;
  constructor(message: string) {
    super(message);
    this.name = "RollbackConflictError";
  }
}

export class RollbackService {
  constructor(
    private readonly pool: Pool,
    private readonly storage: StorageClient
  ) {}

  async prepareRollback(params: {
    userId: string;
    auditId: string;
    currentFileHash: string;
    forceOverwriteConflict?: boolean;
  }): Promise<{
    r2Key: string;
    beforeHash: string;
    afterHash: string;
    content: Buffer;
    hadConflict: boolean;
  }> {
    const res = await this.pool.query<{
      r2_key: string;
      before_hash: string;
      after_hash: string;
    }>(
      "SELECT r2_key, before_hash, after_hash FROM snapshots WHERE audit_id = $1 AND user_id = $2",
      [params.auditId, params.userId]
    );

    const snap = res.rows[0];
    if (!snap) {
      throw new Error("SNAPSHOT_NOT_FOUND");
    }

    const hadConflict = params.currentFileHash !== snap.after_hash;
    if (hadConflict && !params.forceOverwriteConflict) {
      throw new RollbackConflictError(
        `Hash mismatch: expected ${snap.after_hash}, got ${params.currentFileHash}`
      );
    }

    const content = await this.storage.getObjectBuffer(snap.r2_key);
    return {
      r2Key: snap.r2_key,
      beforeHash: snap.before_hash,
      afterHash: snap.after_hash,
      content,
      hadConflict,
    };
  }
}
