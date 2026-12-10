import crypto from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  ReportGenerator,
  validateReportV1,
} from "../../apps/worker/src/reports/report-generator.js";

describe("Fase 3 — ReportGenerator (Schema report.v1.json, Outbox Atômico e Proteção contra Completed Prematuro)", () => {
  it("valida estrutura contra report.v1.json e marca task como completed somente após outbox.emit", async () => {
    const taskId = crypto.randomUUID();
    const sqlHistory: string[] = [];

    const mockPool = {
      query: vi.fn(async (sql: string) => {
        sqlHistory.push(sql.trim().split("\n")[0]!);
        return { rows: [], rowCount: 1 };
      }),
    };

    const mockOutbox = {
      emit: vi.fn(async () => ({ id: "outbox-evt-1", deduplicated: false })),
    };

    const generator = new ReportGenerator(mockPool as never, mockOutbox);
    const res = await generator.finalizeTaskWithReport({
      userId: "user-1",
      taskId,
      status: "completed",
      summaryMd: "## Relatório Final\n- 3 arquivos auditados sem falhas.",
      actionsCount: 3,
    });

    expect(validateReportV1(res.report).valid).toBe(true);
    expect(res.outboxEventId).toBe("outbox-evt-1");
    expect(sqlHistory).toHaveLength(2);
    expect(sqlHistory[0]).toContain("INSERT INTO reports");
    expect(sqlHistory[1]).toContain("UPDATE tasks");
  });

  it("NÃO marca a task como completed se a persistência no outbox falhar", async () => {
    const taskId = crypto.randomUUID();
    const executedQueries: string[] = [];

    const mockPool = {
      query: vi.fn(async (sql: string) => {
        executedQueries.push(sql);
        return { rows: [], rowCount: 1 };
      }),
    };

    const failingOutbox = {
      emit: vi.fn(async () => {
        throw new Error("DB_OUTBOX_WRITE_TIMEOUT");
      }),
    };

    const generator = new ReportGenerator(mockPool as never, failingOutbox);

    await expect(
      generator.finalizeTaskWithReport({
        userId: "user-1",
        taskId,
        status: "completed",
        summaryMd: "## Relatório",
        actionsCount: 1,
      })
    ).rejects.toThrow("DB_OUTBOX_WRITE_TIMEOUT");

    const updatedTask = executedQueries.some((q) => q.includes("UPDATE tasks"));
    expect(updatedTask).toBe(false);
  });
});
