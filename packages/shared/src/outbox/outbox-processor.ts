import type { Pool } from "pg";

export interface OutboxRecord {
  id: string;
  user_id: string;
  idempotency_key: string;
  event_type: string;
  payload: Record<string, unknown>;
  status: "pending" | "processed" | "dead_letter";
  attempts: number;
}

export class OutboxProcessor {
  constructor(
    private readonly pool: Pool,
    private readonly dispatcher: (event: OutboxRecord) => Promise<void>,
    private readonly maxAttempts = 3,
    private readonly baseBackoffMs = 1000
  ) {}

  async emit(params: {
    userId: string;
    idempotencyKey: string;
    eventType: string;
    payload: Record<string, unknown>;
  }): Promise<{ id: string; deduplicated: boolean }> {
    const inserted = await this.pool.query<{ id: string }>(
      `INSERT INTO outbox_events (user_id, idempotency_key, event_type, payload, status, attempts)
       VALUES ($1, $2, $3, $4::jsonb, 'pending', 0)
       ON CONFLICT (idempotency_key) DO NOTHING
       RETURNING id`,
      [params.userId, params.idempotencyKey, params.eventType, JSON.stringify(params.payload)]
    );

    if (inserted.rows[0]) {
      return { id: inserted.rows[0].id, deduplicated: false };
    }

    const existing = await this.pool.query<{ id: string }>(
      "SELECT id FROM outbox_events WHERE idempotency_key = $1",
      [params.idempotencyKey]
    );
    return { id: existing.rows[0]?.id ?? "", deduplicated: true };
  }

  async drain(limit = 20): Promise<{
    processed: number;
    retried: number;
    deadLettered: number;
  }> {
    const batch = await this.pool.query<OutboxRecord>(
      `SELECT id, user_id, idempotency_key, event_type, payload, status, attempts
       FROM outbox_events
       WHERE status = 'pending' AND next_retry_at <= NOW()
       ORDER BY created_at ASC
       LIMIT $1`,
      [limit]
    );

    let processed = 0;
    let retried = 0;
    let deadLettered = 0;

    for (const event of batch.rows) {
      try {
        await this.dispatcher(event);
        await this.pool.query(
          "UPDATE outbox_events SET status = 'processed' WHERE id = $1",
          [event.id]
        );
        processed++;
      } catch {
        const nextAttempts = event.attempts + 1;
        if (nextAttempts >= this.maxAttempts) {
          await this.pool.query(
            "UPDATE outbox_events SET status = 'dead_letter', attempts = $2 WHERE id = $1",
            [event.id, nextAttempts]
          );
          deadLettered++;
        } else {
          const backoffMs = this.baseBackoffMs * Math.pow(2, nextAttempts - 1);
          await this.pool.query(
            `UPDATE outbox_events
             SET attempts = $2,
                 next_retry_at = NOW() + ($3 || ' milliseconds')::interval
             WHERE id = $1`,
            [event.id, nextAttempts, String(backoffMs)]
          );
          retried++;
        }
      }
    }

    return { processed, retried, deadLettered };
  }
}
