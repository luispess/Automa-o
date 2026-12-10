import { NextResponse } from "next/server";
import { Pool } from "pg";
import { auth } from "@/lib/auth";
import { CreateAgentSchema } from "@/lib/contracts";

export async function GET(): Promise<NextResponse> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const res = await pool.query<{
      id: string;
      name: string;
      provider: string;
      model: string;
      monthly_budget_usd: string;
      max_tokens_per_task: number;
      rpm_limit: number;
      max_iterations: number;
      is_active: boolean;
      created_at: Date;
    }>(
      `SELECT id, name, provider, model, monthly_budget_usd, max_tokens_per_task, rpm_limit, max_iterations, is_active, created_at
       FROM agents WHERE user_id = $1 ORDER BY created_at DESC`,
      [userId]
    );

    return NextResponse.json({
      items: res.rows.map((r) => ({
        id: r.id,
        name: r.name,
        provider: r.provider,
        model: r.model,
        monthlyBudgetUsd: Number(r.monthly_budget_usd),
        maxTokensPerTask: r.max_tokens_per_task,
        rpmLimit: r.rpm_limit,
        maxIterations: r.max_iterations,
        isActive: r.is_active,
        createdAt: new Date(r.created_at).toISOString(),
      })),
    });
  } finally {
    await pool.end();
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const json = await request.json().catch(() => null);
  const parsed = CreateAgentSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
      { status: 400 }
    );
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

    return NextResponse.json({ id: res.rows[0]!.id, ...parsed.data }, { status: 201 });
  } finally {
    await pool.end();
  }
}
