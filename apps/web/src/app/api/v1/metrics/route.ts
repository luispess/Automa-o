import { NextResponse } from "next/server";
import { Pool } from "pg";
import { BullMQManager, collectSystemSliSnapshot } from "@automator/shared";
import { auth } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const bull = process.env.REDIS_URL ? new BullMQManager({ url: process.env.REDIS_URL }) : null;

  try {
    const snapshot = await collectSystemSliSnapshot(
      pool,
      userId,
      bull
        ? {
            async getCounts() {
              const counts = await bull.getQueueMetrics();
              return {
                lightWaiting: counts.light.waiting ?? 0,
                heavyWaiting: counts.heavy.waiting ?? 0,
                active: (counts.light.active ?? 0) + (counts.heavy.active ?? 0),
                delayed: (counts.light.delayed ?? 0) + (counts.heavy.delayed ?? 0),
                failed: (counts.light.failed ?? 0) + (counts.heavy.failed ?? 0),
              };
            },
          }
        : undefined
    );

    return NextResponse.json(snapshot);
  } finally {
    if (bull) await bull.closeAll();
    await pool.end();
  }
}
