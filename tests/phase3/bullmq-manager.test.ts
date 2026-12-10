import { describe, expect, it, vi } from "vitest";
import {
  BullMQManager,
  classifyRetryStrategy,
  getAgentQueueName,
} from "../../packages/shared/src/queue/bullmq-manager.js";

vi.mock("bullmq", () => {
  class MockQueue {
    public readonly name: string;
    public readonly addedJobs: Array<{ name: string; data: unknown; opts: unknown }> = [];
    constructor(name: string) {
      this.name = name;
    }
    async add(name: string, data: unknown, opts: unknown) {
      this.addedJobs.push({ name, data, opts });
      return { id: (opts as { jobId?: string })?.jobId ?? "job-1" };
    }
    async close() {}
  }
  return { Queue: MockQueue };
});

describe("Fase 3 — BullMQManager (Filas Isoladas por Agente e Retries por Tipo de Erro)", () => {
  it("isola filas por agente e tier evitando head-of-line blocking entre agentes", async () => {
    const fakeRedis = { quit: vi.fn(async () => "OK") };
    const manager = new BullMQManager({ url: "redis://localhost:6379", connection: fakeRedis as never });

    const resA = await manager.enqueueTask({
      taskId: "t-1",
      userId: "u-1",
      agentId: "agent-alpha",
      tier: "light",
      enqueuedAt: new Date().toISOString(),
    });
    const resB = await manager.enqueueTask({
      taskId: "t-2",
      userId: "u-1",
      agentId: "agent-beta",
      tier: "heavy",
      enqueuedAt: new Date().toISOString(),
    });

    expect(resA.queueName).toBe(getAgentQueueName("agent-alpha", "light"));
    expect(resB.queueName).toBe(getAgentQueueName("agent-beta", "heavy"));
    expect(resA.queueName).not.toBe(resB.queueName);

    await manager.closeAll();
    expect(fakeRedis.quit).toHaveBeenCalledOnce();
  });

  it("classifica política de retry por tipo de erro e aplica backoff exponencial apenas para transitórios", async () => {
    expect(classifyRetryStrategy("rate_limit_429")).toEqual({ shouldRetry: true, backoffMs: 5000 });
    expect(classifyRetryStrategy("transient_network")).toEqual({ shouldRetry: true, backoffMs: 1500 });
    expect(classifyRetryStrategy("policy_violation").shouldRetry).toBe(false);
    expect(classifyRetryStrategy("budget_exceeded").shouldRetry).toBe(false);

    const fakeRedis = { quit: vi.fn(async () => "OK") };
    const manager = new BullMQManager({ url: "redis://localhost:6379", connection: fakeRedis as never });

    const payload = {
      taskId: "t-99",
      userId: "u-1",
      agentId: "agent-alpha",
      tier: "light" as const,
      enqueuedAt: new Date().toISOString(),
    };

    const retry429 = await manager.requeueWithBackoff(payload, "rate_limit_429", 2);
    expect(retry429).toEqual({ requeued: true, delayMs: 10_000 });

    const retryPolicy = await manager.requeueWithBackoff(payload, "policy_violation", 1);
    expect(retryPolicy).toEqual({ requeued: false, delayMs: 0 });
  });
});
