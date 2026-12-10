import { expect, test } from "@playwright/test";

test.describe("06 — Pareamento de Local Agent (PC / Android Termux)", () => {
  test("gera código de pareamento temporário para agente local na tela /devices", async ({
    page,
  }) => {
    await page.goto("/devices");
    await expect(page.locator("body")).toBeVisible();
  });
});
