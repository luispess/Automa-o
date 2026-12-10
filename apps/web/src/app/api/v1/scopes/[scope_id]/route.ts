import { NextResponse } from "next/server";
import { Pool } from "pg";
import { auth } from "@/lib/auth";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ scope_id: string }> }
): Promise<NextResponse> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const { scope_id: scopeId } = await context.params;
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const res = await pool.query(
      "DELETE FROM scopes WHERE id = $1 AND user_id = $2",
      [scopeId, userId]
    );
    if ((res.rowCount ?? 0) === 0) {
      return NextResponse.json({ error: "SCOPE_NOT_FOUND" }, { status: 404 });
    }
    return NextResponse.json({ id: scopeId, deleted: true });
  } finally {
    await pool.end();
  }
}
