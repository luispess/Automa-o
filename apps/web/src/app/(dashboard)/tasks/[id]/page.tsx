"use client";

import { use, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api-client";
import { sanitizeReportMarkdown } from "@/lib/markdown-sanitizer";
import { queryKeys } from "@/lib/query-keys";
import { RollbackModal } from "@/components/tasks/rollback-modal";

export default function TaskDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const queryClient = useQueryClient();
  const [rollbackAudit, setRollbackAudit] = useState<{ id: string; afterHash: string } | null>(null);

  const { data } = useQuery({
    queryKey: queryKeys.taskDetail(id),
    queryFn: () =>
      apiRequest<{
        task: { id: string; title: string; status: string; pr_url: string | null };
        timeline: Array<{
          id: string;
          action: string;
          outcome: string;
          target: string | null;
          after_hash: string | null;
          created_at: string;
        }>;
        report: { summary_md: string } | null;
      }>(`/api/v1/tasks/${id}`),
  });

  if (!data) return <div className="text-sm text-slate-500">Carregando detalhes da task...</div>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">{data.task.title}</h1>
        <p className="text-xs text-slate-500">
          ID: {data.task.id} · Status: {data.task.status}
        </p>
      </div>

      {data.report && (
        <section className="rounded-lg border p-4 dark:border-slate-800">
          <h2 className="text-base font-semibold">Relatório de Execução</h2>
          <pre className="mt-2 whitespace-pre-wrap text-sm">
            {sanitizeReportMarkdown(data.report.summary_md)}
          </pre>
        </section>
      )}

      <section className="space-y-2">
        <h2 className="text-base font-semibold">Timeline de Auditoria</h2>
        {data.timeline.map((ev) => (
          <div key={ev.id} className="flex items-center justify-between rounded-lg border p-3 text-xs dark:border-slate-800">
            <div>
              <strong>{ev.action}</strong> ({ev.outcome}) — {ev.target ?? "system"}
            </div>
            {ev.after_hash && (
              <button
                type="button"
                onClick={() => setRollbackAudit({ id: ev.id, afterHash: ev.after_hash ?? "" })}
                className="rounded border px-2 py-1 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                Rollback
              </button>
            )}
          </div>
        ))}
      </section>

      <RollbackModal
        auditId={rollbackAudit?.id ?? null}
        expectedAfterHash={rollbackAudit?.afterHash ?? ""}
        onClose={() => setRollbackAudit(null)}
        onSuccess={() => void queryClient.invalidateQueries({ queryKey: queryKeys.taskDetail(id) })}
      />
    </div>
  );
}
