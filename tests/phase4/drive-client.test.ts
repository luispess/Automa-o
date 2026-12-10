import { describe, expect, it, vi } from "vitest";
import {
  DriveScopeError,
  SafeDriveClient,
} from "../../apps/worker/src/integrations/drive-client.js";

describe("Fase 4 — SafeDriveClient (Ancestralidade, Snapshot antes de sobrescrever, Quarentena e Retry Pending)", () => {
  it("valida cadeia de ancestralidade e bloqueia arquivo fora da pasta raiz autorizada", async () => {
    const drive = {
      files: {
        get: vi.fn(async ({ fileId }: { fileId: string }) => {
          if (fileId === "child-file") return { data: { id: "child-file", parents: ["sub-folder"] } };
          if (fileId === "sub-folder") return { data: { id: "sub-folder", parents: ["allowed-root"] } };
          return { data: { id: fileId, parents: ["unrelated-root"] } };
        }),
        update: vi.fn(),
      },
    };

    const client = new SafeDriveClient(drive, { query: vi.fn() } as never, {
      putObject: vi.fn(),
    } as never);

    await expect(client.verifyAncestry("child-file", "allowed-root")).resolves.toBe(true);
    await expect(client.verifyAncestry("foreign-file", "allowed-root")).rejects.toBeInstanceOf(
      DriveScopeError
    );
  });

  it("salva snapshot antes de sobrescrever e registra drive_operation_pending após 3 falhas", async () => {
    const drive = {
      files: {
        get: vi.fn(async ({ alt }: { fileId: string; alt?: string }) => {
          if (alt === "media") return { data: Buffer.from("conteudo-anterior") };
          return { data: { id: "doc-1", parents: ["allowed-root"] } };
        }),
        update: vi.fn(async () => {
          throw new Error("DRIVE_RATE_LIMIT_503");
        }),
      },
    };
    const pool = { query: vi.fn(async () => ({ rows: [], rowCount: 1 })) };
    const storage = { putObject: vi.fn(async () => ({ contentMd5: "", byteLength: 17 })) };

    const client = new SafeDriveClient(drive, pool as never, storage as never, 3);
    const res = await client.overwriteFileWithSnapshot({
      userId: "u-1",
      taskId: "t-1",
      agentId: "a-1",
      auditId: "aud-1",
      fileId: "doc-1",
      allowedRootFolderId: "allowed-root",
      newContent: Buffer.from("conteudo-novo"),
      afterHash: "hash-new",
    });

    expect(storage.putObject).toHaveBeenCalledOnce();
    expect(drive.files.update).toHaveBeenCalledTimes(3);
    expect(res.updated).toBe(false);
    expect(res.pendingRecorded).toBe(true);
    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining("drive_operation_pending"),
      expect.anything()
    );
  });

  it("move arquivo excluído para quarentena e envia para lixeira do Drive (trashed: true)", async () => {
    const drive = {
      files: {
        get: vi.fn(async ({ alt }: { fileId: string; alt?: string }) => {
          if (alt === "media") return { data: Buffer.from("arquivo-importante") };
          return { data: { id: "doc-del", parents: ["allowed-root"] } };
        }),
        update: vi.fn(async () => ({ data: { id: "doc-del" } })),
      },
    };
    const pool = { query: vi.fn(async () => ({ rows: [], rowCount: 1 })) };
    const storage = { putObject: vi.fn(async () => ({ contentMd5: "", byteLength: 18 })) };

    const client = new SafeDriveClient(drive, pool as never, storage as never);
    const res = await client.trashAndQuarantineFile({
      userId: "u-1",
      taskId: "t-1",
      agentId: "a-1",
      fileId: "doc-del",
      fileName: "relatorio.pdf",
      allowedRootFolderId: "allowed-root",
    });

    expect(res.trashed).toBe(true);
    expect(res.quarantineId).toBeTruthy();
    expect(drive.files.update).toHaveBeenCalledWith({
      fileId: "doc-del",
      requestBody: { trashed: true },
    });
  });
});
