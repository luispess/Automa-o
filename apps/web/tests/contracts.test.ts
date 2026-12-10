import { describe, expect, it } from "vitest";
import { CreateAgentSchema, CreateScopeSchema, CreateTaskSchema } from "../src/lib/contracts";

describe("Fase 6 Unit — Schemas Zod", () => {
  it("valida criação de agente, escopo e task", () => {
    expect(
      CreateAgentSchema.safeParse({
        name: "Code Reviewer",
        provider: "gemini",
        model: "gemini-2.5-pro",
        monthlyBudgetUsd: 25,
        maxTokensPerTask: 64000,
        rpmLimit: 20,
      }).success
    ).toBe(true);

    expect(
      CreateScopeSchema.safeParse({
        agentId: "11111111-1111-1111-1111-111111111111",
        integration: "local_pc",
        rootPathOrId: "/workspace/app",
      }).success
    ).toBe(true);

    expect(
      CreateTaskSchema.safeParse({
        agentId: "11111111-1111-1111-1111-111111111111",
        title: "Auditar rotas",
        prompt: "Verificar status",
      }).success
    ).toBe(true);
  });
});
