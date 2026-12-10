"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api-client";
import { queryKeys } from "@/lib/query-keys";

interface ScopeItem {
  id: string;
  agentId: string;
  integration: string;
  rootPathOrId: string;
  canRead: boolean;
  canWrite: boolean;
  canDelete: boolean;
  isProtected: boolean;
}

export default function ScopesPage() {
  const queryClient = useQueryClient();
  const { data: agentsData } = useQuery({
    queryKey: queryKeys.agents,
    queryFn: () => apiRequest<{ items: Array<{ id: string; name: string }> }>("/api/v1/agents"),
  });
  const { data } = useQuery({
    queryKey: queryKeys.scopes(),
    queryFn: () => apiRequest<{ items: ScopeItem[] }>("/api/v1/scopes"),
  });

  const [agentId, setAgentId] = useState("");
  const [integration, setIntegration] = useState<"local_pc" | "local_phone" | "drive">("local_pc");
  const [rootPathOrId, setRootPathOrId] = useState("");
  const [canWrite, setCanWrite] = useState(false);
  const [isProtected, setIsProtected] = useState(false);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const chosenAgent = agentId || agentsData?.items[0]?.id;
    if (!chosenAgent) return;
    await apiRequest("/api/v1/scopes", {
      method: "POST",
      body: JSON.stringify({
        agentId: chosenAgent,
        integration,
        rootPathOrId,
        canRead: true,
        canWrite,
        canDelete: false,
        isProtected,
      }),
    });
    setRootPathOrId("");
    await queryClient.invalidateQueries({ queryKey: queryKeys.scopes() });
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Escopos (Allowlist)</h1>

      <form onSubmit={(e) => void handleCreate(e)} className="grid gap-3 rounded-lg border p-4 md:grid-cols-5 dark:border-slate-800">
        <select
          value={agentId}
          onChange={(e) => setAgentId(e.target.value)}
          className="rounded-md border px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
        >
          {(agentsData?.items ?? []).map((a) => (
            <option key={a.id} value={a.id}>{a.name}</option>
          ))}
        </select>
        <select
          value={integration}
          onChange={(e) => setIntegration(e.target.value as "local_pc" | "local_phone" | "drive")}
          className="rounded-md border px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
        >
          <option value="local_pc">Local PC</option>
          <option value="local_phone">Local Phone</option>
          <option value="drive">Google Drive</option>
        </select>
        <input
          value={rootPathOrId}
          onChange={(e) => setRootPathOrId(e.target.value)}
          placeholder="Caminho ou Folder ID"
          className="rounded-md border px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          required
        />
        <div className="flex items-center gap-3 text-xs">
          <label className="flex items-center gap-1">
            <input type="checkbox" checked={canWrite} onChange={(e) => setCanWrite(e.target.checked)} />
            Write
          </label>
          <label className="flex items-center gap-1">
            <input type="checkbox" checked={isProtected} onChange={(e) => setIsProtected(e.target.checked)} />
            Protegido
          </label>
        </div>
        <button type="submit" className="rounded-md bg-slate-900 px-4 py-2 text-sm font-semibold text-white dark:bg-slate-100 dark:text-slate-900">
          Adicionar Escopo
        </button>
      </form>

      <div className="space-y-2">
        {(data?.items ?? []).map((sc) => (
          <div key={sc.id} className="flex items-center justify-between rounded-lg border p-3 text-sm dark:border-slate-800">
            <div>
              <span className="font-mono font-semibold">{sc.rootPathOrId}</span>
              <span className="ml-2 text-xs text-slate-500">({sc.integration})</span>
            </div>
            <button
              type="button"
              onClick={() =>
                void apiRequest(`/api/v1/scopes/${sc.id}`, { method: "DELETE" }).then(() =>
                  queryClient.invalidateQueries({ queryKey: queryKeys.scopes() })
                )
              }
              className="text-xs text-rose-600 hover:underline"
            >
              Revogar
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
