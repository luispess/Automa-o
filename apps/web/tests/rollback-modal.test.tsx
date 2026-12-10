import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RollbackModal } from "../src/components/tasks/rollback-modal";

describe("Fase 6 Unit — RollbackModal", () => {
  it("renderiza input com hash esperado para restauração", () => {
    render(
      <RollbackModal
        auditId="aud-1"
        expectedAfterHash="abc123def456"
        onClose={() => undefined}
        onSuccess={() => undefined}
      />
    );
    const input = screen.getByDisplayValue("abc123def456");
    expect(input).toBeTruthy();
  });
});
