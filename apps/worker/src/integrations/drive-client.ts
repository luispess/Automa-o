import type { Pool } from "pg";
import type { StorageClient } from "@automator/shared";
import { QuarantineService } from "../quarantine/quarantine-service.js";

export class DriveScopeError extends Error {
  public readonly code = "ERR_DRIVE_ANCESTRY_OUTSIDE_SCOPE";

  constructor(message: string) {
    super(message);
    this.name = "DriveScopeError";
  }
}

export interface GoogleDriveApiLike {
  files: {
    get(params: {
      fileId: string;
      fields?: string;
      alt?: "media";
    }): Promise<{ data: { id?: string; name?: string; parents?: string[] } | Buffer | Uint8Array }>;
    update(params: {
      fileId: string;
      requestBody?: Record<string, unknown>;
      media?: { body: Buffer };
    }): Promise<{ data: { id: string } }>;
  };
}

export class SafeDriveClient {
  private readonly quarantine: QuarantineService;

  constructor(
    private readonly drive: GoogleDriveApiLike,
    private readonly pool: Pool,
    private readonly storage: StorageClient,
    private readonly maxRetries = 3
  ) {
    this.quarantine = new QuarantineService(pool, storage);
  }

  async verifyAncestry(fileId: string, allowedRootFolderId: string): Promise<boolean> {
    if (fileId === allowedRootFolderId) return true;
    const visited = new Set<string>();
    let queue: string[] = [fileId];

    while (queue.length > 0) {
      const currentId = queue.shift()!;
      if (visited.has(currentId)) continue;
      visited.add(currentId);

      const metaRes = await this.drive.files.get({
        fileId: currentId,
        fields: "id,parents",
      });

      const meta = metaRes.data as { id?: string; parents?: string[] };
      const parents = meta.parents ?? [];
      if (parents.includes(allowedRootFolderId)) {
        return true;
      }
      queue.push(...parents);
    }

    throw new DriveScopeError(
      `Drive file '${fileId}' is not a descendant of allowed root folder '${allowedRootFolderId}'`
    );
  }

  async overwriteFileWithSnapshot(params: {
    userId: string;
    taskId: string;
    agentId: string;
    auditId: string;
    fileId: string;
    allowedRootFolderId: string;
    newContent: Buffer;
    afterHash: string;
  }): Promise<{ updated: boolean; snapshotR2Key: string | null; pendingRecorded: boolean }> {
    await this.verifyAncestry(params.fileId, params.allowedRootFolderId);

    const existingMedia = await this.drive.files.get({
      fileId: params.fileId,
      alt: "media",
    });
    const beforeBuffer = Buffer.isBuffer(existingMedia.data)
      ? existingMedia.data
      : Buffer.from(existingMedia.data as Uint8Array);

    const snapshotR2Key = `snapshots/${params.userId}/${params.taskId}/drive-${params.fileId}.bin`;
    await this.storage.putObject(snapshotR2Key, beforeBuffer, "application/octet-stream");

    let attempts = 0;
    let lastError = "UNKNOWN_DRIVE_ERROR";

    while (attempts < this.maxRetries) {
      attempts++;
      try {
        await this.drive.files.update({
          fileId: params.fileId,
          media: { body: params.newContent },
        });
        return { updated: true, snapshotR2Key, pendingRecorded: false };
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
      }
    }

    await this.pool.query(
      `INSERT INTO audit_log (user_id, task_id, agent_id, action, outcome, integration, target, metadata)
       VALUES ($1, $2, $3, 'drive_operation_pending', 'failed', 'drive', $4, $5::jsonb)`,
      [
        params.userId,
        params.taskId,
        params.agentId,
        params.fileId,
        JSON.stringify({
          operation: "overwrite",
          attempts,
          snapshotR2Key,
          lastError,
        }),
      ]
    );

    return { updated: false, snapshotR2Key, pendingRecorded: true };
  }

  async trashAndQuarantineFile(params: {
    userId: string;
    taskId: string;
    agentId: string;
    fileId: string;
    fileName: string;
    allowedRootFolderId: string;
  }): Promise<{ trashed: boolean; quarantineId: string }> {
    await this.verifyAncestry(params.fileId, params.allowedRootFolderId);

    const existingMedia = await this.drive.files.get({
      fileId: params.fileId,
      alt: "media",
    });
    const contentBuffer = Buffer.isBuffer(existingMedia.data)
      ? existingMedia.data
      : Buffer.from(existingMedia.data as Uint8Array);

    const quarantined = await this.quarantine.moveToQuarantine({
      userId: params.userId,
      fileOwnerUserId: params.userId,
      taskId: params.taskId,
      agentId: params.agentId,
      integration: "drive",
      scopeRootPath: `drive://${params.allowedRootFolderId}`,
      originalPath: `drive://${params.allowedRootFolderId}/${params.fileName}`,
      content: contentBuffer,
    });

    await this.drive.files.update({
      fileId: params.fileId,
      requestBody: { trashed: true },
    });

    return {
      trashed: true,
      quarantineId: quarantined.quarantineId,
    };
  }
}
