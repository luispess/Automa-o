import { z } from "zod";

export const ProviderSchema = z.enum(["gemini", "anthropic", "deepseek"]);
export type Provider = z.infer<typeof ProviderSchema>;

export const IntegrationSchema = z.enum(["local_pc", "local_phone", "drive", "github", "vercel", "system"]);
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
