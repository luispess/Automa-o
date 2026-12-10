import { expect, test } from "@playwright/test";

test("rotas /devices e /quarantine protegem acesso anônimo", async ({ page }) => {
  await page.goto("/devices");
  await expect(page).toHaveURL(/\/login/);
  await page.goto("/quarantine");
  await expect(page).toHaveURL(/\/login/);
});
