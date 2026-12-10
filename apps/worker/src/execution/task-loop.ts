import { inspect, type GuardMessage } from "@automator/shared";
import type { BudgetGuard } from "../budget/budget-guard.js";
import type { LlmCompletionResponse, LlmMessage } from "../providers/provider-factory.js";

export const HARD_MAX_ITERATIONS = 50;

export interface TaskLoopInput {
  userId: string;
  agentId: string;
  taskId: string;
  initialMessages: LlmMessage[];
  maxIterations?: number;
  allowedSkills?: string[];
  signal?: AbortSignal;
  budgetGuard: Pick<BudgetGuard, "assertWithinBudget">;
  callLlm: (messages: LlmMessage[], signal?: AbortSignal) => Promise<LlmCompletionResponse>;
  executeTool: (name: string, args: Record<string, unknown>) => Promise<string>;
}

export interface TaskLoopResult {
  status: "completed" | "loop_detected" | "budget_exceeded" | "cancelled" | "security_blocked";
  iterationsUsed: number;
  finalOutput: string;
  reason?: string;
}

export async function runTaskLoop(input: TaskLoopInput): Promise<TaskLoopResult> {
  const effectiveMax = Math.min(input.maxIterations ?? HARD_MAX_ITERATIONS, HARD_MAX_ITERATIONS);
  const conversation: LlmMessage[] = [...input.initialMessages];
  let iterationsUsed = 0;

  while (iterationsUsed < effectiveMax) {
    if (input.signal?.aborted) {
      return {
        status: "cancelled",
        iterationsUsed,
        finalOutput: "",
        reason: "ABORT_SIGNAL_TRIGGERED",
      };
    }

    // Verifica orçamento ANTES de disparar chamada ao provedor LLM
    try {
      await input.budgetGuard.assertWithinBudget({
        userId: input.userId,
        agentId: input.agentId,
      });
    } catch (err) {
      return {
        status: "budget_exceeded",
        iterationsUsed,
        finalOutput: "",
        reason: err instanceof Error ? err.message : "BUDGET_EXCEEDED",
      };
    }

    // Higieniza e inspeciona mensagens antes de enviar ao modelo
    const guardCheck = inspect({
      messages: conversation as GuardMessage[],
      allowedSkills: input.allowedSkills,
    });

    if (!guardCheck.safe) {
      return {
        status: "security_blocked",
        iterationsUsed,
        finalOutput: "",
        reason: guardCheck.flags.map((f) => f.code).join(","),
      };
    }

    iterationsUsed++;
    const llmReply = await input.callLlm(guardCheck.sanitizedMessages, input.signal);

    if (!llmReply.toolCall) {
      return {
        status: "completed",
        iterationsUsed,
        finalOutput: llmReply.content,
      };
    }

    // Valida tool escolhida pelo modelo antes da execução
    const toolGuard = inspect({
      messages: [],
      tools: [llmReply.toolCall.name],
      allowedSkills: input.allowedSkills,
    });
    if (!toolGuard.safe) {
      return {
        status: "security_blocked",
        iterationsUsed,
        finalOutput: "",
        reason: toolGuard.flags.map((f) => f.code).join(","),
      };
    }

    conversation.push({
      role: "assistant",
      content: llmReply.content || `Calling tool ${llmReply.toolCall.name}`,
    });

    const toolOutput = await input.executeTool(llmReply.toolCall.name, llmReply.toolCall.args);
    conversation.push({
      role: "tool",
      content: toolOutput,
    });
  }

  return {
    status: "loop_detected",
    iterationsUsed,
    finalOutput: "",
    reason: `MAX_ITERATIONS_REACHED:${effectiveMax}`,
  };
}
