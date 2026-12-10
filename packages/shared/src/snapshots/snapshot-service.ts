import crypto from "node:crypto";
import type { Readable } from "node:stream";
import type { Pool } from "pg";
import type { StorageClient } from "../storage/r2-client.js";

export class SnapshotConflictError extends Error {
  public readonly statusCode = 409;

  constructor(message: string) {
    super(message);
    this.name = "SnapshotConflictError";
  }
}

/**
 * Calcula SHA-256 em streaming sem carregar o arquivo inteiro em memória (zero Buffer.concat).
 */
export async function computeStreamSha256(stream: Readable): Promise<{
  sha256: string;
  byteLength: number;
}> {
  const hash = crypto.createHash("sha256");
  let byteLength = 0;

  for await (const chunk of stream) {
    const view =
      typeof chunk === "string" ? Buffer.from(chunk, "utf8") : (chunk as Uint8Array);
    hash.update(view);
    byteLength += view.byteLength;
  }

  return {
    sha256: hash.digest("hex"),
    byteLength,
  };
}

export class SnapshotService {
  constructor(
    private readonly pool: Pool,
    private readonly storage: StorageClient
  ) {}

  async captureSnapshot(params: {
    userId: string;
    auditId: string;
    taskId: string;
    beforeContent: Buffer;
    afterHash: string;
  }): Promise<{ snapshotId: string; r2Key: string; beforeHash: string }> {
    const beforeHash = crypto.createHash("sha256").update(params.beforeContent).digest("hex");
    const snapshotId = crypto.randomUUID();
    const r2Key = `snapshots/${params.userId}/${params.taskId}/${snapshotId}.bin`;

    await this.storage.putObject(r2Key, params.beforeContent, "application/octet-stream");

    await this.pool.query(
      `INSERT INTO snapshots (id, user_id, audit_id, r2_key, before_hash, after_hash)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [snapshotId, params.userId, params.auditId, r2Key, beforeHash, params.afterHash]
    );

    return { snapshotId, r2Key, beforeHash };
  }

  async restoreSnapshot(params: {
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

    const row = res.rows[0];
    if (!row) {
      throw new Error("SNAPSHOT_NOT_FOUND");
    }

    const hadConflict = params.currentFileHash !== row.after_hash;
    if (hadConflict && !params.forceOverwriteConflict) {
      throw new SnapshotConflictError(
        `Conflict 409: current file hash ${params.currentFileHash} differs from snapshot after_hash ${row.after_hash}`
      );
    }

    const content = await this.storage.getObjectBuffer(row.r2_key);
    return {
      r2Key: row.r2_key,
      beforeHash: row.before_hash,
      afterHash: row.after_hash,
      content,
      hadConflict,
    };
  }
}
