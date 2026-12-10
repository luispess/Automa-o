import { describe, expect, it } from "vitest";
import { TokenBucketRateLimiter } from "../../apps/worker/src/rate-limit/rate-limiter.js";

describe("Fase 3 — TokenBucketRateLimiter (RPM + Backoff em 429)", () => {
  it("controla consumo de tokens por minuto e reabastece proporcionalmente ao tempo", () => {
    const limiter = new TokenBucketRateLimiter(3, 2000);
    const t0 = 1_000_000;

    expect(limiter.consume("agent-1", t0).allowed).toBe(true);
    expect(limiter.consume("agent-1", t0).allowed).toBe(true);
    expect(limiter.consume("agent-1", t0).allowed).toBe(true);

    // 4ª requisição no mesmo instante é bloqueada
    const blocked = limiter.consume("agent-1", t0);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterMs).toBeGreaterThan(0);

    // Após 20 segundos (1/3 de minuto), 1 token é reabastecido
    const afterRefill = limiter.consume("agent-1", t0 + 20_000);
    expect(afterRefill.allowed).toBe(true);
  });

  it("calcula delay de requeue exponencial ou respeita Retry-After em resposta 429", () => {
    const limiter = new TokenBucketRateLimiter(10, 2000);

    expect(limiter.compute429RequeueDelayMs(1)).toBe(2000);
    expect(limiter.compute429RequeueDelayMs(2)).toBe(4000);
    expect(limiter.compute429RequeueDelayMs(3)).toBe(8000);
    expect(limiter.compute429RequeueDelayMs(1, 15)).toBe(15_000);
  });
});
