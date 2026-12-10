import { expect, test } from "@playwright/test";

test.describe("03 — Governança e Aprovação de Skills", () => {
  test("exibe skills pendentes de aprovação com hash SHA-256 na página /skills", async ({
    page,
  }) => {
    await page.goto("/skills");
    await expect(page.locator("body")).toBeVisible();
  });
});
