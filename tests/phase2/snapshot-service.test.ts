import crypto from "node:crypto";
import { Readable } from "node:stream";
import { describe, expect, it, vi } from "vitest";
import {
  SnapshotConflictError,
  SnapshotService,
  computeStreamSha256,
} from "../../packages/shared/src/snapshots/snapshot-service.js";

describe("Fase 2 — SnapshotService (Hash Stream 100MB sem Buffer.concat, Rollback OK e Conflito 409)", () => {
  it("calcula SHA-256 de stream de 100 MB sem invocar Buffer.concat para carregar tudo na RAM", async () => {
    const concatSpy = vi.spyOn(Buffer, "concat");

    const chunkSize = 1024 * 1024; // 1 MB
    const totalChunks = 100; // 100 MB
    const singleChunk = Buffer.alloc(chunkSize, 0x61);

    let emitted = 0;
    const stream100Mb = new Readable({
      read() {
        if (emitted < totalChunks) {
          emitted++;
          this.push(singleChunk);
        } else {
          this.push(null);
        }
      },
    });

    const result = await computeStreamSha256(stream100Mb);
    expect(result.byteLength).toBe(100 * 1024 * 1024);
    expect(result.sha256).toHaveLength(64);
    expect(concatSpy).not.toHaveBeenCalled();

    concatSpy.mockRestore();
  });

  it("executa rollback sem conflito e lança SnapshotConflictError (409) quando hash atual diverge", async () => {
    const originalBytes = Buffer.from("versao-1-original");
    const modifiedBytes = Buffer.from("versao-2-agente");
    const afterHash = crypto.createHash("sha256").update(modifiedBytes).digest("hex");

    const r2Objects = new Map<string, Buffer>();
    const snapRows = new Map<string, { r2_key: string; before_hash: string; after_hash: string }>();

    const mockPool = {
      query: vi.fn(async (sql: string, params: unknown[]) => {
        if (sql.includes("INSERT INTO snapshots")) {
          snapRows.set(String(params[2]), {
            r2_key: String(params[3]),
            before_hash: String(params[4]),
            after_hash: String(params[5]),
          });
          return { rows: [], rowCount: 1 };
        }
        if (sql.includes("SELECT r2_key")) {
          const row = snapRows.get(String(params[0]));
          return { rows: row ? [row] : [] };
        }
        return { rows: [] };
      }),
    };

    const mockStorage = {
      putObject: vi.fn(async (key: string, body: Buffer) => {
        r2Objects.set(key, Buffer.from(body));
        return { contentMd5: "", byteLength: body.byteLength };
      }),
      getObjectBuffer: vi.fn(async (key: string) => r2Objects.get(key)!),
    };

    const service = new SnapshotService(mockPool as never, mockStorage as never);

    await service.captureSnapshot({
      userId: "u-1",
      auditId: "aud-100",
      taskId: "t-100",
      beforeContent: originalBytes,
      afterHash,
    });

    // 1. Conflito detectado -> 409
    await expect(
      service.restoreSnapshot({
        userId: "u-1",
        auditId: "aud-100",
        currentFileHash: "hash-modificado-manualmente-por-humano",
      })
    ).rejects.toBeInstanceOf(SnapshotConflictError);

    // 2. Sem conflito -> restaura conteúdo original
    const restored = await service.restoreSnapshot({
      userId: "u-1",
      auditId: "aud-100",
      currentFileHash: afterHash,
    });
    expect(restored.hadConflict).toBe(false);
    expect(restored.content.toString("utf8")).toBe("versao-1-original");
  });
});
