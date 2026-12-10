import { NextResponse } from "next/server";
import { Pool } from "pg";
import { BullMQManager } from "@automator/shared";
import { auth } from "@/lib/auth";
import { CreateTaskSchema } from "@/lib/contracts";

export async function GET(request: Request): Promise<NextResponse> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const status = searchParams.get("status");
  const agentId = searchParams.get("agentId");

  const conditions: string[] = ["user_id = $1"];
  const params: unknown[] = [userId];

  if (status) {
    params.push(status);
    conditions.push(`status = $${params.length}`);
  }
  if (agentId) {
    params.push(agentId);
    conditions.push(`agent_id = $${params.length}`);
  }

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const res = await pool.query<{
      id: string;
      agent_id: string;
      title: string;
      status: string;
      branch_name: string | null;
      pr_url: string | null;
      iterations_used: number;
      created_at: Date;
      finished_at: Date | null;
    }>(
      `SELECT id, agent_id, title, status, branch_name, pr_url, iterations_used, created_at, finished_at
       FROM tasks
       WHERE ${conditions.join(" AND ")}
       ORDER BY created_at DESC
       LIMIT 100`,
      params
    );

    return NextResponse.json({
      items: res.rows.map((t) => ({
        id: t.id,
        agentId: t.agent_id,
        title: t.title,
        status: t.status,
        branchName: t.branch_name,
        prUrl: t.pr_url,
        iterationsUsed: t.iterations_used,
        createdAt: new Date(t.created_at).toISOString(),
        finishedAt: t.finished_at ? new Date(t.finished_at).toISOString() : null,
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
  const parsed = CreateTaskSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const bull = process.env.REDIS_URL ? new BullMQManager({ url: process.env.REDIS_URL }) : null;

  try {
    const res = await pool.query<{ id: string; created_at: Date }>(
      `INSERT INTO tasks (user_id, agent_id, title, prompt, declared_scope, status)
       VALUES ($1, $2, $3, $4, $5::jsonb, 'pending')
       RETURNING id, created_at`,
      [
        userId,
        parsed.data.agentId,
        parsed.data.title,
        parsed.data.prompt,
        parsed.data.declaredScope ? JSON.stringify(parsed.data.declaredScope) : null,
      ]
    );

    const taskId = res.rows[0]!.id;

    if (bull) {
      await bull.enqueueTask({
        taskId,
        userId,
        agentId: parsed.data.agentId,
        tier: parsed.data.tier,
        enqueuedAt: new Date().toISOString(),
      });
    }

    return NextResponse.json(
      {
        id: taskId,
        status: "pending",
        createdAt: new Date(res.rows[0]!.created_at).toISOString(),
      },
      { status: 201 }
    );
  } finally {
    if (bull) await bull.closeAll();
    await pool.end();
  }
}
