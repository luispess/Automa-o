import { describe, expect, it, vi } from "vitest";
import {
  SkillRegistry,
  computeManifestHash,
  type SkillManifest,
} from "../../apps/worker/src/skills/skill-registry.js";

describe("Fase 4 — SkillRegistry Sync (pending_approval, deduplicação por hash e deprecated)", () => {
  it("marca skill nova como pending_approval, não duplica hash igual e marca removida como deprecated", async () => {
    const unchangedManifest: SkillManifest = {
      name: "lint-checker",
      version: "1.0.0",
      description: "Verifica lint do repositório",
    };
    const unchangedHash = computeManifestHash(unchangedManifest);

    const dbRows = [
      {
        id: "skill-1",
        name: "lint-checker",
        version: "1.0.0",
        manifest_hash: unchangedHash,
        status: "approved",
      },
      {
        id: "skill-2",
        name: "legacy-cleaner",
        version: "0.9.0",
        manifest_hash: "old-hash",
        status: "approved",
      },
    ];

    const queries: Array<{ sql: string; params: unknown[] }> = [];
    const mockPool = {
      query: vi.fn(async (sql: string, params: unknown[] = []) => {
        queries.push({ sql, params });
        if (sql.includes("SELECT id, name, version, manifest_hash, status")) {
          return { rows: dbRows };
        }
        return { rows: [], rowCount: 1 };
      }),
    };

    const registry = new SkillRegistry(mockPool as never);
    const result = await registry.syncRepositorySkills("user-1", [
      {
        name: "lint-checker",
        version: "1.0.0",
        repoPath: "skills/lint-checker/manifest.json",
        manifest: unchangedManifest,
      },
      {
        name: "bundle-analyzer",
        version: "1.0.0",
        repoPath: "skills/bundle-analyzer/manifest.json",
        manifest: {
          name: "bundle-analyzer",
          version: "1.0.0",
          description: "Analisa tamanho de bundle",
        },
      },
    ]);

    expect(result.unchanged).toEqual(["lint-checker"]);
    expect(result.createdPending).toEqual(["bundle-analyzer"]);
    expect(result.deprecated).toEqual(["legacy-cleaner"]);

    const insertCalls = queries.filter((q) => q.sql.includes("INSERT INTO skills"));
    expect(insertCalls).toHaveLength(1);
    expect(insertCalls[0]?.params[1]).toBe("bundle-analyzer");

    const deprecateCalls = queries.filter((q) => q.sql.includes("SET status = 'deprecated'"));
    expect(deprecateCalls).toHaveLength(1);
    expect(deprecateCalls[0]?.params[0]).toBe("skill-2");
  });
});
