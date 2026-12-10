import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("tela de login não possui violações críticas de acessibilidade WCAG", async ({ page }) => {
  await page.goto("/login");
  const results = await new AxeBuilder({ page }).analyze();
  const critical = results.violations.filter((v) => v.impact === "critical");
  expect(critical).toEqual([]);
});
