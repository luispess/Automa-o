import type { Pool } from "pg";
import type { Redis } from "ioredis";

export const KILL_SWITCH_CHANNEL = "automator:kill-switch";

export interface KillSwitchState {
  activeControllers: Set<AbortController>;
  onCancelLocalAgents?: (reason: string) => Promise<number>;
}

export async function executeGlobalKillSwitch(params: {
  pool: Pool;
  redis: Redis;
  userId: string;
  reason: string;
  state: KillSwitchState;
}): Promise<{ cancelledTasksCount: number; abortedStreamsCount: number; notifiedAgentsCount: number }> {
  let abortedStreamsCount = 0;
  for (const controller of params.state.activeControllers) {
    controller.abort(params.reason);
    abortedStreamsCount++;
  }
  params.state.activeControllers.clear();

  const updated = await params.pool.query(
    `UPDATE tasks
     SET status = 'cancelled', finished_at = NOW()
     WHERE user_id = $1 AND status IN ('pending', 'running')`,
    [params.userId]
  );

  await params.redis.publish(
    KILL_SWITCH_CHANNEL,
    JSON.stringify({
      type: "KILL_SWITCH",
      userId: params.userId,
      reason: params.reason,
      triggeredAt: Date.now(),
    })
  );

  const notifiedAgentsCount = params.state.onCancelLocalAgents
    ? await params.state.onCancelLocalAgents(params.reason)
    : 0;

  return {
    cancelledTasksCount: updated.rowCount ?? 0,
    abortedStreamsCount,
    notifiedAgentsCount,
  };
}
