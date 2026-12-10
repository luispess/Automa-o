import type { Pool } from "pg";
import type { OutboxProcessor } from "@automator/shared";

export interface ReportV1Payload {
  taskId: string;
  status: "completed" | "completed_with_warnings" | "failed";
  summaryMd: string;
  actionsCount: number;
  generatedAt: string;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function validateReportV1(report: ReportV1Payload): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!UUID_REGEX.test(report.taskId)) errors.push("taskId must be a valid UUID");
  if (!["completed", "completed_with_warnings", "failed"].includes(report.status)) {
    errors.push("status must be completed | completed_with_warnings | failed");
  }
  if (!report.summaryMd || report.summaryMd.trim().length === 0) {
    errors.push("summaryMd must be non-empty");
  }
  if (!Number.isInteger(report.actionsCount) || report.actionsCount < 0) {
    errors.push("actionsCount must be a non-negative integer");
  }
  if (Number.isNaN(Date.parse(report.generatedAt))) {
    errors.push("generatedAt must be an ISO-8601 date-time string");
  }
  return { valid: errors.length === 0, errors };
}

export class ReportGenerator {
  constructor(
    private readonly pool: Pool,
    private readonly outbox: Pick<OutboxProcessor, "emit">
  ) {}

  async finalizeTaskWithReport(params: {
    userId: string;
    taskId: string;
    status: "completed" | "completed_with_warnings" | "failed";
    summaryMd: string;
    actionsCount: number;
  }): Promise<{ report: ReportV1Payload; outboxEventId: string }> {
    const report: ReportV1Payload = {
      taskId: params.taskId,
      status: params.status,
      summaryMd: params.summaryMd,
      actionsCount: params.actionsCount,
      generatedAt: new Date().toISOString(),
    };

    const check = validateReportV1(report);
    if (!check.valid) {
      throw new Error(`ERR_INVALID_REPORT_SCHEMA:${check.errors.join(";")}`);
    }

    // 1. Grava o relatório na tabela reports
    await this.pool.query(
      `INSERT INTO reports (user_id, task_id, summary_md)
       VALUES ($1, $2, $3)`,
      [params.userId, params.taskId, params.summaryMd]
    );

    // 2. Persiste evento transacional no outbox ANTES de marcar a task como completed.
    // Se o outbox falhar, a exceção interrompe o fluxo e a task NÃO fica 'completed'.
    const outboxRes = await this.outbox.emit({
      userId: params.userId,
      idempotencyKey: `report:${params.taskId}`,
      eventType: "task.report.generated",
      payload: report as unknown as Record<string, unknown>,
    });

    // 3. Somente após confirmação do outbox atualiza status da task
    await this.pool.query(
      `UPDATE tasks
       SET status = $1, finished_at = NOW()
       WHERE id = $2 AND user_id = $3`,
      [params.status, params.taskId, params.userId]
    );

    return {
      report,
      outboxEventId: outboxRes.id,
    };
  }
}
