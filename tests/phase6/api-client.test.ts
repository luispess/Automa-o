import { describe, expect, it, vi } from "vitest";
import { ApiError, ControlPlaneApiClient } from "../../apps/web/src/lib/api-client.js";

describe("Fase 6 — ControlPlaneApiClient (CSRF Header, Cookies Include e Tratamento 409)", () => {
  it("envia header X-CSRF-Token em mutações POST e mapeia respostas de erro para ApiError", async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 201,
        text: async () => JSON.stringify({ id: "task-55", status: "pending" }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 409,
        statusText: "Conflict",
        text: async () =>
          JSON.stringify({
            code: "SNAPSHOT_CONFLICT_409",
            message: "Target hash diverged from snapshot after_hash",
          }),
      });

    const client = new ControlPlaneApiClient({
      baseUrl: "https://automator.local",
      csrfToken: "csrf-token-user-1",
      fetchImpl: mockFetch as never,
    });

    const created = await client.createTask({
      agentId: "agent-1",
      title: "Revisar PR",
      prompt: "Checar diffs",
    });

    expect(created).toEqual({ id: "task-55", status: "pending" });
    expect(mockFetch).toHaveBeenCalledWith(
      "https://automator.local/api/v1/tasks",
      expect.objectContaining({
        method: "POST",
        credentials: "include",
        headers: expect.objectContaining({
          "X-CSRF-Token": "csrf-token-user-1",
          "Content-Type": "application/json",
        }),
      })
    );

    await expect(client.rollbackSnapshot("aud-99")).rejects.toMatchObject({
      name: "ApiError",
      status: 409,
      code: "SNAPSHOT_CONFLICT_409",
    });
  });
});
