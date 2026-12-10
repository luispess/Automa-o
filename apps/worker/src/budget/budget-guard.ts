import type { Pool } from "pg";

export class BudgetExceededError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BudgetExceededError";
  }
}

export class BudgetGuard {
  constructor(private readonly pool: Pool) {}

  async assertWithinBudget(params: {
    userId: string;
    agentId: string;
    estimatedAdditionalCostUsd?: number;
    periodYm?: string;
  }): Promise<{ spentUsd: number; monthlyBudgetUsd: number; remainingUsd: number }> {
    const periodYm = params.periodYm ?? new Date().toISOString().slice(0, 7);

    const agentRes = await this.pool.query<{ monthly_budget_usd: string }>(
      "SELECT monthly_budget_usd::text FROM agents WHERE id = $1 AND user_id = $2",
      [params.agentId, params.userId]
    );
    const monthlyBudgetUsd = Number(agentRes.rows[0]?.monthly_budget_usd ?? 0);

    const usageRes = await this.pool.query<{ spent_usd: string }>(
      "SELECT spent_usd::text FROM budget_usage WHERE user_id = $1 AND agent_id = $2 AND period_ym = $3",
      [params.userId, params.agentId, periodYm]
    );
    const spentUsd = Number(usageRes.rows[0]?.spent_usd ?? 0);
    const projected = spentUsd + (params.estimatedAdditionalCostUsd ?? 0);

    if (monthlyBudgetUsd > 0 && projected > monthlyBudgetUsd) {
      throw new BudgetExceededError(
        `Monthly budget exceeded for agent ${params.agentId}: $${projected.toFixed(4)} > $${monthlyBudgetUsd.toFixed(2)}`
      );
    }

    return {
      spentUsd,
      monthlyBudgetUsd,
      remainingUsd: Math.max(0, monthlyBudgetUsd - spentUsd),
    };
  }

  async assertAndRecordUsage(params: {
    userId: string;
    agentId: string;
    inputTokens: number;
    outputTokens: number;
    costUsd: number;
    periodYm?: string;
  }): Promise<{ spentUsd: number; monthlyBudgetUsd: number }> {
    const periodYm = params.periodYm ?? new Date().toISOString().slice(0, 7);

    const agentRes = await this.pool.query<{ monthly_budget_usd: string }>(
      "SELECT monthly_budget_usd::text FROM agents WHERE id = $1 AND user_id = $2",
      [params.agentId, params.userId]
    );

    const monthlyBudgetUsd = Number(agentRes.rows[0]?.monthly_budget_usd ?? 0);

    const usageRes = await this.pool.query<{ spent_usd: string }>(
      `INSERT INTO budget_usage (user_id, agent_id, period_ym, input_tokens, output_tokens, spent_usd)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (user_id, agent_id, period_ym)
       DO UPDATE SET
         input_tokens = budget_usage.input_tokens + EXCLUDED.input_tokens,
         output_tokens = budget_usage.output_tokens + EXCLUDED.output_tokens,
         spent_usd = budget_usage.spent_usd + EXCLUDED.spent_usd,
         updated_at = NOW()
       RETURNING spent_usd::text`,
      [
        params.userId,
        params.agentId,
        periodYm,
        params.inputTokens,
        params.outputTokens,
        params.costUsd,
      ]
    );

    const spentUsd = Number(usageRes.rows[0]?.spent_usd ?? 0);
    if (monthlyBudgetUsd > 0 && spentUsd > monthlyBudgetUsd) {
      throw new BudgetExceededError(
        `Monthly budget exceeded for agent ${params.agentId}: $${spentUsd.toFixed(4)} > $${monthlyBudgetUsd.toFixed(2)}`
      );
    }

    return { spentUsd, monthlyBudgetUsd };
  }
}
