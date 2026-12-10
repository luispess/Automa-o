import { z } from "zod";

export const ProviderSchema = z.enum(["gemini", "anthropic", "deepseek"]);
export type Provider = z.infer<typeof ProviderSchema>;

export const IntegrationSchema = z.enum([
  "local_pc",
  "local_phone",
  "drive",
  "github",
  "vercel",
  "system",
]);
export type Integration = z.infer<typeof IntegrationSchema>;

export const TaskStatusSchema = z.enum([
  "pending",
  "running",
  "completed",
  "completed_with_warnings",
  "failed",
  "cancelled",
]);
export type TaskStatus = z.infer<typeof TaskStatusSchema>;

export const AuditOutcomeSchema = z.enum(["executed", "blocked", "failed", "timeout"]);
export type AuditOutcome = z.infer<typeof AuditOutcomeSchema>;

export const PolicyCheckInputSchema = z.object({
  userId: z.string().min(1),
  agentId: z.string().min(1),
  taskId: z.string().min(1),
  integration: IntegrationSchema,
  operation: z.enum(["read", "write", "delete", "exec"]),
  target: z.string().min(1),
  isProtectedTarget: z.boolean().default(false),
  skillApproved: z.boolean().default(true),
  domainAllowed: z.boolean().default(true),
});
export type PolicyCheckInput = z.infer<typeof PolicyCheckInputSchema>;

export interface PolicyDecision {
  allowed: boolean;
  reasonCode: string;
  message: string;
}

export const WSS_PROTOCOL_VERSION = "1.0.0" as const;

export const WssEnvelopeSchema = z.object({
  version: z.literal(WSS_PROTOCOL_VERSION),
  type: z.enum(["command", "result", "heartbeat", "cancel"]),
  messageId: z.string().uuid(),
  timestamp: z.number().int().positive(),
  signature: z.string().regex(/^[0-9a-f]{64}$/i),
  payload: z.record(z.unknown()),
});
export type WssEnvelopeContract = z.infer<typeof WssEnvelopeSchema>;

export const JSON_SCHEMAS_V1 = {
  "agent.v1.json": {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    $id: "https://automator.local/schemas/agent.v1.json",
    title: "AgentV1",
    type: "object",
    required: ["id", "name", "provider", "model", "monthlyBudgetUsd", "maxTokensPerTask", "rpmLimit"],
    properties: {
      id: { type: "string", format: "uuid" },
      name: { type: "string", minLength: 2, maxLength: 80 },
      provider: { type: "string", enum: ["gemini", "anthropic", "deepseek"] },
      model: { type: "string", minLength: 2 },
      monthlyBudgetUsd: { type: "number", minimum: 0 },
      maxTokensPerTask: { type: "integer", minimum: 1000 },
      rpmLimit: { type: "integer", minimum: 1 },
    },
    additionalProperties: false,
  },
  "scope.v1.json": {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    $id: "https://automator.local/schemas/scope.v1.json",
    title: "ScopeV1",
    type: "object",
    required: ["id", "agentId", "integration", "rootPathOrId", "canRead", "canWrite", "canDelete"],
    properties: {
      id: { type: "string", format: "uuid" },
      agentId: { type: "string", format: "uuid" },
      integration: { type: "string", enum: ["local_pc", "local_phone", "drive", "github", "vercel"] },
      rootPathOrId: { type: "string", minLength: 1 },
      canRead: { type: "boolean" },
      canWrite: { type: "boolean" },
      canDelete: { type: "boolean" },
      isProtected: { type: "boolean" },
    },
    additionalProperties: false,
  },
  "task.v1.json": {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    $id: "https://automator.local/schemas/task.v1.json",
    title: "TaskV1",
    type: "object",
    required: ["id", "agentId", "title", "prompt", "status"],
    properties: {
      id: { type: "string", format: "uuid" },
      agentId: { type: "string", format: "uuid" },
      title: { type: "string", minLength: 3, maxLength: 160 },
      prompt: { type: "string", minLength: 1 },
      status: {
        type: "string",
        enum: ["pending", "running", "completed", "completed_with_warnings", "failed", "cancelled"],
      },
    },
    additionalProperties: false,
  },
  "report.v1.json": {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    $id: "https://automator.local/schemas/report.v1.json",
    title: "ReportV1",
    type: "object",
    required: ["taskId", "status", "summaryMd", "actionsCount", "generatedAt"],
    properties: {
      taskId: { type: "string", format: "uuid" },
      status: { type: "string", enum: ["completed", "completed_with_warnings", "failed"] },
      summaryMd: { type: "string", minLength: 1 },
      actionsCount: { type: "integer", minimum: 0 },
      generatedAt: { type: "string", format: "date-time" },
    },
    additionalProperties: false,
  },
} as const;

export const OPENAPI_SPEC_V1 = {
  openapi: "3.1.0",
  info: {
    title: "Multiagent Automator Control Plane API",
    version: "1.0.0",
    description: "API REST autenticada para orquestração, auditoria e governança de agentes de IA.",
  },
  paths: {
    "/api/health": {
      get: {
        summary: "Health check do Control Plane",
        responses: {
          "200": { description: "Serviço saudável" },
          "503": { description: "Dependência degradada" },
        },
      },
    },
    "/api/v1/agents": {
      get: { summary: "Lista agentes configurados", responses: { "200": { description: "OK" } } },
      post: { summary: "Cria novo agente", responses: { "201": { description: "Criado" } } },
    },
    "/api/v1/tasks": {
      get: { summary: "Lista tasks", responses: { "200": { description: "OK" } } },
      post: { summary: "Enfileira nova task", responses: { "201": { description: "Enfileirada" } } },
    },
    "/api/v1/kill-switch": {
      post: { summary: "Aciona Kill Switch Global", responses: { "200": { description: "Acionado" } } },
    },
  },
} as const;
