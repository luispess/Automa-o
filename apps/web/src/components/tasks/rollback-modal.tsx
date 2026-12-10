"use client";

import { useState } from "react";
import { ApiClientError, apiRequest } from "@/lib/api-client";

export function RollbackModal({
  auditId,
  expectedAfterHash,
  onClose,
  onSuccess,
}: {
  auditId: string | null;
  expectedAfterHash: string;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [currentFileHash, setCurrentFileHash] = useState(expectedAfterHash);
  const [conflictDetected, setConflictDetected] = useState(false);
  const [forceOverwrite, setForceOverwrite] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  if (!auditId) return null;

  async function handleRollback() {
    if (!auditId || loading) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      await apiRequest(`/api/v1/rollback/${auditId}`, {
        method: "POST",
        body: JSON.stringify({
          currentFileHash,
          forceOverwriteConflict: forceOverwrite,
        }),
      });
      onSuccess();
      onClose();
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409) {
        setConflictDetected(true);
        setErrorMsg("Conflito 409: o arquivo atual diverge do after_hash registrado no snapshot.");
      } else {
        setErrorMsg(err instanceof Error ? err.message : "Falha ao executar rollback");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="rollback-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
    >
      <div className="w-full max-w-md rounded-lg border bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <h2 id="rollback-modal-title" className="text-lg font-bold">
          Restaurar Snapshot (Rollback)
        </h2>

        <label className="mt-3 block text-xs font-medium">
          Hash SHA-256 atual do arquivo
          <input
            type="text"
            value={currentFileHash}
            onChange={(e) => setCurrentFileHash(e.target.value)}
            className="mt-1 w-full rounded-md border px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
          />
        </label>

        {conflictDetected && (
          <label className="mt-3 flex items-center gap-2 rounded-md bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-200">
            <input
              type="checkbox"
              checked={forceOverwrite}
              onChange={(e) => setForceOverwrite(e.target.checked)}
            />
            Forçar sobrescrita mesmo com divergência de hash (409 Conflict)
          </label>
        )}

        {errorMsg && <p className="mt-3 text-xs text-rose-600">{errorMsg}</p>}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border px-3 py-2 text-sm dark:border-slate-700"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={loading || (conflictDetected && !forceOverwrite)}
            onClick={() => void handleRollback()}
            className="rounded-md bg-amber-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
          >
            {loading ? "Restaurando..." : "Confirmar Rollback"}
          </button>
        </div>
      </div>
    </div>
  );
}
