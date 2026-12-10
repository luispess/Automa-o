"use client";

import { useState } from "react";
import { apiRequest } from "@/lib/api-client";

export function KillSwitchDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [confirmText, setConfirmText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  if (!open) return null;

  const canConfirm = confirmText.trim().toUpperCase() === "PARAR TUDO";

  async function handleTrigger() {
    if (!canConfirm || submitting) return;
    setSubmitting(true);
    setStatusMsg(null);
    try {
      await apiRequest("/api/v1/kill-switch", {
        method: "POST",
        body: JSON.stringify({ reason: "DASHBOARD_GLOBAL_KILL_SWITCH" }),
      });
      setStatusMsg("Kill Switch acionado com sucesso. Todas as tasks estão sendo abortadas.");
      setConfirmText("");
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Falha ao acionar Kill Switch");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="kill-switch-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
    >
      <div className="w-full max-w-md rounded-lg border border-rose-300 bg-white p-6 shadow-xl dark:border-rose-800 dark:bg-slate-900">
        <h2 id="kill-switch-title" className="text-lg font-bold text-rose-600">
          Confirmar Kill Switch Global
        </h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
          Esta ação aborta imediatamente todas as chamadas LLM ativas, cancela tasks pendentes/em execução,
          libera locks e envia sinal de cancelamento aos Local Agents conectados.
        </p>

        <label className="mt-4 block text-xs font-medium text-slate-700 dark:text-slate-300">
          Digite <strong>PARAR TUDO</strong> para confirmar:
          <input
            type="text"
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder="PARAR TUDO"
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          />
        </label>

        {statusMsg && <p className="mt-3 text-xs font-medium text-rose-600">{statusMsg}</p>}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm dark:border-slate-700"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={!canConfirm || submitting}
            onClick={() => void handleTrigger()}
            className="rounded-md bg-rose-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
          >
            {submitting ? "Acionando..." : "Executar Kill Switch"}
          </button>
        </div>
      </div>
    </div>
  );
}
