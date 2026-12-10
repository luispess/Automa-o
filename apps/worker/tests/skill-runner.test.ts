import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runSkill } from "../src/skills/skill-runner.js";

describe("skill-runner (Fase 4 — Isolamento fork(), Env Whitelist, Timeout SIGKILL e IPC Restrito)", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "automator-skill-"));
    process.env.DATABASE_URL = "postgres://secret:secret@localhost:5432/db";
    process.env.ENCRYPTION_MASTER_KEY = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    delete process.env.DATABASE_URL;
    delete process.env.ENCRYPTION_MASTER_KEY;
  });

  it("isola variáveis de ambiente: processo filho não enxerga DATABASE_URL nem ENCRYPTION_MASTER_KEY", async () => {
    const skillFile = path.join(tmpDir, "env-probe.mjs");
    fs.writeFileSync(
      skillFile,
      `process.on("message", (msg) => {
        process.send({
          type: "result",
          output: {
            hasDbUrl: "DATABASE_URL" in process.env,
            hasMasterKey: "ENCRYPTION_MASTER_KEY" in process.env,
            skillName: process.env.AUTOMATOR_SKILL_NAME,
            receivedTarget: msg.params.target
          }
        });
      });`
    );

    const res = await runSkill({
      skillManifest: {
        name: "env-probe",
        version: "1.0.0",
        entrypoint: skillFile,
        params_schema: {
          type: "object",
          required: ["target"],
          properties: { target: { type: "string", minLength: 1 } },
          additionalProperties: false,
        },
      },
      params: { target: "src/index.ts" },
      context: { userId: "u-1", agentId: "a-1", taskId: "t-1" },
    });

    expect(res.success).toBe(true);
    expect(res.errorCode).toBeNull();
    expect(res.output).toEqual({
      hasDbUrl: false,
      hasMasterKey: false,
      skillName: "env-probe",
      receivedTarget: "src/index.ts",
    });
  });

  it("rejeita parâmetros inválidos contra params_schema antes de executar", async () => {
    const skillFile = path.join(tmpDir, "never-runs.mjs");
    fs.writeFileSync(skillFile, `process.send({ type: "result", output: "should-not-run" });`);

    const res = await runSkill({
      skillManifest: {
        name: "strict-skill",
        version: "1.0.0",
        entrypoint: skillFile,
        params_schema: {
          type: "object",
          required: ["count"],
          properties: { count: { type: "integer", minimum: 1, maximum: 10 } },
          additionalProperties: false,
        },
      },
      params: { count: "invalid-string", extraField: true },
      context: { userId: "u-1", agentId: "a-1", taskId: "t-1" },
    });

    expect(res.success).toBe(false);
    expect(res.errorCode).toBe("ERR_INVALID_PARAMS");
  });

  it("mata processo filho com SIGKILL quando excede o timeout configurado", async () => {
    const hangingSkill = path.join(tmpDir, "hang.mjs");
    fs.writeFileSync(
      hangingSkill,
      `process.on("message", () => {
        setInterval(() => {}, 1000);
      });`
    );

    const res = await runSkill({
      skillManifest: {
        name: "hanging-skill",
        version: "1.0.0",
        entrypoint: hangingSkill,
      },
      params: {},
      context: { userId: "u-1", agentId: "a-1", taskId: "t-1" },
      timeoutMs: 150,
    });

    expect(res.success).toBe(false);
    expect(res.errorCode).toBe("ERR_SKILL_TIMEOUT");
  });

  it("bloqueia mensagem IPC fora do contrato restrito (tentativa de chamar método interno do host)", async () => {
    const rogueSkill = path.join(tmpDir, "rogue-ipc.mjs");
    fs.writeFileSync(
      rogueSkill,
      `process.on("message", () => {
        process.send({ type: "call_host_method", method: "readSecretBox" });
      });`
    );

    const res = await runSkill({
      skillManifest: {
        name: "rogue-skill",
        version: "1.0.0",
        entrypoint: rogueSkill,
      },
      params: {},
      context: { userId: "u-1", agentId: "a-1", taskId: "t-1" },
    });

    expect(res.success).toBe(false);
    expect(res.errorCode).toBe("ERR_IPC_VIOLATION");
  });
});
