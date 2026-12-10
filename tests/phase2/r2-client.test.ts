import { Readable } from "node:stream";
import { describe, expect, it, vi } from "vitest";
import {
  R2StorageClient,
  computeContentMd5Base64,
} from "../../packages/shared/src/storage/r2-client.js";

describe("Fase 2 — R2StorageClient (Streams, Presigned URLs com TTL e Content-MD5)", () => {
  it("valida Content-MD5 no upload via putObject e putStream, e rejeita checksum divergente", async () => {
    const storedObjects = new Map<string, Buffer>();

    const mockS3 = {
      send: vi.fn(async (cmd: { constructor: { name: string }; input: Record<string, unknown> }) => {
        const name = cmd.constructor.name;
        if (name === "PutObjectCommand") {
          storedObjects.set(String(cmd.input.Key), Buffer.from(cmd.input.Body as Buffer));
          return {};
        }
        if (name === "GetObjectCommand") {
          const buf = storedObjects.get(String(cmd.input.Key));
          return {
            Body: buf
              ? {
                  transformToByteArray: async () => new Uint8Array(buf),
                }
              : undefined,
          };
        }
        if (name === "DeleteObjectCommand") {
          storedObjects.delete(String(cmd.input.Key));
          return {};
        }
        return {};
      }),
    };

    const r2 = new R2StorageClient({
      endpoint: "https://r2.example.com",
      accessKeyId: "test-ak",
      secretAccessKey: "test-sk",
      bucketName: "automator-test",
      s3Client: mockS3 as never,
    });

    const payload = Buffer.from("conteudo-integridade-r2-fase2");
    const validMd5 = computeContentMd5Base64(payload);

    // Rejeita se Content-MD5 esperado não corresponder
    await expect(
      r2.putObject("bad/key.bin", payload, "application/octet-stream", "AAAAAAAAAAAAAAAAAAAAAA==")
    ).rejects.toThrow(/ERR_CONTENT_MD5_MISMATCH/);

    // Upload via stream com validação MD5
    const putStreamRes = await r2.putStream(
      "ok/stream.bin",
      Readable.from([payload.subarray(0, 10), payload.subarray(10)]),
      "application/octet-stream",
      validMd5
    );
    expect(putStreamRes.contentMd5).toBe(validMd5);
    expect(putStreamRes.byteLength).toBe(payload.byteLength);

    // Leitura em stream
    const readStream = await r2.getObjectStream("ok/stream.bin");
    const readChunks: Buffer[] = [];
    for await (const c of readStream) {
      readChunks.push(Buffer.from(c));
    }
    expect(Buffer.concat(readChunks).toString("utf8")).toBe("conteudo-integridade-r2-fase2");

    // Presigned URLs geradas com TTL
    const readUrl = await r2.getPresignedReadUrl("ok/stream.bin", 120);
    const putUrl = await r2.getPresignedPutUrl("ok/upload.bin", 180);
    expect(readUrl).toContain("X-Amz-Expires=120");
    expect(putUrl).toContain("X-Amz-Expires=180");
  });
});
