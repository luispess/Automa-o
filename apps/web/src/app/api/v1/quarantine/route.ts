import { NextResponse } from "next/server";
import { Pool } from "pg";
import { auth } from "@/lib/auth";

export async function GET(): Promise<NextResponse> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const res = await pool.query<{
      id: string;
      task_id: string;
      agent_id: string;
      integration: string;
      original_path: string;
      sha256_hash: string;
      byte_size: string;
      restored_at: Date | null;
      expires_at: Date;
      created_at: Date;
    }>(
      `SELECT id, task_id, agent_id, integration, original_path, sha256_hash, byte_size, restored_at, expires_at, created_at
       FROM quarantine
       WHERE user_id = $1
       ORDER BY created_at DESC`,
      [userId]
    );

    return NextResponse.json({
      items: res.rows.map((q) => ({
        id: q.id,
        taskId: q.task_id,
        agentId: q.agent_id,
        integration: q.integration,
        originalPath: q.original_path,
        sha256Hash: q.sha256_hash,
        byteSize: Number(q.byte_size),
        restoredAt: q.restored_at ? new Date(q.restored_at).toISOString() : null,
        expiresAt: new Date(q.expires_at).toISOString(),
        createdAt: new Date(q.created_at).toISOString(),
      })),
    });
  } finally {
    await pool.end();
  }
}
