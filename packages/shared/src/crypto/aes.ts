import crypto from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const TAG_LENGTH = 16;

export class SecretBox {
  readonly #key: Buffer;

  constructor(masterKeyHex: string) {
    const normalized = masterKeyHex.trim();
    if (!/^[0-9a-fA-F]{64}$/.test(normalized)) {
      throw new Error("INVALID_ENCRYPTION_MASTER_KEY: expected 64 hex chars (32 bytes)");
    }
    this.#key = Buffer.from(normalized, "hex");
  }

  encrypt(plaintext: string): string {
    const iv = crypto.randomBytes(IV_LENGTH);
    const cipher = crypto.createCipheriv(ALGORITHM, this.#key, iv, { authTagLength: TAG_LENGTH });
    const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return `${iv.toString("base64")}:${authTag.toString("base64")}:${ciphertext.toString("base64")}`;
  }

  decrypt(payload: string): string {
    const parts = payload.split(":");
    if (parts.length !== 3) {
      throw new Error("INVALID_ENCRYPTED_PAYLOAD_FORMAT");
    }
    const [ivB64, tagB64, ctB64] = parts as [string, string, string];
    const iv = Buffer.from(ivB64, "base64");
    const authTag = Buffer.from(tagB64, "base64");
    const ciphertext = Buffer.from(ctB64, "base64");

    if (iv.length !== IV_LENGTH || authTag.length !== TAG_LENGTH) {
      throw new Error("INVALID_ENCRYPTED_HEADER_LENGTH");
    }

    const decipher = crypto.createDecipheriv(ALGORITHM, this.#key, iv, { authTagLength: TAG_LENGTH });
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString("utf8");
  }

  toJSON(): Record<string, string> {
    return { type: "SecretBox", key: "[REDACTED]" };
  }

  [Symbol.for("nodejs.util.inspect.custom")](): string {
    return "SecretBox { key: '[REDACTED]' }";
  }

  static fingerprint(secret: string): string {
    return crypto.createHash("sha256").update(secret, "utf8").digest("hex").slice(0, 16);
  }
}
