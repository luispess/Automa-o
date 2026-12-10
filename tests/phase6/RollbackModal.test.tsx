// @vitest-environment jsdom
import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { RollbackModal } from "../../apps/web/src/components/RollbackModal.js";

describe("Fase 6 — RollbackModal Component (Fluxo Normal e Conflito 409)", () => {
  it("exibe aviso de conflito 409 e permite forçar sobrescrita quando confirmado", async () => {
    const onExecuteRollback = vi
      .fn()
      .mockResolvedValueOnce({
        restored: false,
        conflict: true,
        message: "Conflito 409: arquivo alterado após execução",
      })
      .mockResolvedValueOnce({
        restored: true,
      });

    render(
      <RollbackModal
        isOpen={true}
        auditId="aud-77"
        targetPath="/workspace/src/config.ts"
        onClose={vi.fn()}
        onExecuteRollback={onExecuteRollback}
      />
    );

    // Primeira tentativa detecta conflito 409
    fireEvent.click(screen.getByRole("button", { name: /Executar Rollback/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("Conflito 409");
    });
    expect(onExecuteRollback).toHaveBeenNthCalledWith(1, "aud-77", { forceOverwrite: false });

    // Segunda tentativa força overwrite
    fireEvent.click(screen.getByRole("button", { name: /Forçar Sobrescrita/i }));

    await waitFor(() => {
      expect(screen.getByRole("status").textContent).toContain("Rollback concluído");
    });
    expect(onExecuteRollback).toHaveBeenNthCalledWith(2, "aud-77", { forceOverwrite: true });
  });
});
