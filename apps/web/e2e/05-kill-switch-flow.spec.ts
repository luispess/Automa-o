import { expect, test } from "@playwright/test";

test("endpoint POST /api/v1/kill-switch rejeita chamada sem sessão com 401", async ({ request }) => {
  const res = await request.post("/api/v1/kill-switch", { data: {} });
  expect(res.status()).toBe(401);
});
