"use client";

import { useState } from "react";
import { apiRequest } from "@/lib/api-client";

export interface SkillSummaryItem {
  id: string;
  name: string;
  version: string;
  repoPath: string;
  manifestHash: string;
  manifest: {
    description?: string;
    permissions?: {
      integrations?: string[];
      operations?: string[];
      networkDomains?: string[];
    };
  };
}

export function SkillApproveDialog({
  skill,
  onClose,
  onApproved,
}: {
  skill: SkillSummaryItem | null;
  onClose: () => void;
  onApproved: () => void;
}) {
  const [checked, setChecked] = useState(false);
  const [loading, setLoading] = useState(false);

  if (!skill) return null;

  async function handleApprove() {
    if (!skill || !checked || loading) return;
    setLoading(true);
    try {
      await apiRequest(`/api/v1/skills/${skill.id}/approve`, { method: "POST" });
      setChecked(false);
      onApproved();
      onClose();
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="skill-approve-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
    >
      <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <h2 id="skill-approve-title" className="text-lg font-bold">
          Aprovar Skill: {skill.name}@{skill.version}
        </h2>
        <p className="mt-1 text-xs text-slate-500">Hash SHA-256: {skill.manifestHash}</p>
        <p className="mt-3 text-sm">{skill.manifest.description}</p>

        <div className="mt-3 rounded-md bg-slate-100 p-3 text-xs dark:bg-slate-800">
          <div>
            <strong>Integrações:</strong>{" "}
            {(skill.manifest.permissions?.integrations ?? []).join(", ") || "nenhuma"}
          </div>
          <div>
            <strong>Operações:</strong>{" "}
            {(skill.manifest.permissions?.operations ?? []).join(", ") || "nenhuma"}
          </div>
          <div>
            <strong>Domínios de rede:</strong>{" "}
            {(skill.manifest.permissions?.networkDomains ?? []).join(", ") || "nenhum"}
          </div>
        </div>

        <label className="mt-4 flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={checked}
            onChange={(e) => setChecked(e.target.checked)}
          />
          Revisei o manifesto, permissões e hash SHA-256 desta skill.
        </label>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm dark:border-slate-700"
          >
            Fechar
          </button>
          <button
            type="button"
            disabled={!checked || loading}
            onClick={() => void handleApprove()}
            className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
          >
            {loading ? "Aprovando..." : "Aprovar Execução"}
          </button>
        </div>
      </div>
    </div>
  );
}
