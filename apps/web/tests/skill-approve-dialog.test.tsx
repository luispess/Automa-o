import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SkillApproveDialog } from "../src/components/skills/skill-approve-dialog";

describe("Fase 6 Unit — SkillApproveDialog", () => {
  it("exige marcação explícita do checkbox de revisão antes de habilitar aprovação", () => {
    render(
      <SkillApproveDialog
        skill={{
          id: "sk-1",
          name: "repo-lint",
          version: "1.0.0",
          repoPath: "skills/repo-lint/manifest.json",
          manifestHash: "deadbeef",
          manifest: { description: "Roda lint" },
        }}
        onClose={() => undefined}
        onApproved={() => undefined}
      />
    );

    const approveBtn = screen.getByRole("button", { name: /Aprovar Execução/i }) as HTMLButtonElement;
    expect(approveBtn.disabled).toBe(true);

    const checkbox = screen.getByRole("checkbox");
    fireEvent.click(checkbox);
    expect(approveBtn.disabled).toBe(false);
  });
});
