"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api-client";
import { queryKeys } from "@/lib/query-keys";

interface QuarantineRow {
  id: string;
  integration: string;
  originalPath: string;
  byteSize: number;
  restoredAt: string | null;
  expiresAt: string;
}

export default function QuarantinePage() {
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: queryKeys.quarantine,
    queryFn: () => apiRequest<{ items: QuarantineRow[] }>("/api/v1/quarantine"),
  });

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Quarentena R2 (Retenção 30 dias)</h1>

      <div className="space-y-2">
        {(data?.items ?? []).map((item) => (
          <div key={item.id} className="flex items-center justify-between rounded-lg border p-4 text-sm dark:border-slate-800">
            <div>
              <div className="font-mono font-semibold">{item.originalPath}</div>
              <div className="text-xs text-slate-500">
                {item.integration} · {item.byteSize} bytes · Expira em{" "}
                {new Date(item.expiresAt).toLocaleDateString("pt-BR")}
              </div>
            </div>

            {item.restoredAt ? (
              <span className="text-xs text-emerald-600">Restaurado</span>
            ) : (
              <button
                type="button"
                onClick={() =>
                  void apiRequest(`/api/v1/quarantine/${item.id}/restore`, {
                    method: "POST",
                  }).then(() => queryClient.invalidateQueries({ queryKey: queryKeys.quarantine }))
                }
                className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
              >
                Restaurar
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
