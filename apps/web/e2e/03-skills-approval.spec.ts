import { expect, test } from "@playwright/test";

test("rota /skills exige sessão ativa", async ({ page }) => {
  await page.goto("/skills");
  await expect(page).toHaveURL(/\/login/);
});
