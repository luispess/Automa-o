"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api-client";
import { queryKeys } from "@/lib/query-keys";

interface AgentItem {
  id: string;
  name: string;
  provider: "gemini" | "anthropic" | "deepseek";
  model: string;
  monthlyBudgetUsd: number;
  maxTokensPerTask: number;
  rpmLimit: number;
  isActive: boolean;
}

export default function AgentsPage() {
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: queryKeys.agents,
    queryFn: () => apiRequest<{ items: AgentItem[] }>("/api/v1/agents"),
  });

  const [name, setName] = useState("");
  const [provider, setProvider] = useState<"gemini" | "anthropic" | "deepseek">("gemini");
  const [model, setModel] = useState("gemini-2.5-pro");
  const [budget, setBudget] = useState("15");

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    await apiRequest("/api/v1/agents", {
      method: "POST",
      body: JSON.stringify({
        name,
        provider,
        model,
        monthlyBudgetUsd: Number(budget),
        maxTokensPerTask: 64000,
        rpmLimit: 20,
      }),
    });
    setName("");
    await queryClient.invalidateQueries({ queryKey: queryKeys.agents });
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Agentes</h1>

      <form onSubmit={(e) => void handleCreate(e)} className="grid gap-3 rounded-lg border p-4 md:grid-cols-5 dark:border-slate-800">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Nome do agente"
          className="rounded-md border px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          required
        />
        <select
          value={provider}
          onChange={(e) => setProvider(e.target.value as "gemini" | "anthropic" | "deepseek")}
          className="rounded-md border px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
        >
          <option value="gemini">Gemini</option>
          <option value="anthropic">Anthropic</option>
          <option value="deepseek">DeepSeek</option>
        </select>
        <input
          value={model}
          onChange={(e) => setModel(e.target.value)}
          placeholder="Modelo"
          className="rounded-md border px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          required
        />
        <input
          type="number"
          step="0.5"
          value={budget}
          onChange={(e) => setBudget(e.target.value)}
          placeholder="Budget USD"
          className="rounded-md border px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          required
        />
        <button type="submit" className="rounded-md bg-slate-900 px-4 py-2 text-sm font-semibold text-white dark:bg-slate-100 dark:text-slate-900">
          Criar Agente
        </button>
      </form>

      <div className="space-y-2">
        {(data?.items ?? []).map((agent) => (
          <div key={agent.id} className="flex items-center justify-between rounded-lg border p-4 dark:border-slate-800">
            <div>
              <div className="font-semibold">{agent.name}</div>
              <div className="text-xs text-slate-500">
                {agent.provider} · {agent.model} · Budget: ${agent.monthlyBudgetUsd}
              </div>
            </div>
            <span className="text-xs font-medium">{agent.isActive ? "Ativo" : "Inativo"}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
