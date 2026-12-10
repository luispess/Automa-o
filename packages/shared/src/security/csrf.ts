import crypto from "node:crypto";

export const DEFAULT_CSRF_TTL_MS = 2 * 60 * 60 * 1000; // 2 horas

export interface CreateCsrfOptions {
  nonce?: string;
  expiresAtMs?: number;
}

export function createCsrfToken(
  userId: string,
  secret: string,
  options: CreateCsrfOptions = {}
): string {
  if (!userId || !secret) {
    throw new Error("CSRF_USER_AND_SECRET_REQUIRED");
  }
  const nonce = options.nonce ?? crypto.randomBytes(16).toString("hex");
  const expiresAtMs = options.expiresAtMs ?? Date.now() + DEFAULT_CSRF_TTL_MS;
  const sig = crypto
    .createHmac("sha256", secret)
    .update(`${userId}:${nonce}:${expiresAtMs}`)
    .digest("hex");

  return `${nonce}.${expiresAtMs}.${sig}`;
}

export function verifyCsrfToken(
  token: string,
  userId: string,
  secret: string,
  nowMs = Date.now()
): boolean {
  if (!token || !userId || !secret) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;

  const [nonce, expiresRaw, providedSig] = parts as [string, string, string];
  if (!nonce || !expiresRaw || !providedSig || !/^[0-9a-f]+$/i.test(providedSig)) {
    return false;
  }

  const expiresAtMs = Number(expiresRaw);
  if (!Number.isFinite(expiresAtMs) || nowMs > expiresAtMs) {
    return false;
  }

  const expectedSig = crypto
    .createHmac("sha256", secret)
    .update(`${userId}:${nonce}:${expiresAtMs}`)
    .digest("hex");

  if (expectedSig.length !== providedSig.length) return false;
  return crypto.timingSafeEqual(Buffer.from(expectedSig, "hex"), Buffer.from(providedSig, "hex"));
}
