import { z } from "zod";

export const ProviderEnum = z.enum(["gemini", "anthropic", "deepseek"]);
export const IntegrationEnum = z.enum(["local_pc", "local_phone", "drive"]);
export const TaskStatusEnum = z.enum([
  "pending",
  "running",
  "completed",
  "completed_with_warnings",
  "failed",
  "cancelled",
]);

export const CreateAgentSchema = z.object({
  name: z.string().trim().min(2).max(80),
  provider: ProviderEnum,
  model: z.string().trim().min(2).max(100),
  monthlyBudgetUsd: z.number().min(0).max(10000),
  maxTokensPerTask: z.number().int().min(1000).max(2000000),
  rpmLimit: z.number().int().min(1).max(600),
  maxIterations: z.number().int().min(1).max(50).default(50),
});

export const UpdateAgentSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  model: z.string().trim().min(2).max(100).optional(),
  monthlyBudgetUsd: z.number().min(0).max(10000).optional(),
  maxTokensPerTask: z.number().int().min(1000).max(2000000).optional(),
  rpmLimit: z.number().int().min(1).max(600).optional(),
  maxIterations: z.number().int().min(1).max(50).optional(),
  isActive: z.boolean().optional(),
});

export const SetAgentCredentialSchema = z.object({
  provider: ProviderEnum,
  apiKey: z.string().trim().min(10).max(500),
});

export const CreateScopeSchema = z.object({
  agentId: z.string().uuid(),
  integration: IntegrationEnum,
  rootPathOrId: z.string().trim().min(1).max(500),
  canRead: z.boolean().default(true),
  canWrite: z.boolean().default(false),
  canDelete: z.boolean().default(false),
  isProtected: z.boolean().default(false),
});

export const CreateTaskSchema = z.object({
  agentId: z.string().uuid(),
  title: z.string().trim().min(3).max(160),
  prompt: z.string().trim().min(1).max(32000),
  declaredScope: z.array(z.string().trim().min(1)).optional(),
  tier: z.enum(["light", "heavy"]).default("light"),
});

export type CreateAgentInput = z.infer<typeof CreateAgentSchema>;
export type UpdateAgentInput = z.infer<typeof UpdateAgentSchema>;
export type CreateScopeInput = z.infer<typeof CreateScopeSchema>;
export type CreateTaskInput = z.infer<typeof CreateTaskSchema>;
