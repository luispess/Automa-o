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

export class BullMQManager {
  private readonly connection: Redis;
  public readonly lightQueue: Queue<EnqueueTaskJobPayload>;
  public readonly heavyQueue: Queue<EnqueueTaskJobPayload>;

  constructor(redisConfig: { url: string }) {
    this.connection = new Redis(redisConfig.url, { maxRetriesPerRequest: null });
    const defaultJobOptions: JobsOptions = {
      attempts: 3,
      backoff: { type: "exponential", delay: 1000 },
      removeOnComplete: { count: 200 },
      removeOnFail: { count: 500 },
    };

    this.lightQueue = new Queue<EnqueueTaskJobPayload>(LIGHT_QUEUE_NAME, {
      connection: this.connection,
      defaultJobOptions,
    });

    this.heavyQueue = new Queue<EnqueueTaskJobPayload>(HEAVY_QUEUE_NAME, {
      connection: this.connection,
      defaultJobOptions,
    });
  }

  async enqueueTask(payload: EnqueueTaskJobPayload): Promise<string> {
    const target = payload.tier === "heavy" ? this.heavyQueue : this.lightQueue;
    const job = await target.add("execute-task", payload, {
      jobId: `task-${payload.taskId}`,
    });
    return String(job.id ?? payload.taskId);
  }

  async getQueueMetrics(): Promise<{
    light: Record<string, number>;
    heavy: Record<string, number>;
  }> {
    const [light, heavy] = await Promise.all([
      this.lightQueue.getJobCounts("waiting", "active", "delayed", "failed", "completed"),
      this.heavyQueue.getJobCounts("waiting", "active", "delayed", "failed", "completed"),
    ]);
    return { light, heavy };
  }

  async closeAll(): Promise<void> {
    await Promise.all([this.lightQueue.close(), this.heavyQueue.close()]);
    await this.connection.quit();
  }
}
