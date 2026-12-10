import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  JSON_SCHEMAS_V1,
  OPENAPI_SPEC_V1,
  PolicyCheckInputSchema,
  WSS_PROTOCOL_VERSION,
  WssEnvelopeSchema,
} from "../../packages/contracts/src/index.js";

describe("Fase 1 — Contratos OpenAPI 3.1, JSON Schemas v1 e Protocolo WSS", () => {
  it("valida estrutura OpenAPI 3.1.0 e rotas essenciais", () => {
    expect(OPENAPI_SPEC_V1.openapi).toBe("3.1.0");
    expect(OPENAPI_SPEC_V1.info.version).toBe("1.0.0");
    expect(OPENAPI_SPEC_V1.paths["/api/health"]).toBeDefined();
    expect(OPENAPI_SPEC_V1.paths["/api/v1/agents"]).toBeDefined();
    expect(OPENAPI_SPEC_V1.paths["/api/v1/tasks"]).toBeDefined();
    expect(OPENAPI_SPEC_V1.paths["/api/v1/kill-switch"]).toBeDefined();
  });

  it("valida os 4 JSON Schemas v1 (agent, scope, task, report)", () => {
    const schemaNames = Object.keys(JSON_SCHEMAS_V1);
    expect(schemaNames).toEqual([
      "agent.v1.json",
      "scope.v1.json",
      "task.v1.json",
      "report.v1.json",
    ]);

    for (const schema of Object.values(JSON_SCHEMAS_V1)) {
      expect(schema.$schema).toBe("https://json-schema.org/draft/2020-12/schema");
      expect(schema.type).toBe("object");
      expect(Array.isArray(schema.required)).toBe(true);
      expect(schema.required.length).toBeGreaterThan(0);
    }
  });

  it("valida contrato de envelope WSS v1.0.0 e PolicyCheckInputSchema", () => {
    const validEnvelope = {
      version: WSS_PROTOCOL_VERSION,
      type: "command" as const,
      messageId: crypto.randomUUID(),
      timestamp: Date.now(),
      signature: "a".repeat(64),
      payload: { operation: "read_file", targetPath: "/workspace/README.md" },
    };

    expect(WssEnvelopeSchema.safeParse(validEnvelope).success).toBe(true);
    expect(
      WssEnvelopeSchema.safeParse({ ...validEnvelope, signature: "invalid-short-sig" }).success
    ).toBe(false);

    expect(
      PolicyCheckInputSchema.safeParse({
        userId: "u-1",
        agentId: "a-1",
        taskId: "t-1",
        integration: "local_pc",
        operation: "read",
        target: "/workspace/index.ts",
      }).success
    ).toBe(true);
  });
});
