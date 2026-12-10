import crypto from "node:crypto";
import type { Pool } from "pg";

export interface SkillManifest {
  name: string;
  version: string;
  description: string;
  entrypoint?: string;
  params_schema?: Record<string, unknown>;
  permissions?: {
    integrations?: string[];
    operations?: string[];
    networkDomains?: string[];
  };
}

export interface DiscoveredRepoSkill {
  name: string;
  version: string;
  repoPath: string;
  manifest: SkillManifest;
}

export function computeManifestHash(manifest: SkillManifest): string {
  const ordered = Object.keys(manifest)
    .sort()
    .reduce<Record<string, unknown>>((acc, key) => {
      acc[key] = (manifest as Record<string, unknown>)[key];
      return acc;
    }, {});
  return crypto.createHash("sha256").update(JSON.stringify(ordered), "utf8").digest("hex");
}

export class SkillRegistry {
  constructor(private readonly pool: Pool) {}

  async syncRepositorySkills(
    userId: string,
    discovered: DiscoveredRepoSkill[]
  ): Promise<{
    createdPending: string[];
    unchanged: string[];
    deprecated: string[];
  }> {
    const existingRes = await this.pool.query<{
      id: string;
      name: string;
      version: string;
      manifest_hash: string;
      status: string;
    }>(
      `SELECT id, name, version, manifest_hash, status
       FROM skills
       WHERE user_id = $1`,
      [userId]
    );

    const existingByName = new Map(existingRes.rows.map((r) => [r.name, r]));
    const discoveredNames = new Set(discovered.map((d) => d.name));

    const createdPending: string[] = [];
    const unchanged: string[] = [];
    const deprecated: string[] = [];

    for (const item of discovered) {
      const hash = computeManifestHash(item.manifest);
      const existing = existingByName.get(item.name);

      if (existing && existing.manifest_hash === hash && existing.status !== "deprecated") {
        unchanged.push(item.name);
        continue;
      }

      if (existing) {
        await this.pool.query(
          `UPDATE skills
           SET version = $2,
               repo_path = $3,
               manifest_hash = $4,
               manifest_json = $5::jsonb,
               status = 'pending_approval',
               approved_at = NULL
           WHERE id = $1 AND user_id = $6`,
          [
            existing.id,
            item.version,
            item.repoPath,
            hash,
            JSON.stringify(item.manifest),
            userId,
          ]
        );
      } else {
        await this.pool.query(
          `INSERT INTO skills (user_id, name, version, repo_path, manifest_hash, manifest_json, status)
           VALUES ($1, $2, $3, $4, $5, $6::jsonb, 'pending_approval')`,
          [
            userId,
            item.name,
            item.version,
            item.repoPath,
            hash,
            JSON.stringify(item.manifest),
          ]
        );
      }

      createdPending.push(item.name);
    }

    for (const row of existingRes.rows) {
      if (!discoveredNames.has(row.name) && row.status !== "deprecated") {
        await this.pool.query(
          `UPDATE skills
           SET status = 'deprecated'
           WHERE id = $1 AND user_id = $2`,
          [row.id, userId]
        );
        deprecated.push(row.name);
      }
    }

    return { createdPending, unchanged, deprecated };
  }
}
