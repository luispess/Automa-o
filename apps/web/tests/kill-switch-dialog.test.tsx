import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { KillSwitchDialog } from "../src/components/kill-switch/kill-switch-dialog";

describe("Fase 6 Unit — KillSwitchDialog", () => {
  it("mantém botão desabilitado até digitar PARAR TUDO", () => {
    render(<KillSwitchDialog open={true} onClose={() => undefined} />);
    const btn = screen.getByRole("button", { name: /Executar Kill Switch/i }) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);

    const input = screen.getByPlaceholderText("PARAR TUDO");
    fireEvent.change(input, { target: { value: "PARAR TUDO" } });
    expect(btn.disabled).toBe(false);
  });
});
