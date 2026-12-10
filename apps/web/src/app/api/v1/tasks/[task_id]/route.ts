import { NextResponse } from "next/server";
import { Pool } from "pg";
import { auth } from "@/lib/auth";

export async function GET(
  _request: Request,
  context: { params: Promise<{ task_id: string }> }
): Promise<NextResponse> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const { task_id: taskId } = await context.params;
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });

  try {
    const taskRes = await pool.query<Record<string, unknown>>(
      "SELECT * FROM tasks WHERE id = $1 AND user_id = $2",
      [taskId, userId]
    );
    const task = taskRes.rows[0];
    if (!task) {
      return NextResponse.json({ error: "TASK_NOT_FOUND" }, { status: 404 });
    }

    const [auditRes, reportRes, filesRes] = await Promise.all([
      pool.query<Record<string, unknown>>(
        "SELECT * FROM audit_log WHERE task_id = $1 AND user_id = $2 ORDER BY created_at ASC",
        [taskId, userId]
      ),
      pool.query<Record<string, unknown>>(
        "SELECT * FROM reports WHERE task_id = $1 AND user_id = $2",
        [taskId, userId]
      ),
      pool.query<Record<string, unknown>>(
        "SELECT * FROM task_files WHERE task_id = $1 AND user_id = $2 ORDER BY created_at ASC",
        [taskId, userId]
      ),
    ]);

    return NextResponse.json({
      task,
      timeline: auditRes.rows,
      report: reportRes.rows[0] ?? null,
      files: filesRes.rows,
    });
  } finally {
    await pool.end();
  }
}
