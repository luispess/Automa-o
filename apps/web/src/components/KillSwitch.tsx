import React, { useState } from "react";

export interface KillSwitchProps {
  onTrigger: (reason: string) => Promise<{
    cancelledTasksCount: number;
    abortedStreamsCount: number;
  }>;
}

export function KillSwitch({ onTrigger }: KillSwitchProps) {
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState("OPERATOR_EMERGENCY_STOP");
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleConfirm() {
    setLoading(true);
    setError(null);
    try {
      const res = await onTrigger(reason.trim() || "OPERATOR_EMERGENCY_STOP");
      setFeedback(
        `Kill Switch acionado: ${res.cancelledTasksCount} tasks canceladas e ${res.abortedStreamsCount} streams abortados.`
      );
      setConfirming(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao acionar Kill Switch");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section aria-label="Controle de Emergência Kill Switch">
      {!confirming ? (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          aria-label="Acionar Kill Switch Global"
        >
          Kill Switch Global
        </button>
      ) : (
        <div role="alertdialog" aria-labelledby="kill-switch-dialog-title">
          <h3 id="kill-switch-dialog-title">Confirmar Interrupção Imediata</h3>
          <label htmlFor="kill-reason-input">Motivo da interrupção</label>
          <input
            id="kill-reason-input"
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <button
            type="button"
            disabled={loading}
            onClick={handleConfirm}
          >
            {loading ? "Abortando..." : "Confirmar Kill Switch"}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => setConfirming(false)}
          >
            Cancelar
          </button>
        </div>
      )}

      {feedback && <p role="status">{feedback}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
