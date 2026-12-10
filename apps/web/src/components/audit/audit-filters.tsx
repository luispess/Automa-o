"use client";

export function AuditFilters({
  outcome,
  integration,
  onOutcomeChange,
  onIntegrationChange,
}: {
  outcome: string;
  integration: string;
  onOutcomeChange: (v: string) => void;
  onIntegrationChange: (v: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <select
        aria-label="Filtrar por resultado"
        value={outcome}
        onChange={(e) => onOutcomeChange(e.target.value)}
        className="rounded-md border px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
      >
        <option value="">Todos os resultados</option>
        <option value="executed">Executed</option>
        <option value="blocked">Blocked</option>
        <option value="failed">Failed</option>
        <option value="timeout">Timeout</option>
      </select>

      <select
        aria-label="Filtrar por integração"
        value={integration}
        onChange={(e) => onIntegrationChange(e.target.value)}
        className="rounded-md border px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
      >
        <option value="">Todas as integrações</option>
        <option value="system">System</option>
        <option value="local_pc">Local PC</option>
        <option value="local_phone">Local Phone</option>
        <option value="drive">Google Drive</option>
        <option value="github">GitHub</option>
        <option value="vercel">Vercel</option>
      </select>

      <a
        href="/api/v1/audit?format=csv"
        className="rounded-md border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
      >
        Exportar CSV
      </a>
    </div>
  );
}
