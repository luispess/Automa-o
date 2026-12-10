import { describe, expect, it, vi } from "vitest";
import { SafeVercelClient } from "../../apps/worker/src/integrations/vercel-client.js";

describe("Fase 4 — SafeVercelClient (Sanitização de Retorno e Zero Vazamento de Token)", () => {
  it("sanitiza deployments e erros garantindo que o token Vercel nunca apareça no output", async () => {
    const secretVercelToken = "vercel_pat_SUPER_SECRET_TOKEN_99887766";

    const mockFetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        deployments: [
          {
            uid: "dpl_123",
            name: "automator-web",
            url: "automator-web.vercel.app",
            state: "READY",
            createdAt: 1733860000000,
            apiToken: secretVercelToken,
            debugHeader: `Bearer ${secretVercelToken}`,
          },
        ],
      }),
    }));

    const client = new SafeVercelClient(secretVercelToken, mockFetch as never);
    const deployments = await client.listRecentDeployments("prj_automator");

    const serializedOutput = JSON.stringify(deployments);
    expect(serializedOutput).not.toContain(secretVercelToken);
    expect(deployments).toEqual([
      {
        id: "dpl_123",
        name: "automator-web",
        url: "automator-web.vercel.app",
        state: "READY",
        createdAt: 1733860000000,
      },
    ]);
  });
});
