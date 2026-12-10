import { expect, test } from "@playwright/test";

test("rota /agents exige sessão ativa", async ({ page }) => {
  await page.goto("/agents");
  await expect(page).toHaveURL(/\/login/);
});
