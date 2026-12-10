import crypto from "node:crypto";
import util from "node:util";
import { describe, expect, it } from "vitest";
import { SecretBox } from "../../packages/shared/src/crypto/aes.js";

describe("Fase 1 — SecretBox AES-256-GCM e Proteção contra Vazamento", () => {
  const keyA = crypto.randomBytes(32).toString("hex");
  const keyB = crypto.randomBytes(32).toString("hex");

  it("cifra e decifra texto corretamente com IV único a cada operação", () => {
    const box = new SecretBox(keyA);
    const plaintext = "sk-ant-api03-super-secret-token-value";

    const cipher1 = box.encrypt(plaintext);
    const cipher2 = box.encrypt(plaintext);

    expect(cipher1).not.toBe(cipher2);
    expect(box.decrypt(cipher1)).toBe(plaintext);
    expect(box.decrypt(cipher2)).toBe(plaintext);
  });

  it("falha ao tentar decifrar com chave incorreta ou payload adulterado", () => {
    const boxA = new SecretBox(keyA);
    const boxB = new SecretBox(keyB);

    const encrypted = boxA.encrypt("gemini-api-key-12345");
    expect(() => boxB.decrypt(encrypted)).toThrow();

    const tampered = `${encrypted.slice(0, -2)}ZZ`;
    expect(() => boxA.decrypt(tampered)).toThrow();
  });

  it("oculta a chave mestra em JSON.stringify e util.inspect", () => {
    const box = new SecretBox(keyA);
    const serialized = JSON.stringify(box);
    const inspected = util.inspect(box);

    expect(serialized).not.toContain(keyA);
    expect(serialized).toContain("[REDACTED]");
    expect(inspected).not.toContain(keyA);
    expect(inspected).toContain("[REDACTED]");
  });
});
