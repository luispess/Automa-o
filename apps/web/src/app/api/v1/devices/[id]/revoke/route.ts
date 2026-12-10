import { NextResponse } from "next/server";
import { Redis } from "ioredis";
import { Pool } from "pg";
import { auth } from "../../../../../../lib/auth.js";

export const DEVICE_REVOKED_CHANNEL = "automator:device-revoked";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  const { id: deviceId } = await context.params;
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const redis = process.env.REDIS_URL ? new Redis(process.env.REDIS_URL) : null;

  try {
    const res = await pool.query<{ id: string; name: string; platform: string }>(
      `UPDATE devices
       SET status = 'revoked',
           revoked_at = NOW()
       WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL
       RETURNING id, name, platform`,
      [deviceId, userId]
    );

    const revoked = res.rows[0];
    if (!revoked) {
      return NextResponse.json({ error: "DEVICE_NOT_FOUND_OR_ALREADY_REVOKED" }, { status: 404 });
    }

    if (redis) {
      await redis.publish(
        DEVICE_REVOKED_CHANNEL,
        JSON.stringify({ deviceId: revoked.id, userId, revokedAt: Date.now() })
      );
    }

    await pool.query(
      `INSERT INTO audit_log (user_id, action, outcome, integration, target, metadata)
       VALUES ($1, 'device_revoked', 'executed', $2, $3, $4::jsonb)`,
      [
        userId,
        revoked.platform === "android_termux" ? "local_phone" : "local_pc",
        revoked.id,
        JSON.stringify({ name: revoked.name }),
      ]
    );

    return NextResponse.json({
      id: revoked.id,
      status: "revoked",
      disconnectedImmediately: Boolean(redis),
    });
  } finally {
    if (redis) await redis.quit();
    await pool.end();
  }
}
