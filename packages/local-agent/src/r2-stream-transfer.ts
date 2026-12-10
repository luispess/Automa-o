import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { computeFileSha256, resolveAndGuardLocalPath, verifyToctouBeforeHash } from "./local-guard.js";

export type FetchLike = typeof fetch;

/**
 * Faz upload via HTTP PUT stream de um arquivo local diretamente para a presigned URL do R2,
 * sem trafegar o conteúdo binário pelo canal WebSocket.
 */
export async function streamLocalFileToPresignedUrl(params: {
  rawTargetPath: string;
  allowedRoot: string;
  presignedPutUrl: string;
  fetchFn?: FetchLike;
}): Promise<{ beforeHash: string; byteSize: number }> {
  const fetchFn = params.fetchFn ?? fetch;
  const canonicalPath = resolveAndGuardLocalPath(params.rawTargetPath, params.allowedRoot);
  const stat = fs.statSync(canonicalPath);
  const beforeHash = await computeFileSha256(canonicalPath);
  if (!beforeHash) {
    throw new Error(`FILE_NOT_FOUND:${canonicalPath}`);
  }

  const fileStream = fs.createReadStream(canonicalPath);
  const webStream = Readable.toWeb(fileStream) as BodyInit;

  const res = await fetchFn(params.presignedPutUrl, {
    method: "PUT",
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Length": String(stat.size),
    },
    body: webStream,
    // @ts-expect-error duplex required in Node fetch for streaming request bodies
    duplex: "half",
  });

  if (!res.ok) {
    throw new Error(`R2_PRESIGNED_PUT_FAILED:${res.status}`);
  }

  return { beforeHash, byteSize: stat.size };
}

/**
 * Baixa o conteúdo de uma presigned URL GET do R2 via stream para arquivo temporário atômico,
 * revalida o caminho (re-realpath) e o hash TOCTOU, e efetiva a substituição no disco local.
 */
export async function streamPresignedUrlToLocalFile(params: {
  rawTargetPath: string;
  allowedRoot: string;
  presignedGetUrl: string;
  expectedBeforeHash?: string | null;
  fetchFn?: FetchLike;
}): Promise<{ beforeHash: string | null; afterHash: string }> {
  const fetchFn = params.fetchFn ?? fetch;

  // 1. Primeira validação de caminho e hash TOCTOU
  const initialCanonical = resolveAndGuardLocalPath(params.rawTargetPath, params.allowedRoot);
  const beforeHash = await verifyToctouBeforeHash(initialCanonical, params.expectedBeforeHash);

  const res = await fetchFn(params.presignedGetUrl, { method: "GET" });
  if (!res.ok || !res.body) {
    throw new Error(`R2_PRESIGNED_GET_FAILED:${res.status}`);
  }

  fs.mkdirSync(path.dirname(initialCanonical), { recursive: true });
  const tempPath = `${initialCanonical}.tmp-${crypto.randomUUID()}`;
  const hasher = crypto.createHash("sha256");

  try {
    const nodeReadable = Readable.fromWeb(res.body as Parameters<typeof Readable.fromWeb>[0]);
    nodeReadable.on("data", (chunk: Buffer | string) => {
      hasher.update(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });

    const writeStream = fs.createWriteStream(tempPath, { mode: 0o600 });
    await pipeline(nodeReadable, writeStream);

    // 2. Re-realpath e re-verificação TOCTOU imediatamente antes do rename atômico
    const finalCanonical = resolveAndGuardLocalPath(params.rawTargetPath, params.allowedRoot);
    await verifyToctouBeforeHash(finalCanonical, beforeHash);

    fs.renameSync(tempPath, finalCanonical);
    const afterHash = hasher.digest("hex");
    return { beforeHash, afterHash };
  } catch (err) {
    if (fs.existsSync(tempPath)) {
      fs.unlinkSync(tempPath);
    }
    throw err;
  }
}
