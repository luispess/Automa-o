import React, { useState } from "react";

export interface SkillItemView {
  id: string;
  name: string;
  version: string;
  manifestHash: string;
  status: "pending_approval" | "approved" | "rejected" | "deprecated";
}

export interface SkillApproveProps {
  skill: SkillItemView;
  onApprove: (skillId: string) => Promise<void>;
  onReject: (skillId: string) => Promise<void>;
}

export function SkillApprove({ skill, onApprove, onReject }: SkillApproveProps) {
  const [currentStatus, setCurrentStatus] = useState(skill.status);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleApprove() {
    setBusy(true);
    setError(null);
    try {
      await onApprove(skill.id);
      setCurrentStatus("approved");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao aprovar skill");
    } finally {
      setBusy(false);
    }
  }

  async function handleReject() {
    setBusy(true);
    setError(null);
    try {
      await onReject(skill.id);
      setCurrentStatus("rejected");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao rejeitar skill");
    } finally {
      setBusy(false);
    }
  }

  return (
    <article aria-label={`Skill ${skill.name}`}>
      <h4>
        {skill.name}@{skill.version}
      </h4>
      <p>Hash SHA-256: {skill.manifestHash}</p>
      <p>Status: {currentStatus}</p>

      {currentStatus === "pending_approval" && (
        <div>
          <button type="button" disabled={busy} onClick={handleApprove}>
            Aprovar Skill
          </button>
          <button type="button" disabled={busy} onClick={handleReject}>
            Rejeitar Skill
          </button>
        </div>
      )}

      {error && <p role="alert">{error}</p>}
    </article>
  );
}
