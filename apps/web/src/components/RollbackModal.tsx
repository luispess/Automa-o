import React, { useState } from "react";

export interface RollbackModalProps {
  isOpen: boolean;
  auditId: string;
  targetPath: string;
  onClose: () => void;
  onExecuteRollback: (
    auditId: string,
    options: { forceOverwrite: boolean }
  ) => Promise<{ restored: boolean; conflict?: boolean; message?: string }>;
}

export function RollbackModal({
  isOpen,
  auditId,
  targetPath,
  onClose,
  onExecuteRollback,
}: RollbackModalProps) {
  const [hasConflict, setHasConflict] = useState(false);
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  async function runRollback(forceOverwrite: boolean) {
    setProcessing(true);
    setSuccessMessage(null);
    try {
      const res = await onExecuteRollback(auditId, { forceOverwrite });
      if (res.conflict) {
        setHasConflict(true);
        setConflictMessage(
          res.message ??
            "Conflito 409: o arquivo foi modificado externamente após a execução do agente."
        );
        return;
      }
      if (res.restored) {
        setHasConflict(false);
        setConflictMessage(null);
        setSuccessMessage("Rollback concluído com sucesso.");
      }
    } finally {
      setProcessing(false);
    }
  }

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="rollback-modal-title">
      <h3 id="rollback-modal-title">Restaurar Snapshot</h3>
      <p>Alvo: {targetPath}</p>

      {!hasConflict ? (
        <button
          type="button"
          disabled={processing}
          onClick={() => runRollback(false)}
        >
          {processing ? "Restaurando..." : "Executar Rollback"}
        </button>
      ) : (
        <div role="alert">
          <p>{conflictMessage}</p>
          <button
            type="button"
            disabled={processing}
            onClick={() => runRollback(true)}
          >
            Forçar Sobrescrita (Overwrite)
          </button>
        </div>
      )}

      {successMessage && <p role="status">{successMessage}</p>}

      <button type="button" onClick={onClose}>
        Fechar
      </button>
    </div>
  );
}
