import { Queue, type JobsOptions } from "bullmq";
import { Redis } from "ioredis";

export const LIGHT_QUEUE_NAME = "automator:tasks:light";
export const HEAVY_QUEUE_NAME = "automator:tasks:heavy";

export interface EnqueueTaskJobPayload {
  taskId: string;
  userId: string;
  agentId: string;
  tier: "light" | "heavy";
  enqueuedAt: string;
}

export type TaskErrorCategory =
  | "rate_limit_429"
  | "transient_network"
  | "policy_violation"
  | "budget_exceeded"
  | "invalid_input";

export function classifyRetryStrategy(errorCategory: TaskErrorCategory): {
  shouldRetry: boolean;
  backoffMs: number;
} {
  switch (errorCategory) {
    case "rate_limit_429":
      return { shouldRetry: true, backoffMs: 5_000 };
    case "transient_network":
      return { shouldRetry: true, backoffMs: 1_500 };
    case "policy_violation":
    case "budget_exceeded":
    case "invalid_input":
      return { shouldRetry: false, backoffMs: 0 };
  }
}

export function getAgentQueueName(agentId: string, tier: "light" | "heavy"): string {
  return `automator:agent:${agentId}:${tier}`;
}

export class BullMQManager {
  private readonly connection: Redis;
  private readonly agentQueues = new Map<string, Queue<EnqueueTaskJobPayload>>();
  private readonly defaultJobOptions: JobsOptions;

  constructor(redisConfig: { url: string; connection?: Redis }) {
    this.connection =
      redisConfig.connection ?? new Redis(redisConfig.url, { maxRetriesPerRequest: null });
    this.defaultJobOptions = {
      attempts: 3,
      backoff: { type: "exponential", delay: 1000 },
      removeOnComplete: { count: 200 },
      removeOnFail: { count: 500 },
    };
  }

  getOrCreateAgentQueue(agentId: string, tier: "light" | "heavy"): Queue<EnqueueTaskJobPayload> {
    const queueName = getAgentQueueName(agentId, tier);
    let existing = this.agentQueues.get(queueName);
    if (!existing) {
      existing = new Queue<EnqueueTaskJobPayload>(queueName, {
        connection: this.connection,
        defaultJobOptions: this.defaultJobOptions,
      });
      this.agentQueues.set(queueName, existing);
    }
    return existing;
  }

  async enqueueTask(payload: EnqueueTaskJobPayload): Promise<{ jobId: string; queueName: string }> {
    const queueName = getAgentQueueName(payload.agentId, payload.tier);
    const queue = this.getOrCreateAgentQueue(payload.agentId, payload.tier);
    const job = await queue.add("execute-task", payload, {
      jobId: `task-${payload.taskId}`,
    });
    return {
      jobId: String(job.id ?? payload.taskId),
      queueName,
    };
  }

  async requeueWithBackoff(
    payload: EnqueueTaskJobPayload,
    errorCategory: TaskErrorCategory,
    attemptNumber: number
  ): Promise<{ requeued: boolean; delayMs: number }> {
    const strategy = classifyRetryStrategy(errorCategory);
    if (!strategy.shouldRetry) {
      return { requeued: false, delayMs: 0 };
    }
    const delayMs = strategy.backoffMs * Math.pow(2, Math.max(0, attemptNumber - 1));
    const queue = this.getOrCreateAgentQueue(payload.agentId, payload.tier);
    await queue.add("execute-task", payload, {
      jobId: `task-${payload.taskId}-retry-${attemptNumber}`,
      delay: delayMs,
    });
    return { requeued: true, delayMs };
  }

  async closeAll(): Promise<void> {
    await Promise.all(Array.from(this.agentQueues.values()).map((q) => q.close()));
    this.agentQueues.clear();
    await this.connection.quit();
  }
}
