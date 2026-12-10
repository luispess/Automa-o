import { expect, test } from "@playwright/test";

test.describe("08 — Acessibilidade Básica e Headers de Segurança", () => {
  test("verifica cabeçalhos de segurança HTTP e estrutura semântica da página inicial", async ({
    page,
  }) => {
    const response = await page.goto("/login");
    expect(response).not.toBeNull();
    const headers = response!.headers();
    expect(headers["x-content-type-options"]).toBe("nosniff");
    await expect(page.locator("main, body")).toBeVisible();
  });
});
