// @vitest-environment jsdom
import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { KillSwitch } from "../../apps/web/src/components/KillSwitch.js";

describe("Fase 6 — KillSwitch Component", () => {
  it("exige confirmação explícita antes de disparar o Kill Switch e exibe resultado", async () => {
    const onTrigger = vi.fn(async () => ({
      cancelledTasksCount: 2,
      abortedStreamsCount: 1,
    }));

    render(<KillSwitch onTrigger={onTrigger} />);

    // Passo 1: clique inicial abre diálogo de confirmação sem acionar ainda
    fireEvent.click(screen.getByRole("button", { name: /Acionar Kill Switch Global/i }));
    expect(onTrigger).not.toHaveBeenCalled();

    // Passo 2: preenche motivo e confirma
    const input = screen.getByLabelText(/Motivo da interrupção/i);
    fireEvent.change(input, { target: { value: "LOOP_DETECTED_MANUAL_STOP" } });
    fireEvent.click(screen.getByRole("button", { name: /Confirmar Kill Switch/i }));

    await waitFor(() => {
      expect(onTrigger).toHaveBeenCalledWith("LOOP_DETECTED_MANUAL_STOP");
    });
    expect(screen.getByRole("status").textContent).toContain("2 tasks canceladas");
  });
});
