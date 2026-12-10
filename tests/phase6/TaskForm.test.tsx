// @vitest-environment jsdom
import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TaskForm } from "../../apps/web/src/components/TaskForm.js";

describe("Fase 6 — TaskForm Component", () => {
  it("valida campos obrigatórios e submete payload normalizado com declaredScope", async () => {
    const onSubmitTask = vi.fn(async () => ({ id: "task-123" }));

    render(
      <TaskForm
        agents={[{ id: "agent-1", name: "Auditor Repo" }]}
        onSubmitTask={onSubmitTask}
      />
    );

    // Tentativa vazia exibe erro de validação
    fireEvent.click(screen.getByRole("button", { name: /Criar Task/i }));
    expect(screen.getByRole("alert").textContent).toContain("pelo menos 3 caracteres");
    expect(onSubmitTask).not.toHaveBeenCalled();

    // Preenche corretamente e envia
    fireEvent.change(screen.getByLabelText(/Título/i), {
      target: { value: "Auditar dependências" },
    });
    fireEvent.change(screen.getByLabelText(/Prompt/i), {
      target: { value: "Verifique CVEs no package.json" },
    });
    fireEvent.change(screen.getByLabelText(/Escopo declarado/i), {
      target: { value: "/workspace/package.json, /workspace/pnpm-lock.yaml" },
    });

    fireEvent.click(screen.getByRole("button", { name: /Criar Task/i }));

    await waitFor(() => {
      expect(onSubmitTask).toHaveBeenCalledWith({
        agentId: "agent-1",
        title: "Auditar dependências",
        prompt: "Verifique CVEs no package.json",
        declaredScope: ["/workspace/package.json", "/workspace/pnpm-lock.yaml"],
      });
    });
  });
});
