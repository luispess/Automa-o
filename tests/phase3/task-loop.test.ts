import { describe, expect, it, vi } from "vitest";
import { BudgetExceededError } from "../../apps/worker/src/budget/budget-guard.js";
import { runTaskLoop } from "../../apps/worker/src/execution/task-loop.js";

describe("Fase 3 — TaskLoop (Execução Completa, Trava 50 Iterações e Corte por Budget)", () => {
  it("executa ciclo tool_call -> tool_output -> conclusão com LLM mockada", async () => {
    let turn = 0;
    const callLlm = vi.fn(async () => {
      turn++;
      if (turn === 1) {
        return {
          content: "",
          toolCall: { name: "read_file", args: { path: "/workspace/README.md" } },
          inputTokens: 50,
          outputTokens: 20,
          costUsd: 0.001,
        };
      }
      return {
        content: "Auditoria concluída sem inconsistências.",
        inputTokens: 80,
        outputTokens: 30,
        costUsd: 0.0015,
      };
    });

    const executeTool = vi.fn(async () => "# Projeto Multiagent Automator");

    const result = await runTaskLoop({
      userId: "u-1",
      agentId: "a-1",
      taskId: "t-1",
      initialMessages: [
        { role: "system", content: "Você é um auditor." },
        { role: "user", content: "Leia o README e resuma." },
      ],
      allowedSkills: ["read_file"],
      budgetGuard: {
        assertWithinBudget: vi.fn(async () => ({
          spentUsd: 1,
          monthlyBudgetUsd: 10,
          remainingUsd: 9,
        })),
      },
      callLlm,
      executeTool,
    });

    expect(result.status).toBe("completed");
    expect(result.iterationsUsed).toBe(2);
    expect(result.finalOutput).toBe("Auditoria concluída sem inconsistências.");
    expect(executeTool).toHaveBeenCalledOnce();
  });

  it("interrompe na trava rígida de 50 iterações retornando loop_detected", async () => {
    const infiniteToolCall = vi.fn(async () => ({
      content: "",
      toolCall: { name: "list_dir", args: { path: "/workspace" } },
      inputTokens: 10,
      outputTokens: 10,
      costUsd: 0.0001,
    }));

    const result = await runTaskLoop({
      userId: "u-1",
      agentId: "a-1",
      taskId: "t-loop",
      maxIterations: 120, // mesmo pedindo 120, o hard cap de 50 prevalece
      initialMessages: [{ role: "user", content: "Liste diretórios para sempre." }],
      allowedSkills: ["list_dir"],
      budgetGuard: {
        assertWithinBudget: vi.fn(async () => ({
          spentUsd: 0,
          monthlyBudgetUsd: 100,
          remainingUsd: 100,
        })),
      },
      callLlm: infiniteToolCall,
      executeTool: vi.fn(async () => "dir-a, dir-b"),
    });

    expect(result.status).toBe("loop_detected");
    expect(result.iterationsUsed).toBe(50);
    expect(infiniteToolCall).toHaveBeenCalledTimes(50);
  });

  it("aborta ANTES de chamar a LLM quando o budget mensal já foi excedido", async () => {
    const callLlm = vi.fn();

    const result = await runTaskLoop({
      userId: "u-1",
      agentId: "a-1",
      taskId: "t-budget",
      initialMessages: [{ role: "user", content: "Execute análise." }],
      budgetGuard: {
        assertWithinBudget: vi.fn(async () => {
          throw new BudgetExceededError("Monthly budget exceeded");
        }),
      },
      callLlm,
      executeTool: vi.fn(),
    });

    expect(result.status).toBe("budget_exceeded");
    expect(result.iterationsUsed).toBe(0);
    expect(callLlm).not.toHaveBeenCalled();
  });
});
