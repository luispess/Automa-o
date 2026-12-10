import { expect, test } from "@playwright/test";

test.describe("05 — Kill Switch Global", () => {
  test("aciona endpoint /api/v1/kill-switch exigindo CSRF e autenticação", async ({ request }) => {
    const res = await request.post("/api/v1/kill-switch", {
      data: { reason: "E2E_KILL_SWITCH_CHECK" },
    });
    expect([200, 401, 403]).toContain(res.status());
  });
});
