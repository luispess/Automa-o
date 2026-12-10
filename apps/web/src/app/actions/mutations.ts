"use server";

import { revalidatePath } from "next/cache";
import { Pool } from "pg";
import { auth } from "@/lib/auth";
import { CreateAgentSchema, type CreateAgentInput } from "@/lib/contracts";

export async function createAgentServerAction(rawInput: CreateAgentInput): Promise<{
  ok: boolean;
  id?: string;
  error?: string;
}> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return { ok: false, error: "UNAUTHORIZED" };
  }

  const parsed = CreateAgentSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: "INVALID_AGENT_INPUT" };
  }

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const res = await pool.query<{ id: string }>(
      `INSERT INTO agents (
         user_id, name, provider, model, monthly_budget_usd, max_tokens_per_task, rpm_limit, max_iterations
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id`,
      [
        userId,
        parsed.data.name,
        parsed.data.provider,
        parsed.data.model,
        parsed.data.monthlyBudgetUsd,
        parsed.data.maxTokensPerTask,
        parsed.data.rpmLimit,
        parsed.data.maxIterations,
      ]
    );

    revalidatePath("/agents");
    revalidatePath("/");
    return { ok: true, id: res.rows[0]!.id };
  } finally {
    await pool.end();
  }
}
