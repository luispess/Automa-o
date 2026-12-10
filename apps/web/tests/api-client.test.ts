import { describe, expect, it, vi } from "vitest";
import { ApiClientError, apiRequest } from "../src/lib/api-client";

describe("Fase 6 Unit — apiRequest (CSRF, 409 e retry 5xx)", () => {
  it("envia X-CSRF-Token em POST e propaga ApiClientError 409 sem retry", async () => {
    document.cookie = "automator_csrf=tok123.sig456";
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ error: "CONFLICT" }), { status: 409 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      apiRequest("/api/v1/rollback/1", { method: "POST", body: JSON.stringify({ currentFileHash: "a" }) })
    ).rejects.toBeInstanceOf(ApiClientError);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const headers = (fetchMock.mock.calls[0]?.[1] as RequestInit).headers as Headers;
    expect(headers.get("X-CSRF-Token")).toBe("tok123.sig456");
    vi.unstubAllGlobals();
  });
});
