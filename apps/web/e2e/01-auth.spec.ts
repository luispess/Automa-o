import { expect, test } from "@playwright/test";

test.describe("01 — Autenticação & Allowlist", () => {
  test("redireciona usuário não autenticado para /login e bloqueia rotas protegidas", async ({
    page,
  }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole("button", { name: /Entrar com Google/i })).toBeVisible();
  });
});
