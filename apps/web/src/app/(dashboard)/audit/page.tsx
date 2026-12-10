"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api-client";
import { queryKeys } from "@/lib/query-keys";
import { AuditFilters } from "@/components/audit/audit-filters";
import { RollbackModal } from "@/components/tasks/rollback-modal";

interface AuditRow {
  id: string;
  action: string;
  outcome: string;
  integration: string;
  target: string | null;
  afterHash: string | null;
  hasSnapshot: boolean;
  createdAt: string;
}

export default function AuditPage() {
  const queryClient = useQueryClient();
  const [outcome, setOutcome] = useState("");
  const [integration, setIntegration] = useState("");
  const [rollbackTarget, setRollbackTarget] = useState<{ id: string; afterHash: string } | null>(null);

  const { data } = useQuery({
    queryKey: queryKeys.audit({ outcome, integration }),
    queryFn: () => {
      const params = new URLSearchParams();
      if (outcome) params.set("outcome", outcome);
      if (integration) params.set("integration", integration);
      return apiRequest<{ items: AuditRow[] }>(`/api/v1/audit?${params.toString()}`);
    },
  });

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Auditoria Imutável</h1>

      <AuditFilters
        outcome={outcome}
        integration={integration}
        onOutcomeChange={setOutcome}
        onIntegrationChange={setIntegration}
      />

      <div className="overflow-x-auto rounded-lg border dark:border-slate-800">
        <table className="w-full text-left text-xs">
          <thead className="border-b bg-slate-100 dark:border-slate-800 dark:bg-slate-900">
            <tr>
              <th className="p-3">Data</th>
              <th className="p-3">Integração</th>
              <th className="p-3">Ação</th>
              <th className="p-3">Resultado</th>
              <th className="p-3">Alvo</th>
              <th className="p-3">Snapshot</th>
            </tr>
          </thead>
          <tbody>
            {(data?.items ?? []).map((row) => (
              <tr key={row.id} className="border-b dark:border-slate-800">
                <td className="p-3">{new Date(row.createdAt).toLocaleString("pt-BR")}</td>
                <td className="p-3">{row.integration}</td>
                <td className="p-3 font-medium">{row.action}</td>
                <td className="p-3">{row.outcome}</td>
                <td className="p-3 font-mono">{row.target ?? "-"}</td>
                <td className="p-3">
                  {row.hasSnapshot ? (
                    <button
                      type="button"
                      onClick={() =>
                        setRollbackTarget({ id: row.id, afterHash: row.afterHash ?? "" })
                      }
                      className="rounded bg-amber-600 px-2 py-1 text-white"
                    >
                      Rollback
                    </button>
                  ) : (
                    "-"
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <RollbackModal
        auditId={rollbackTarget?.id ?? null}
        expectedAfterHash={rollbackTarget?.afterHash ?? ""}
        onClose={() => setRollbackTarget(null)}
        onSuccess={() => void queryClient.invalidateQueries({ queryKey: ["audit"] })}
      />
    </div>
  );
}
