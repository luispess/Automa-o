import { NextResponse } from "next/server";
import { Pool } from "pg";
import { auth } from "@/lib/auth";

export async function GET(request: Request): Promise<NextResponse> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const format = searchParams.get("format") ?? "json";
  const outcome = searchParams.get("outcome");
  const integration = searchParams.get("integration");
  const limit = Math.min(200, Math.max(1, Number(searchParams.get("limit") ?? "50")));

  const conditions: string[] = ["a.user_id = $1"];
  const params: unknown[] = [userId];

  if (outcome) {
    params.push(outcome);
    conditions.push(`a.outcome = $${params.length}`);
  }
  if (integration) {
    params.push(integration);
    conditions.push(`a.integration = $${params.length}`);
  }

  params.push(limit);

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const res = await pool.query<{
      id: string;
      task_id: string | null;
      agent_id: string | null;
      action: string;
      outcome: string;
      integration: string;
      target: string | null;
      before_hash: string | null;
      after_hash: string | null;
      created_at: Date;
      has_snapshot: boolean;
    }>(
      `SELECT a.id, a.task_id, a.agent_id, a.action, a.outcome, a.integration, a.target,
              a.before_hash, a.after_hash, a.created_at,
              EXISTS(SELECT 1 FROM snapshots s WHERE s.audit_id = a.id) AS has_snapshot
       FROM audit_log a
       WHERE ${conditions.join(" AND ")}
       ORDER BY a.created_at DESC
       LIMIT $${params.length}`,
      params
    );

    const items = res.rows.map((r) => ({
      id: r.id,
      taskId: r.task_id,
      agentId: r.agent_id,
      action: r.action,
      outcome: r.outcome,
      integration: r.integration,
      target: r.target,
      beforeHash: r.before_hash,
      afterHash: r.after_hash,
      hasSnapshot: r.has_snapshot,
      createdAt: new Date(r.created_at).toISOString(),
    }));

    if (format === "csv") {
      const header = "id,createdAt,integration,action,outcome,target,beforeHash,afterHash";
      const lines = items.map((i) =>
        [
          i.id,
          i.createdAt,
          i.integration,
          i.action,
          i.outcome,
          JSON.stringify(i.target ?? ""),
          i.beforeHash ?? "",
          i.afterHash ?? "",
        ].join(",")
      );
      return new NextResponse([header, ...lines].join("\n"), {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="audit-log.csv"',
        },
      });
    }

    return NextResponse.json({ items });
  } finally {
    await pool.end();
  }
}
