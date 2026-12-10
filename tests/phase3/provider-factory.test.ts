import crypto from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { SecretBox } from "../../packages/shared/src/crypto/aes.js";
import { BudgetGuard } from "../../apps/worker/src/budget/budget-guard.js";
import { ProviderFactory } from "../../apps/worker/src/providers/provider-factory.js";

describe("Fase 3 — ProviderFactory (Gemini/Claude/DeepSeek mockados, budget_usage e zero vazamento em log)", () => {
  it("decifra credencial para cada provider, contabiliza tokens em budget_usage e nunca loga a chave", async () => {
    const masterKey = crypto.randomBytes(32).toString("hex");
    const secretBox = new SecretBox(masterKey);

    const rawGeminiKey = "AIzaSy-REAL-GEMINI-SECRET-KEY-987654";
    const rawClaudeKey = "sk-ant-api03-REAL-CLAUDE-KEY-123456";
    const rawDeepseekKey = "sk-deepseek-REAL-KEY-654321";

    const encGemini = secretBox.encrypt(rawGeminiKey);
    const encClaude = secretBox.encrypt(rawClaudeKey);
    const encDeepseek = secretBox.encrypt(rawDeepseekKey);

    let accumulatedUsd = 0;
    const mockPool = {
      query: vi.fn(async (sql: string, params: unknown[]) => {
        if (sql.includes("SELECT monthly_budget_usd")) {
          return { rows: [{ monthly_budget_usd: "25.0000" }] };
        }
        if (sql.includes("INSERT INTO budget_usage")) {
          accumulatedUsd += Number(params[5]);
          return { rows: [{ spent_usd: accumulatedUsd.toFixed(6) }] };
        }
        return { rows: [] };
      }),
    };

    const budgetGuard = new BudgetGuard(mockPool as never);
    const capturedLogs: string[] = [];
    const logger = {
      info: vi.fn((msg: string, meta?: Record<string, unknown>) => {
        capturedLogs.push(`${msg} ${JSON.stringify(meta ?? {})}`);
      }),
    };

    const geminiComplete = vi.fn(async () => ({
      content: "Resposta Gemini",
      inputTokens: 100,
      outputTokens: 50,
      costUsd: 0.0015,
    }));
    const anthropicComplete = vi.fn(async () => ({
      content: "Resposta Claude",
      inputTokens: 200,
      outputTokens: 80,
      costUsd: 0.0042,
    }));
    const deepseekComplete = vi.fn(async () => ({
      content: "Resposta DeepSeek",
      inputTokens: 300,
      outputTokens: 120,
      costUsd: 0.0008,
    }));

    const factory = new ProviderFactory(
      secretBox,
      budgetGuard,
      {
        gemini: { provider: "gemini", complete: geminiComplete },
        anthropic: { provider: "anthropic", complete: anthropicComplete },
        deepseek: { provider: "deepseek", complete: deepseekComplete },
      },
      logger
    );

    await factory.invokeModel({
      userId: "u-1",
      agentId: "a-1",
      provider: "gemini",
      model: "gemini-2.5-pro",
      encryptedApiKey: encGemini,
      messages: [{ role: "user", content: "Olá Gemini" }],
    });

    await factory.invokeModel({
      userId: "u-1",
      agentId: "a-1",
      provider: "anthropic",
      model: "claude-sonnet-4-6",
      encryptedApiKey: encClaude,
      messages: [{ role: "user", content: "Olá Claude" }],
    });

    await factory.invokeModel({
      userId: "u-1",
      agentId: "a-1",
      provider: "deepseek",
      model: "deepseek-chat",
      encryptedApiKey: encDeepseek,
      messages: [{ role: "user", content: "Olá DeepSeek" }],
    });

    expect(geminiComplete).toHaveBeenCalledWith(rawGeminiKey, expect.anything());
    expect(anthropicComplete).toHaveBeenCalledWith(rawClaudeKey, expect.anything());
    expect(deepseekComplete).toHaveBeenCalledWith(rawDeepseekKey, expect.anything());
    expect(accumulatedUsd).toBeCloseTo(0.0065, 6);

    const allLogsJoined = capturedLogs.join("\n");
    expect(allLogsJoined).not.toContain(rawGeminiKey);
    expect(allLogsJoined).not.toContain(rawClaudeKey);
    expect(allLogsJoined).not.toContain(rawDeepseekKey);
    expect(allLogsJoined).toContain("[REDACTED]");
  });
});
