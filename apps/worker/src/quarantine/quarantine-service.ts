import crypto from "node:crypto";
import type { Pool } from "pg";
import type { StorageClient } from "@automator/shared";
import { normalizePath } from "@automator/shared";

export class QuarantineGuardError extends Error {
  public readonly code:
    | "ERR_ROOT_DELETE_FORBIDDEN"
    | "ERR_FOLDER_DELETE_FORBIDDEN"
    | "ERR_PROTECTED_FILE"
    | "ERR_FOREIGN_FILE";

  constructor(
    code:
      | "ERR_ROOT_DELETE_FORBIDDEN"
      | "ERR_FOLDER_DELETE_FORBIDDEN"
      | "ERR_PROTECTED_FILE"
      | "ERR_FOREIGN_FILE",
    message: string
  ) {
    super(message);
    this.name = "QuarantineGuardError";
    this.code = code;
  }
}

export interface QuarantineFileInput {
  userId: string;
  fileOwnerUserId: string;
  taskId: string;
  agentId: string;
  integration: string;
  scopeRootPath: string;
  originalPath: string;
  isDirectory?: boolean;
  isProtected?: boolean;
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
    retentionDays: number;
  }> {
    // 1. Bloqueio de arquivo pertencente a outro usuário
    if (input.fileOwnerUserId !== input.userId) {
      throw new QuarantineGuardError(
        "ERR_FOREIGN_FILE",
        "Cannot delete or quarantine a file owned by another user"
      );
    }

    // 2. Bloqueio de exclusão da raiz do escopo
    const normRoot = normalizePath(input.scopeRootPath);
    const normTarget = normalizePath(input.originalPath);
    if (!normTarget || normTarget === "/" || normTarget === normRoot) {
      throw new QuarantineGuardError(
        "ERR_ROOT_DELETE_FORBIDDEN",
        `Deletion of scope root is forbidden: ${input.originalPath}`
      );
    }

    // 3. Bloqueio de exclusão de pasta/diretório
    if (input.isDirectory) {
      throw new QuarantineGuardError(
        "ERR_FOLDER_DELETE_FORBIDDEN",
        `Directory deletion is forbidden: ${input.originalPath}`
      );
    }

    // 4. Bloqueio de arquivo protegido
    if (input.isProtected) {
      throw new QuarantineGuardError(
        "ERR_PROTECTED_FILE",
        `Protected file cannot be deleted: ${input.originalPath}`
      );
    }

    const sha256Hash = crypto.createHash("sha256").update(input.content).digest("hex");
    const quarantineId = crypto.randomUUID();
    const r2Key = `quarantine/${input.userId}/${input.taskId}/${quarantineId}-${sha256Hash.slice(0, 12)}.bin`;

    await this.storage.putObject(r2Key, input.content, "application/octet-stream");

    await this.pool.query(
      `INSERT INTO quarantine (
         id, user_id, task_id, agent_id, integration, original_path, r2_key, sha256_hash, byte_size, expires_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW() + INTERVAL '30 days')`,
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
      retentionDays: 30,
    };
  }

  async restoreFromQuarantine(params: {
    userId: string;
    quarantineId: string;
  }): Promise<{
    restored: boolean;
    originalPath: string;
    content: Buffer;
  }> {
    const res = await this.pool.query<{
      r2_key: string;
      original_path: string;
      restored_at: Date | null;
    }>(
      `SELECT r2_key, original_path, restored_at
       FROM quarantine
       WHERE id = $1 AND user_id = $2`,
      [params.quarantineId, params.userId]
    );

    const row = res.rows[0];
    if (!row) {
      throw new Error("QUARANTINE_ITEM_NOT_FOUND");
    }

    const content = await this.storage.getObjectBuffer(row.r2_key);

    await this.pool.query(
      "UPDATE quarantine SET restored_at = NOW() WHERE id = $1 AND user_id = $2",
      [params.quarantineId, params.userId]
    );

    return {
      restored: true,
      originalPath: row.original_path,
      content,
    };
  }
}
