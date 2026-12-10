import { NextResponse } from "next/server";
import { Pool } from "pg";
import { R2StorageClient } from "@automator/shared";
import { auth } from "@/lib/auth";

export async function GET(
  _request: Request,
  context: { params: Promise<{ audit_id: string }> }
): Promise<NextResponse> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const { audit_id: auditId } = await context.params;
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const storage = new R2StorageClient({
    endpoint: process.env.R2_ENDPOINT ?? "",
    accessKeyId: process.env.R2_ACCESS_KEY_ID ?? "",
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY ?? "",
    bucketName: process.env.R2_BUCKET_NAME ?? "automator-vault",
  });

  try {
    const res = await pool.query<{ r2_key: string; before_hash: string; after_hash: string }>(
      "SELECT r2_key, before_hash, after_hash FROM snapshots WHERE audit_id = $1 AND user_id = $2",
      [auditId, userId]
    );
    const snap = res.rows[0];
    if (!snap) {
      return NextResponse.json({ error: "SNAPSHOT_NOT_FOUND" }, { status: 404 });
    }

    const url = await storage.getPresignedReadUrl(snap.r2_key, 300);
    return NextResponse.json({
      auditId,
      url,
      expiresInSeconds: 300,
      beforeHash: snap.before_hash,
      afterHash: snap.after_hash,
    });
  } finally {
    await pool.end();
  }
}
