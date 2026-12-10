import { NextResponse } from "next/server";
import { Redis } from "ioredis";
import { Pool } from "pg";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface DependencyCheck {
  ok: boolean;
  latencyMs: number;
  error?: string;
}

export async function GET(): Promise<NextResponse> {
  const startedAt = Date.now();

  const dbCheck: DependencyCheck = { ok: false, latencyMs: 0 };
  const redisCheck: DependencyCheck = { ok: false, latencyMs: 0 };

  if (process.env.DATABASE_URL) {
    const t0 = Date.now();
    const pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      connectionTimeoutMillis: 3000,
    });
    try {
      await pool.query("SELECT 1");
      dbCheck.ok = true;
      dbCheck.latencyMs = Date.now() - t0;
    } catch (err) {
      dbCheck.latencyMs = Date.now() - t0;
      dbCheck.error = err instanceof Error ? err.message : "DB_UNREACHABLE";
    } finally {
      await pool.end().catch(() => undefined);
    }
  } else {
    dbCheck.error = "DATABASE_URL_MISSING";
  }

  if (process.env.REDIS_URL) {
    const t0 = Date.now();
    const redis = new Redis(process.env.REDIS_URL, {
      connectTimeout: 3000,
      maxRetriesPerRequest: 1,
      lazyConnect: true,
    });
    try {
      await redis.connect();
      const pong = await redis.ping();
      redisCheck.ok = pong === "PONG";
      redisCheck.latencyMs = Date.now() - t0;
    } catch (err) {
      redisCheck.latencyMs = Date.now() - t0;
      redisCheck.error = err instanceof Error ? err.message : "REDIS_UNREACHABLE";
    } finally {
      await redis.quit().catch(() => undefined);
    }
  } else {
    redisCheck.error = "REDIS_URL_MISSING";
  }

  const healthy = dbCheck.ok && redisCheck.ok;

  return NextResponse.json(
    {
      status: healthy ? "ok" : "degraded",
      service: "automator-web",
      timestamp: new Date().toISOString(),
      totalLatencyMs: Date.now() - startedAt,
      dependencies: {
        postgres: dbCheck,
        redis: redisCheck,
      },
    },
    { status: healthy ? 200 : 503 }
  );
}
