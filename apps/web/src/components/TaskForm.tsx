import React, { useState } from "react";

export interface AgentOption {
  id: string;
  name: string;
}

export interface TaskFormProps {
  agents: AgentOption[];
  onSubmitTask: (payload: {
    agentId: string;
    title: string;
    prompt: string;
    declaredScope: string[];
  }) => Promise<{ id: string }>;
}

export function TaskForm({ agents, onSubmitTask }: TaskFormProps) {
  const [agentId, setAgentId] = useState(agents[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [prompt, setPrompt] = useState("");
  const [scopeRaw, setScopeRaw] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setValidationError(null);

    if (!agentId) {
      setValidationError("Selecione um agente responsável.");
      return;
    }
    if (title.trim().length < 3) {
      setValidationError("O título da task deve ter pelo menos 3 caracteres.");
      return;
    }
    if (prompt.trim().length === 0) {
      setValidationError("O prompt operacional é obrigatório.");
      return;
    }

    const declaredScope = scopeRaw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    setSubmitting(true);
    try {
      await onSubmitTask({
        agentId,
        title: title.trim(),
        prompt: prompt.trim(),
        declaredScope,
      });
      setTitle("");
      setPrompt("");
      setScopeRaw("");
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : "Erro ao criar task");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} aria-label="Formulário de Nova Task">
      <div>
        <label htmlFor="task-agent-select">Agente</label>
        <select
          id="task-agent-select"
          value={agentId}
          onChange={(e) => setAgentId(e.target.value)}
        >
          {agents.map((ag) => (
            <option key={ag.id} value={ag.id}>
              {ag.name}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="task-title-input">Título</label>
        <input
          id="task-title-input"
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </div>

      <div>
        <label htmlFor="task-prompt-input">Prompt</label>
        <textarea
          id="task-prompt-input"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
        />
      </div>

      <div>
        <label htmlFor="task-scope-input">Escopo declarado (separado por vírgula)</label>
        <input
          id="task-scope-input"
          type="text"
          value={scopeRaw}
          onChange={(e) => setScopeRaw(e.target.value)}
        />
      </div>

      {validationError && <p role="alert">{validationError}</p>}

      <button type="submit" disabled={submitting}>
        {submitting ? "Enfileirando..." : "Criar Task"}
      </button>
    </form>
  );
}
