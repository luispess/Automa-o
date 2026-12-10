import type { Pool } from "pg";
import type { Redis } from "ioredis";

export const KILL_SWITCH_CHANNEL = "automator:kill-switch";

export interface KillSwitchState {
  activeControllers: Set<AbortController>;
  releaseAllLocks?: (userId: string) => Promise<number>;
  onCancelLocalAgents?: (reason: string) => Promise<number>;
}

export async function executeGlobalKillSwitch(params: {
  pool: Pool;
  redis: Pick<Redis, "publish">;
  userId: string;
  reason: string;
  state: KillSwitchState;
}): Promise<{
  cancelledTasksCount: number;
  abortedStreamsCount: number;
  releasedLocksCount: number;
  notifiedAgentsCount: number;
  elapsedMs: number;
}> {
  const startedAt = Date.now();

  let abortedStreamsCount = 0;
  for (const controller of params.state.activeControllers) {
    controller.abort(params.reason);
    abortedStreamsCount++;
  }
  params.state.activeControllers.clear();

  const [updated, releasedLocksCount, notifiedAgentsCount] = await Promise.all([
    params.pool.query(
      `UPDATE tasks
       SET status = 'cancelled', finished_at = NOW()
       WHERE user_id = $1 AND status IN ('pending', 'running')`,
      [params.userId]
    ),
    params.state.releaseAllLocks ? params.state.releaseAllLocks(params.userId) : Promise.resolve(0),
    params.state.onCancelLocalAgents
      ? params.state.onCancelLocalAgents(params.reason)
      : Promise.resolve(0),
    params.redis.publish(
      KILL_SWITCH_CHANNEL,
      JSON.stringify({
        type: "KILL_SWITCH",
        userId: params.userId,
        reason: params.reason,
        triggeredAt: Date.now(),
      })
    ),
  ]);

  const elapsedMs = Date.now() - startedAt;

  return {
    cancelledTasksCount: updated.rowCount ?? 0,
    abortedStreamsCount,
    releasedLocksCount,
    notifiedAgentsCount,
    elapsedMs,
  };
}
