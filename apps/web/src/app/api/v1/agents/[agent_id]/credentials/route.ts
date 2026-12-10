import { NextResponse } from "next/server";
import { Pool } from "pg";
import { SecretBox } from "@automator/shared";
import { auth } from "@/lib/auth";
import { SetAgentCredentialSchema } from "@/lib/contracts";

export async function POST(
  request: Request,
  context: { params: Promise<{ agent_id: string }> }
): Promise<NextResponse> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const { agent_id: agentId } = await context.params;
  const json = await request.json().catch(() => null);
  const parsed = SetAgentCredentialSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
  }

  const secretBox = new SecretBox(process.env.ENCRYPTION_MASTER_KEY ?? "");
  const encryptedKey = secretBox.encrypt(parsed.data.apiKey);
  const fingerprint = SecretBox.fingerprint(parsed.data.apiKey);

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    await pool.query(
      "UPDATE agent_credentials SET revoked_at = NOW() WHERE agent_id = $1 AND user_id = $2 AND revoked_at IS NULL",
      [agentId, userId]
    );

    const res = await pool.query<{ id: string }>(
      `INSERT INTO agent_credentials (user_id, agent_id, provider, encrypted_key, key_fingerprint)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      [userId, agentId, parsed.data.provider, encryptedKey, fingerprint]
    );

    // Nunca retorna a chave em texto claro (writeOnly)
    return NextResponse.json(
      {
        id: res.rows[0]!.id,
        agentId,
        provider: parsed.data.provider,
        keyFingerprint: fingerprint,
      },
      { status: 201 }
    );
  } finally {
    await pool.end();
  }
}
