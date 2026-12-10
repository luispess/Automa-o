"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api-client";
import { queryKeys } from "@/lib/query-keys";
import { SkillApproveDialog, type SkillSummaryItem } from "@/components/skills/skill-approve-dialog";

export default function SkillsPage() {
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: queryKeys.skills,
    queryFn: () =>
      apiRequest<{ items: Array<SkillSummaryItem & { status: string }> }>("/api/v1/skills"),
  });

  const [selectedSkill, setSelectedSkill] = useState<SkillSummaryItem | null>(null);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Skills Registry</h1>

      <div className="space-y-3">
        {(data?.items ?? []).map((sk) => (
          <div key={sk.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4 dark:border-slate-800">
            <div>
              <div className="font-semibold">
                {sk.name}@{sk.version}{" "}
                <span className="ml-2 rounded bg-slate-200 px-2 py-0.5 text-xs dark:bg-slate-800">
                  {sk.status}
                </span>
              </div>
              <div className="text-xs text-slate-500">{sk.repoPath}</div>
            </div>

            {sk.status === "pending_approval" && (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedSkill(sk)}
                  className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  Revisar e Aprovar
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void apiRequest(`/api/v1/skills/${sk.id}/reject`, { method: "POST" }).then(() =>
                      queryClient.invalidateQueries({ queryKey: queryKeys.skills })
                    )
                  }
                  className="rounded-md border border-rose-300 px-3 py-1.5 text-xs text-rose-600"
                >
                  Rejeitar
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      <SkillApproveDialog
        skill={selectedSkill}
        onClose={() => setSelectedSkill(null)}
        onApproved={() => void queryClient.invalidateQueries({ queryKey: queryKeys.skills })}
      />
    </div>
  );
}
