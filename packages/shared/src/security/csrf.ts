import crypto from "node:crypto";

export function createCsrfToken(userId: string, secret: string, nonce?: string): string {
  if (!userId || !secret) {
    throw new Error("CSRF_USER_AND_SECRET_REQUIRED");
  }
  const tokenNonce = nonce ?? crypto.randomBytes(16).toString("hex");
  const sig = crypto
    .createHmac("sha256", secret)
    .update(`${userId}:${tokenNonce}`)
    .digest("hex");
  return `${tokenNonce}.${sig}`;
}

export function verifyCsrfToken(token: string, userId: string, secret: string): boolean {
  if (!token || !userId || !secret) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [nonce, providedSig] = parts as [string, string];
  if (!nonce || !providedSig || !/^[0-9a-f]+$/i.test(providedSig)) return false;

  const expectedSig = crypto
    .createHmac("sha256", secret)
    .update(`${userId}:${nonce}`)
    .digest("hex");

  if (expectedSig.length !== providedSig.length) return false;
  return crypto.timingSafeEqual(Buffer.from(expectedSig, "hex"), Buffer.from(providedSig, "hex"));
}
