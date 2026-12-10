import type { Pool } from "pg";

export interface SystemSliSnapshot {
  collectedAt: string;
  queueDepth: {
    lightWaiting: number;
    heavyWaiting: number;
    active: number;
    delayed: number;
    failed: number;
  };
  tasksLast24h: {
    total: number;
    completed: number;
    failed: number;
    cancelled: number;
    successRatePct: number;
    avgIterations: number;
  };
  securityLast24h: {
    blockedActions: number;
    timeoutActions: number;
  };
  devices: {
    online: number;
    offline: number;
    revoked: number;
  };
  currentMonthSpendUsd: number;
}

export interface QueueCountersProvider {
  getCounts(): Promise<{
    lightWaiting: number;
    heavyWaiting: number;
    active: number;
    delayed: number;
    failed: number;
  }>;
}

export async function collectSystemSliSnapshot(
  pool: Pool,
  userId: string,
  queueProvider?: QueueCountersProvider
): Promise<SystemSliSnapshot> {
  const periodYm = new Date().toISOString().slice(0, 7);

  const [tasksRes, secRes, devRes, budgetRes, queueDepth] = await Promise.all([
    pool.query<{
      total: string;
      completed: string;
      failed: string;
      cancelled: string;
      avg_iter: string;
    }>(
      `SELECT
         COUNT(*)::text AS total,
         COUNT(*) FILTER (WHERE status IN ('completed', 'completed_with_warnings'))::text AS completed,
         COUNT(*) FILTER (WHERE status = 'failed')::text AS failed,
         COUNT(*) FILTER (WHERE status = 'cancelled')::text AS cancelled,
         COALESCE(AVG(iterations_used), 0)::text AS avg_iter
       FROM tasks
       WHERE user_id = $1 AND created_at >= NOW() - INTERVAL '24 hours'`,
      [userId]
    ),
    pool.query<{ blocked: string; timeouts: string }>(
      `SELECT
         COUNT(*) FILTER (WHERE outcome = 'blocked')::text AS blocked,
         COUNT(*) FILTER (WHERE outcome = 'timeout')::text AS timeouts
       FROM audit_log
       WHERE user_id = $1 AND created_at >= NOW() - INTERVAL '24 hours'`,
      [userId]
    ),
    pool.query<{ online: string; offline: string; revoked: string }>(
      `SELECT
         COUNT(*) FILTER (WHERE status = 'online')::text AS online,
         COUNT(*) FILTER (WHERE status = 'offline')::text AS offline,
         COUNT(*) FILTER (WHERE status = 'revoked')::text AS revoked
       FROM devices
       WHERE user_id = $1`,
      [userId]
    ),
    pool.query<{ spent: string }>(
      `SELECT COALESCE(SUM(spent_usd), 0)::text AS spent
       FROM budget_usage
       WHERE user_id = $1 AND period_ym = $2`,
      [userId, periodYm]
    ),
    queueProvider
      ? queueProvider.getCounts()
      : Promise.resolve({
          lightWaiting: 0,
          heavyWaiting: 0,
          active: 0,
          delayed: 0,
          failed: 0,
        }),
  ]);

  const t = tasksRes.rows[0];
  const total = Number(t?.total ?? 0);
  const completed = Number(t?.completed ?? 0);
  const failed = Number(t?.failed ?? 0);
  const cancelled = Number(t?.cancelled ?? 0);
  const finishedCount = completed + failed;
  const successRatePct = finishedCount > 0 ? Number(((completed / finishedCount) * 100).toFixed(2)) : 100;

  return {
    collectedAt: new Date().toISOString(),
    queueDepth,
    tasksLast24h: {
      total,
      completed,
      failed,
      cancelled,
      successRatePct,
      avgIterations: Number(Number(t?.avg_iter ?? 0).toFixed(2)),
    },
    securityLast24h: {
      blockedActions: Number(secRes.rows[0]?.blocked ?? 0),
      timeoutActions: Number(secRes.rows[0]?.timeouts ?? 0),
    },
    devices: {
      online: Number(devRes.rows[0]?.online ?? 0),
      offline: Number(devRes.rows[0]?.offline ?? 0),
      revoked: Number(devRes.rows[0]?.revoked ?? 0),
    },
    currentMonthSpendUsd: Number(budgetRes.rows[0]?.spent ?? 0),
  };
}
