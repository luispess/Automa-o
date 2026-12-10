// @vitest-environment jsdom
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AuditFilters } from "../../apps/web/src/components/AuditFilters.js";

describe("Fase 6 — AuditFilters Component", () => {
  it("emite atualizações de filtro por integração, resultado e busca textual", () => {
    const onChange = vi.fn();
    const onReset = vi.fn();

    render(
      <AuditFilters
        values={{ integration: "all", outcome: "all", searchQuery: "" }}
        onChange={onChange}
        onReset={onReset}
      />
    );

    fireEvent.change(screen.getByLabelText(/Integração/i), {
      target: { value: "github" },
    });
    expect(onChange).toHaveBeenCalledWith({
      integration: "github",
      outcome: "all",
      searchQuery: "",
    });

    fireEvent.change(screen.getByLabelText(/Resultado/i), {
      target: { value: "blocked" },
    });
    expect(onChange).toHaveBeenCalledWith({
      integration: "all",
      outcome: "blocked",
      searchQuery: "",
    });

    fireEvent.click(screen.getByRole("button", { name: /Limpar Filtros/i }));
    expect(onReset).toHaveBeenCalledOnce();
  });
});
