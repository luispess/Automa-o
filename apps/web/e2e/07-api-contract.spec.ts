import { expect, test } from "@playwright/test";

test.describe("07 — Contrato da API & Health Check", () => {
  test("endpoint /api/health responde com status JSON estruturado", async ({ request }) => {
    const res = await request.get("/api/health");
    expect([200, 503]).toContain(res.status());
    const body = await res.json();
    expect(typeof body).toBe("object");
  });
});
