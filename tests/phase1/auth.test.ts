import { describe, expect, it } from "vitest";
import {
  getSessionCookieOptions,
  isAllowedOperatorEmail,
} from "../../packages/shared/src/auth/allowlist.js";

describe("Fase 1 — Allowlist de Operador Único e Segurança de Cookies", () => {
  it("aceita exclusivamente o e-mail verificado configurado na allowlist", () => {
    const allowed = "operador@dominio.com";

    expect(
      isAllowedOperatorEmail({ email: "Operador@Dominio.com", emailVerified: true }, allowed)
    ).toBe(true);

    expect(
      isAllowedOperatorEmail({ email: "invasor@dominio.com", emailVerified: true }, allowed)
    ).toBe(false);

    expect(
      isAllowedOperatorEmail({ email: "operador@dominio.com", emailVerified: false }, allowed)
    ).toBe(false);
  });

  it("configura cookies de sessão com HttpOnly, Secure e SameSite=Lax", () => {
    const prodOpts = getSessionCookieOptions(true);
    expect(prodOpts.httpOnly).toBe(true);
    expect(prodOpts.secure).toBe(true);
    expect(prodOpts.sameSite).toBe("lax");
    expect(prodOpts.path).toBe("/");
  });
});
