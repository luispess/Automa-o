import { NextResponse } from "next/server";
import { Pool } from "pg";
import { auth } from "@/lib/auth";
import { UpdateAgentSchema } from "@/lib/contracts";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ agent_id: string }> }
): Promise<NextResponse> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const { agent_id: agentId } = await context.params;
  const json = await request.json().catch(() => null);
  const parsed = UpdateAgentSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
  }

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const d = parsed.data;
    const res = await pool.query<{ id: string }>(
      `UPDATE agents
       SET name = COALESCE($1, name),
           model = COALESCE($2, model),
           monthly_budget_usd = COALESCE($3, monthly_budget_usd),
           max_tokens_per_task = COALESCE($4, max_tokens_per_task),
           rpm_limit = COALESCE($5, rpm_limit),
           max_iterations = COALESCE($6, max_iterations),
           is_active = COALESCE($7, is_active),
           updated_at = NOW()
       WHERE id = $8 AND user_id = $9
       RETURNING id`,
      [
        d.name ?? null,
        d.model ?? null,
        d.monthlyBudgetUsd ?? null,
        d.maxTokensPerTask ?? null,
        d.rpmLimit ?? null,
        d.maxIterations ?? null,
        d.isActive ?? null,
        agentId,
        userId,
      ]
    );

    if (!res.rows[0]) {
      return NextResponse.json({ error: "AGENT_NOT_FOUND" }, { status: 404 });
    }
    return NextResponse.json({ id: res.rows[0].id, updated: true });
  } finally {
    await pool.end();
  }
}
