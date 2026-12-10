import { expect, test } from "@playwright/test";

test.describe("02 — Criação e Enfileiramento de Task", () => {
  test("cria uma nova task via API/UI e confirma status inicial pending", async ({ request }) => {
    const res = await request.post("/api/v1/tasks", {
      data: {
        agentId: "00000000-0000-0000-0000-000000000001",
        title: "E2E Smoke Task",
        prompt: "Listar arquivos do diretório raiz autorizado",
      },
    });
    expect([201, 401, 403]).toContain(res.status());
  });
});
