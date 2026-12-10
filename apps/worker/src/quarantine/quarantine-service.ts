import crypto from "node:crypto";
import type { Pool } from "pg";
import type { StorageClient } from "@automator/shared";

export interface QuarantineFileInput {
  userId: string;
  taskId: string;
  agentId: string;
  integration: string;
  originalPath: string;
  content: Buffer;
}

export class QuarantineService {
  constructor(
    private readonly pool: Pool,
    private readonly storage: StorageClient
  ) {}

  async moveToQuarantine(input: QuarantineFileInput): Promise<{
    quarantineId: string;
    r2Key: string;
    sha256Hash: string;
    byteSize: number;
  }> {
    const sha256Hash = crypto.createHash("sha256").update(input.content).digest("hex");
    const quarantineId = crypto.randomUUID();
    const r2Key = `quarantine/${input.userId}/${input.taskId}/${quarantineId}-${sha256Hash.slice(0, 12)}.bin`;

    await this.storage.putObject(r2Key, input.content, "application/octet-stream");

    await this.pool.query(
      `INSERT INTO quarantine (id, user_id, task_id, agent_id, integration, original_path, r2_key, sha256_hash, byte_size)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        quarantineId,
        input.userId,
        input.taskId,
        input.agentId,
        input.integration,
        input.originalPath,
        r2Key,
        sha256Hash,
        input.content.byteLength,
      ]
    );

    return {
      quarantineId,
      r2Key,
      sha256Hash,
      byteSize: input.content.byteLength,
    };
  }

  async markRestored(userId: string, quarantineId: string): Promise<boolean> {
    const res = await this.pool.query(
      "UPDATE quarantine SET restored_at = NOW() WHERE id = $1 AND user_id = $2 AND restored_at IS NULL",
      [quarantineId, userId]
    );
    return (res.rowCount ?? 0) > 0;
  }
}
