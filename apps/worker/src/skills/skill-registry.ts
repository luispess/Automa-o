import crypto from "node:crypto";
import type { Pool } from "pg";

export interface SkillManifest {
  name: string;
  version: string;
  description: string;
  permissions?: {
    integrations?: string[];
    operations?: string[];
    networkDomains?: string[];
  };
}

export function computeManifestHash(manifestJson: string): string {
  return crypto.createHash("sha256").update(manifestJson, "utf8").digest("hex");
}

export class SkillRegistry {
  constructor(private readonly pool: Pool) {}

  async registerOrCheckSkill(params: {
    userId: string;
    name: string;
    version: string;
    repoPath: string;
    manifest: SkillManifest;
  }): Promise<{ id: string; status: string; manifestHash: string }> {
    const canonicalJson = JSON.stringify(params.manifest);
    const manifestHash = computeManifestHash(canonicalJson);

    const existing = await this.pool.query<{ id: string; status: string }>(
      `SELECT id, status FROM skills
       WHERE user_id = $1 AND name = $2 AND version = $3 AND manifest_hash = $4`,
      [params.userId, params.name, params.version, manifestHash]
    );

    if (existing.rows[0]) {
      return {
        id: existing.rows[0].id,
        status: existing.rows[0].status,
        manifestHash,
      };
    }

    const inserted = await this.pool.query<{ id: string }>(
      `INSERT INTO skills (user_id, name, version, repo_path, manifest_hash, manifest_json, status)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, 'pending_approval')
       RETURNING id`,
      [params.userId, params.name, params.version, params.repoPath, manifestHash, canonicalJson]
    );

    return {
      id: inserted.rows[0]!.id,
      status: "pending_approval",
      manifestHash,
    };
  }
}
