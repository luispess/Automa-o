import { expect, test } from "@playwright/test";

test("endpoints REST /api/v1/* retornam 401 JSON quando não autenticados", async ({ request }) => {
  for (const path of ["/api/v1/agents", "/api/v1/tasks", "/api/v1/audit", "/api/v1/devices"]) {
    const res = await request.get(path);
    expect(res.status()).toBe(401);
  }
});
