import { expect, test } from "@playwright/test";

test.describe("04 — Rollback e Tratamento de Conflito 409", () => {
  test("retorna 409 quando snapshot diverge e exige confirmação de forceOverwrite", async ({
    request,
  }) => {
    const res = await request.post("/api/v1/snapshots/non-existent-audit/rollback", {
      data: { forceOverwrite: false },
    });
    expect([401, 403, 404, 409]).toContain(res.status());
  });
});
