import { expect, test } from "@playwright/test";

test("rota /tasks exige sessão ativa", async ({ page }) => {
  await page.goto("/tasks");
  await expect(page).toHaveURL(/\/login/);
});
