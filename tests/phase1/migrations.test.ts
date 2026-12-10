import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const EXPECTED_14_TABLES = [
  "users",
  "agents",
  "agent_credentials",
  "oauth_connections",
  "scopes",
  "skills",
  "tasks",
  "task_files",
  "audit_log",
  "snapshots",
  "quarantine",
  "budget_usage",
  "reports",
  "outbox_events",
];

describe("Fase 1 — Migrations SQL Up/Down e Idempotência (14 Tabelas)", () => {
  const upPath = path.resolve(process.cwd(), "packages/shared/db/migrations/0001_initial.up.sql");
  const downPath = path.resolve(process.cwd(), "packages/shared/db/migrations/0001_initial.down.sql");

  it("define todas as 14 tabelas obrigatórias no up.sql de forma idempotente (IF NOT EXISTS)", () => {
    const upSql = fs.readFileSync(upPath, "utf8");

    for (const table of EXPECTED_14_TABLES) {
      const regex = new RegExp(`CREATE TABLE IF NOT EXISTS ${table}\b`, "i");
      expect(upSql).toMatch(regex);
    }
  });

  it("remove todas as 14 tabelas no down.sql de forma idempotente (IF EXISTS CASCADE)", () => {
    const downSql = fs.readFileSync(downPath, "utf8");

    for (const table of EXPECTED_14_TABLES) {
      const regex = new RegExp(`DROP TABLE IF EXISTS ${table} CASCADE;`, "i");
      expect(downSql).toMatch(regex);
    }
  });
});
