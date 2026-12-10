import { NextResponse } from "next/server";
import { Pool } from "pg";
import { auth } from "@/lib/auth";

export async function POST(
  _request: Request,
  context: { params: Promise<{ skill_id: string }> }
): Promise<NextResponse> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const { skill_id: skillId } = await context.params;
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const res = await pool.query<{ id: string; name: string }>(
      `UPDATE skills
       SET status = 'deprecated'
       WHERE id = $1 AND user_id = $2
       RETURNING id, name`,
      [skillId, userId]
    );
    if (!res.rows[0]) {
      return NextResponse.json({ error: "SKILL_NOT_FOUND" }, { status: 404 });
    }
    return NextResponse.json({ id: res.rows[0].id, name: res.rows[0].name, status: "deprecated" });
  } finally {
    await pool.end();
  }
}
