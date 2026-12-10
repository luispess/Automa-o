import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { Pool } from "pg";
import { SecretBox } from "@automator/shared";
import { auth } from "../../../../lib/auth.js";

const VALID_PLATFORMS = new Set(["pc_linux", "pc_macos", "pc_windows", "android_termux"]);

export async function GET(): Promise<NextResponse> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const res = await pool.query<{
      id: string;
      name: string;
      platform: string;
      allowed_root: string;
      status: string;
      last_seen_at: Date | null;
      revoked_at: Date | null;
      created_at: Date;
    }>(
      `SELECT id, name, platform, allowed_root, status, last_seen_at, revoked_at, created_at
       FROM devices
       WHERE user_id = $1
       ORDER BY created_at DESC`,
      [userId]
    );

    return NextResponse.json({
      items: res.rows.map((d) => ({
        id: d.id,
        name: d.name,
        platform: d.platform,
        allowedRoot: d.allowed_root,
        status: d.status,
        lastSeenAt: d.last_seen_at ? new Date(d.last_seen_at).toISOString() : null,
        revokedAt: d.revoked_at ? new Date(d.revoked_at).toISOString() : null,
        createdAt: new Date(d.created_at).toISOString(),
      })),
    });
  } finally {
    await pool.end();
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    name?: string;
    platform?: string;
    allowedRoot?: string;
  };

  const name = (body.name ?? "").trim();
  const platform = (body.platform ?? "").trim();
  const allowedRoot = (body.allowedRoot ?? "").trim();

  if (!name || !VALID_PLATFORMS.has(platform) || !allowedRoot) {
    return NextResponse.json(
      { error: "INVALID_DEVICE_PAYLOAD", message: "name, valid platform and allowedRoot are required" },
      { status: 400 }
    );
  }

  const masterKey = process.env.ENCRYPTION_MASTER_KEY ?? "";
  const secretBox = new SecretBox(masterKey);

  // Credenciais exibidas UMA única vez no retorno do pareamento
  const oneTimeDeviceToken = `devtok_${crypto.randomBytes(24).toString("hex")}`;
  const oneTimeDeviceSecret = crypto.randomBytes(32).toString("hex");
  const tokenHash = crypto.createHash("sha256").update(oneTimeDeviceToken, "utf8").digest("hex");
  const encryptedSecret = secretBox.encrypt(oneTimeDeviceSecret);

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const res = await pool.query<{ id: string; created_at: Date }>(
      `INSERT INTO devices (user_id, name, platform, token_hash, device_secret_encrypted, allowed_root, status)
       VALUES ($1, $2, $3, $4, $5, $6, 'offline')
       RETURNING id, created_at`,
      [userId, name, platform, tokenHash, encryptedSecret, allowedRoot]
    );

    const created = res.rows[0]!;
    await pool.query(
      `INSERT INTO audit_log (user_id, action, outcome, integration, target, metadata)
       VALUES ($1, 'device_paired', 'executed', $2, $3, $4::jsonb)`,
      [
        userId,
        platform === "android_termux" ? "local_phone" : "local_pc",
        created.id,
        JSON.stringify({ name, platform, allowedRoot }),
      ]
    );

    return NextResponse.json(
      {
        id: created.id,
        name,
        platform,
        allowedRoot,
        status: "offline",
        createdAt: new Date(created.created_at).toISOString(),
        oneTimeCredentials: {
          deviceId: created.id,
          deviceToken: oneTimeDeviceToken,
          deviceSecret: oneTimeDeviceSecret,
        },
      },
      { status: 201 }
    );
  } finally {
    await pool.end();
  }
}
