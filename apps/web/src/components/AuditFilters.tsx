import React from "react";

export interface AuditFilterValues {
  integration: string;
  outcome: string;
  searchQuery: string;
}

export interface AuditFiltersProps {
  values: AuditFilterValues;
  onChange: (next: AuditFilterValues) => void;
  onReset: () => void;
}

export function AuditFilters({ values, onChange, onReset }: AuditFiltersProps) {
  return (
    <form aria-label="Filtros de Auditoria" onSubmit={(e) => e.preventDefault()}>
      <label htmlFor="audit-integration-filter">Integração</label>
      <select
        id="audit-integration-filter"
        value={values.integration}
        onChange={(e) => onChange({ ...values, integration: e.target.value })}
      >
        <option value="all">Todas</option>
        <option value="local_pc">Local PC</option>
        <option value="local_phone">Local Phone</option>
        <option value="drive">Google Drive</option>
        <option value="github">GitHub</option>
        <option value="vercel">Vercel</option>
      </select>

      <label htmlFor="audit-outcome-filter">Resultado</label>
      <select
        id="audit-outcome-filter"
        value={values.outcome}
        onChange={(e) => onChange({ ...values, outcome: e.target.value })}
      >
        <option value="all">Todos</option>
        <option value="executed">Executed</option>
        <option value="blocked">Blocked</option>
        <option value="failed">Failed</option>
        <option value="timeout">Timeout</option>
      </select>

      <label htmlFor="audit-search-input">Buscar alvo</label>
      <input
        id="audit-search-input"
        type="search"
        placeholder="Caminho ou ação..."
        value={values.searchQuery}
        onChange={(e) => onChange({ ...values, searchQuery: e.target.value })}
      />

      <button type="button" onClick={onReset}>
        Limpar Filtros
      </button>
    </form>
  );
}
