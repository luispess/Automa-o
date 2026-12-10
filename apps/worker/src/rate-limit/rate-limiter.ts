export interface TokenBucketState {
  tokens: number;
  lastRefillMs: number;
}

export class RateLimitExceededError extends Error {
  public readonly statusCode = 429;
  public readonly retryAfterMs: number;

  constructor(retryAfterMs: number) {
    super(`HTTP 429 Rate Limit Exceeded. Retry after ${retryAfterMs}ms`);
    this.name = "RateLimitExceededError";
    this.retryAfterMs = retryAfterMs;
  }
}

export class TokenBucketRateLimiter {
  private readonly buckets = new Map<string, TokenBucketState>();

  constructor(
    private readonly capacityPerMinute: number,
    private readonly baseBackoffMs = 2_000
  ) {
    if (capacityPerMinute <= 0) {
      throw new Error("INVALID_RPM_CAPACITY");
    }
  }

  consume(
    key: string,
    nowMs = Date.now()
  ): { allowed: boolean; remainingTokens: number; retryAfterMs: number } {
    const refillRatePerMs = this.capacityPerMinute / 60_000;
    let bucket = this.buckets.get(key);

    if (!bucket) {
      bucket = { tokens: this.capacityPerMinute, lastRefillMs: nowMs };
      this.buckets.set(key, bucket);
    } else {
      const elapsed = Math.max(0, nowMs - bucket.lastRefillMs);
      bucket.tokens = Math.min(this.capacityPerMinute, bucket.tokens + elapsed * refillRatePerMs);
      bucket.lastRefillMs = nowMs;
    }

    if (bucket.tokens >= 1) {
      bucket.tokens -= 1;
      return {
        allowed: true,
        remainingTokens: Math.floor(bucket.tokens),
        retryAfterMs: 0,
      };
    }

    const deficit = 1 - bucket.tokens;
    const retryAfterMs = Math.ceil(deficit / refillRatePerMs);
    return {
      allowed: false,
      remainingTokens: 0,
      retryAfterMs,
    };
  }

  compute429RequeueDelayMs(attempt: number, retryAfterHeaderSeconds?: number): number {
    if (retryAfterHeaderSeconds !== undefined && retryAfterHeaderSeconds > 0) {
      return retryAfterHeaderSeconds * 1000;
    }
    return this.baseBackoffMs * Math.pow(2, Math.max(0, attempt - 1));
  }
}
