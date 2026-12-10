import { describe, expect, it, vi } from "vitest";
import {
  KILL_SWITCH_CHANNEL,
  executeGlobalKillSwitch,
} from "../../apps/worker/src/kill-switch/kill-switch-handler.js";

describe("Fase 3 — Kill Switch Global (Publish + Abort LLM + Cancelled + Release Locks <= 5s)", () => {
  it("aborta streams ativos, cancela tasks, libera locks e publica evento em <= 5000ms", async () => {
    const controller1 = new AbortController();
    const controller2 = new AbortController();

    const pool = {
      query: vi.fn(async () => ({ rowCount: 3 })),
    };
    const redis = {
      publish: vi.fn(async () => 1),
    };
    const releaseAllLocks = vi.fn(async () => 4);
    const onCancelLocalAgents = vi.fn(async () => 2);

    const start = performance.now();
    const res = await executeGlobalKillSwitch({
      pool: pool as never,
      redis,
      userId: "user-1",
      reason: "OPERATOR_EMERGENCY_STOP",
      state: {
        activeControllers: new Set([controller1, controller2]),
        releaseAllLocks,
        onCancelLocalAgents,
      },
    });
    const durationMs = performance.now() - start;

    expect(durationMs).toBeLessThanOrEqual(5000);
    expect(controller1.signal.aborted).toBe(true);
    expect(controller2.signal.aborted).toBe(true);
    expect(res.abortedStreamsCount).toBe(2);
    expect(res.cancelledTasksCount).toBe(3);
    expect(res.releasedLocksCount).toBe(4);
    expect(res.notifiedAgentsCount).toBe(2);
    expect(redis.publish).toHaveBeenCalledWith(
      KILL_SWITCH_CHANNEL,
      expect.stringContaining("OPERATOR_EMERGENCY_STOP")
    );
  });
});
