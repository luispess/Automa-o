import { describe, expect, it } from "vitest";
import { createCsrfToken, verifyCsrfToken } from "../../packages/shared/src/security/csrf.js";

describe("Fase 1 — CSRF Tokens Vinculados a UserId e TTL", () => {
  const secret = "test-csrf-hmac-secret-32-chars-minimum";

  it("valida token gerado para o mesmo userId dentro do prazo de expiração", () => {
    const now = Date.now();
    const token = createCsrfToken("user-123", secret, { expiresAtMs: now + 60_000 });

    expect(verifyCsrfToken(token, "user-123", secret, now + 10_000)).toBe(true);
  });

  it("rejeita token expirado", () => {
    const now = Date.now();
    const token = createCsrfToken("user-123", secret, { expiresAtMs: now - 1 });

    expect(verifyCsrfToken(token, "user-123", secret, now)).toBe(false);
  });

  it("rejeita token pertencente a outro usuário", () => {
    const now = Date.now();
    const tokenForUserA = createCsrfToken("user-A", secret, { expiresAtMs: now + 60_000 });

    expect(verifyCsrfToken(tokenForUserA, "user-B", secret, now)).toBe(false);
  });
});
