import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  LocalGuardError,
  resolveAndGuardLocalPath,
  verifyToctouBeforeHash,
} from "../../packages/local-agent/src/local-guard.js";
import {
  streamLocalFileToPresignedUrl,
  streamPresignedUrlToLocalFile,
} from "../../packages/local-agent/src/r2-stream-transfer.js";

describe("Fase 5 — LocalGuard (re-realpath + TOCTOU) e R2 Stream Transfer", () => {
  let rootDir: string;
  let workspaceDir: string;
  let outsideDir: string;

  beforeEach(() => {
    rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "f5-agent-"));
    workspaceDir = path.join(rootDir, "workspace");
    outsideDir = path.join(rootDir, "outside");
    fs.mkdirSync(workspaceDir, { recursive: true });
    fs.mkdirSync(outsideDir, { recursive: true });
  });

  afterEach(() => {
    fs.rmSync(rootDir, { recursive: true, force: true });
  });

  it("bloqueia traversal e symlink escape via re-realpath", () => {
    const outsideFile = path.join(outsideDir, "secret.env");
    fs.writeFileSync(outsideFile, "SECRET=1");

    const evilLink = path.join(workspaceDir, "escape.env");
    fs.symlinkSync(outsideFile, evilLink);

    expect(() => resolveAndGuardLocalPath("../outside/secret.env", workspaceDir)).toThrowError(
      LocalGuardError
    );
    expect(() => resolveAndGuardLocalPath("escape.env", workspaceDir)).toThrowError(LocalGuardError);
  });

  it("detecta divergência de hash TOCTOU quando arquivo é modificado externamente antes da escrita", async () => {
    const filePath = path.join(workspaceDir, "config.json");
    fs.writeFileSync(filePath, '{"v":1}');
    const hashV1 = crypto.createHash("sha256").update('{"v":1}').digest("hex");

    // Modificação externa concorrente
    fs.writeFileSync(filePath, '{"v":2}');

    await expect(verifyToctouBeforeHash(fs.realpathSync(filePath), hashV1)).rejects.toThrowError(
      LocalGuardError
    );
  });

  it("transfere arquivos via stream HTTP para presigned URLs R2 (PUT e GET atômico)", async () => {
    const srcFile = path.join(workspaceDir, "notes.txt");
    fs.writeFileSync(srcFile, "conteudo-via-stream");
    const expectedHash = crypto.createHash("sha256").update("conteudo-via-stream").digest("hex");

    let uploadedBuffer = Buffer.alloc(0);
    const mockFetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      if (init?.method === "PUT") {
        const reader = (init.body as ReadableStream<Uint8Array>).getReader();
        const chunks: Uint8Array[] = [];
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) chunks.push(value);
        }
        uploadedBuffer = Buffer.concat(chunks.map((c) => Buffer.from(c)));
        return new Response(null, { status: 200 });
      }
      return new Response("novo-conteudo-r2", { status: 200 });
    }) as unknown as typeof fetch;

    const putRes = await streamLocalFileToPresignedUrl({
      rawTargetPath: "notes.txt",
      allowedRoot: workspaceDir,
      presignedPutUrl: "https://r2.test/put",
      fetchFn: mockFetch,
    });
    expect(putRes.beforeHash).toBe(expectedHash);
    expect(uploadedBuffer.toString("utf8")).toBe("conteudo-via-stream");

    const getRes = await streamPresignedUrlToLocalFile({
      rawTargetPath: "notes.txt",
      allowedRoot: workspaceDir,
      presignedGetUrl: "https://r2.test/get",
      expectedBeforeHash: expectedHash,
      fetchFn: mockFetch,
    });
    expect(getRes.beforeHash).toBe(expectedHash);
    expect(fs.readFileSync(srcFile, "utf8")).toBe("novo-conteudo-r2");
  });
});
