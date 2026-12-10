import { describe, expect, it, vi } from "vitest";
import {
  OutboxProcessor,
  type OutboxRecord,
} from "../../packages/shared/src/outbox/outbox-processor.js";

describe("Fase 2 — OutboxProcessor (emit + drain, backoff, dead_letter e idempotency_key)", () => {
  it("garante idempotência por idempotency_key, aplica backoff e envia para dead_letter após maxAttempts", async () => {
    const records: Array<OutboxRecord & { id: string }> = [];

    const mockPool = {
      query: vi.fn(async (sql: string, params: unknown[]) => {
        if (sql.includes("INSERT INTO outbox_events")) {
          const key = String(params[1]);
          if (records.some((r) => r.idempotency_key === key)) {
            return { rows: [] };
          }
          const id = `outbox-${records.length + 1}`;
          records.push({
            id,
            user_id: String(params[0]),
            idempotency_key: key,
            event_type: String(params[2]),
            payload: JSON.parse(String(params[3])),
            status: "pending",
            attempts: 0,
          });
          return { rows: [{ id }] };
        }

        if (sql.includes("SELECT id FROM outbox_events WHERE idempotency_key")) {
          const found = records.find((r) => r.idempotency_key === String(params[0]));
          return { rows: found ? [{ id: found.id }] : [] };
        }

        if (sql.includes("SELECT id, user_id, idempotency_key")) {
          return { rows: records.filter((r) => r.status === "pending") };
        }

        if (sql.includes("SET status = 'processed'")) {
          const rec = records.find((r) => r.id === String(params[0]));
          if (rec) rec.status = "processed";
          return { rows: [] };
        }

        if (sql.includes("SET status = 'dead_letter'")) {
          const rec = records.find((r) => r.id === String(params[0]));
          if (rec) {
            rec.status = "dead_letter";
            rec.attempts = Number(params[1]);
          }
          return { rows: [] };
        }

        if (sql.includes("SET attempts = $2")) {
          const rec = records.find((r) => r.id === String(params[0]));
          if (rec) rec.attempts = Number(params[1]);
          return { rows: [] };
        }

        return { rows: [] };
      }),
    };

    const dispatcher = vi.fn(async (ev: OutboxRecord) => {
      if (ev.event_type === "always_fails") {
        throw new Error("DOWNSTREAM_503");
      }
    });

    const processor = new OutboxProcessor(mockPool as never, dispatcher, 2, 500);

    // 1. Idempotência por idempotency_key
    const firstEmit = await processor.emit({
      userId: "u-1",
      idempotencyKey: "task-1:report",
      eventType: "report_created",
      payload: { taskId: "task-1" },
    });
    const duplicateEmit = await processor.emit({
      userId: "u-1",
      idempotencyKey: "task-1:report",
      eventType: "report_created",
      payload: { taskId: "task-1" },
    });

    expect(firstEmit.deduplicated).toBe(false);
    expect(duplicateEmit.deduplicated).toBe(true);
    expect(duplicateEmit.id).toBe(firstEmit.id);

    // 2. Evento que falha continuamente vai para backoff e depois dead_letter
    await processor.emit({
      userId: "u-1",
      idempotencyKey: "task-2:broken",
      eventType: "always_fails",
      payload: {},
    });

    const run1 = await processor.drain();
    expect(run1.processed).toBe(1);
    expect(run1.retried).toBe(1);
    expect(run1.deadLettered).toBe(0);

    const run2 = await processor.drain();
    expect(run2.deadLettered).toBe(1);
    expect(records.find((r) => r.idempotency_key === "task-2:broken")?.status).toBe("dead_letter");
  });
});
