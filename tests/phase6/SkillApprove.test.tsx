// @vitest-environment jsdom
import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SkillApprove } from "../../apps/web/src/components/SkillApprove.js";

describe("Fase 6 — SkillApprove Component", () => {
  it("aprova skill pendente e atualiza status visual para approved", async () => {
    const onApprove = vi.fn(async () => {});
    const onReject = vi.fn(async () => {});

    render(
      <SkillApprove
        skill={{
          id: "sk-1",
          name: "schema-validator",
          version: "1.2.0",
          manifestHash: "9f86d081884c7d659a2feaa0c55ad015",
          status: "pending_approval",
        }}
        onApprove={onApprove}
        onReject={onReject}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Aprovar Skill/i }));

    await waitFor(() => {
      expect(onApprove).toHaveBeenCalledWith("sk-1");
    });
    expect(screen.getByText(/Status: approved/i)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Aprovar Skill/i })).toBeNull();
  });
});
