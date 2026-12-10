import { NextResponse } from "next/server";
import { Pool } from "pg";
import { auth } from "@/lib/auth";
import { CreateScopeSchema } from "@/lib/contracts";

export async function GET(request: Request): Promise<NextResponse> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const agentId = searchParams.get("agentId");

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const res = await pool.query<{
      id: string;
      agent_id: string;
      integration: string;
      root_path_or_id: string;
      can_read: boolean;
      can_write: boolean;
      can_delete: boolean;
      is_protected: boolean;
      created_at: Date;
    }>(
      agentId
        ? "SELECT * FROM scopes WHERE user_id = $1 AND agent_id = $2 ORDER BY created_at DESC"
        : "SELECT * FROM scopes WHERE user_id = $1 ORDER BY created_at DESC",
      agentId ? [userId, agentId] : [userId]
    );

    return NextResponse.json({
      items: res.rows.map((s) => ({
        id: s.id,
        agentId: s.agent_id,
        integration: s.integration,
        rootPathOrId: s.root_path_or_id,
        canRead: s.can_read,
        canWrite: s.can_write,
        canDelete: s.can_delete,
        isProtected: s.is_protected,
        createdAt: new Date(s.created_at).toISOString(),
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
  const parsed = CreateScopeSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
  }

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const d = parsed.data;
    const res = await pool.query<{ id: string }>(
      `INSERT INTO scopes (
         user_id, agent_id, integration, root_path_or_id, can_read, can_write, can_delete, is_protected
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id`,
      [userId, d.agentId, d.integration, d.rootPathOrId, d.canRead, d.canWrite, d.canDelete, d.isProtected]
    );

    return NextResponse.json({ id: res.rows[0]!.id, ...d }, { status: 201 });
  } finally {
    await pool.end();
  }
}
