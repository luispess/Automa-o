"use client";

import { useState } from "react";
import { apiRequest } from "@/lib/api-client";
import { CreateTaskSchema } from "@/lib/contracts";

export function TaskForm({
  agents,
  onCreated,
}: {
  agents: Array<{ id: string; name: string }>;
  onCreated: () => void;
}) {
  const [agentId, setAgentId] = useState(agents[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [prompt, setPrompt] = useState("");
  const [tier, setTier] = useState<"light" | "heavy">("light");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const parsed = CreateTaskSchema.safeParse({
      agentId: agentId || agents[0]?.id,
      title,
      prompt,
      tier,
    });

    if (!parsed.success) {
      setError("Preencha agente, título (mín. 3 caracteres) e prompt.");
      return;
    }

    setSubmitting(true);
    try {
      await apiRequest("/api/v1/tasks", {
        method: "POST",
        body: JSON.stringify(parsed.data),
      });
      setTitle("");
      setPrompt("");
      onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao criar task");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3 rounded-lg border p-4 dark:border-slate-800">
      <h2 className="text-base font-semibold">Nova Task</h2>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="text-xs font-medium">
          Agente
          <select
            value={agentId}
            onChange={(e) => setAgentId(e.target.value)}
            className="mt-1 w-full rounded-md border px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          >
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>

        <label className="text-xs font-medium">
          Tier do Worker
          <select
            value={tier}
            onChange={(e) => setTier(e.target.value as "light" | "heavy")}
            className="mt-1 w-full rounded-md border px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="light">Light (512 MB)</option>
            <option value="heavy">Heavy (1024 MB)</option>
          </select>
        </label>
      </div>

      <label className="block text-xs font-medium">
        Título
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Ex.: Revisar tipagem do módulo de cobrança"
          className="mt-1 w-full rounded-md border px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
        />
      </label>

      <label className="block text-xs font-medium">
        Prompt / Instruções
        <textarea
          rows={4}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Descreva o objetivo dentro dos escopos autorizados..."
          className="mt-1 w-full rounded-md border px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
        />
      </label>

      {error && <p className="text-xs text-rose-600">{error}</p>}

      <button
        type="submit"
        disabled={submitting}
        className="rounded-md bg-slate-900 px-4 py-2 text-sm font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
      >
        {submitting ? "Enfileirando..." : "Executar Task"}
      </button>
    </form>
  );
}
