import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  isPathInside,
  normalizePath,
  validatePath,
  type PathScopeRule,
} from "../src/safety/path-validator.js";

describe("path-validator (Fase 2 — Segurança de Escopo e Filesystem)", () => {
  let tmpBase: string;
  let allowedDir: string;
  let outsideDir: string;
  let baseScopes: PathScopeRule[];

  beforeEach(() => {
    tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), "automator-pv-"));
    allowedDir = path.join(tmpBase, "allowed-workspace");
    outsideDir = path.join(tmpBase, "outside-secret");
    fs.mkdirSync(path.join(allowedDir, "sub", "deep"), { recursive: true });
    fs.mkdirSync(outsideDir, { recursive: true });
    fs.writeFileSync(path.join(outsideDir, "credentials.json"), '{"secret":true}');
    fs.writeFileSync(path.join(allowedDir, "sub", "deep", "notes.md"), "# ok");

    baseScopes = [
      {
        userId: "user-1",
        agentId: "agent-1",
        integration: "local_pc",
        rootPathOrId: allowedDir,
        canRead: true,
        canWrite: true,
        canDelete: false,
        isProtected: false,
      },
    ];
  });

  afterEach(() => {
    fs.rmSync(tmpBase, { recursive: true, force: true });
  });

  it("normaliza caminhos e valida herança hierárquica", () => {
    expect(normalizePath("C:\\Users\\dev\\repo\\")).toBe("C:/Users/dev/repo");
    expect(isPathInside("/workspace/app", "/workspace/app/src/index.ts")).toBe(true);
    expect(isPathInside("/workspace/app", "/workspace/app-evil/src/index.ts")).toBe(false);
  });

  it("permite herança para baixo dentro da pasta autorizada e retorna resolvedAt", () => {
    const targetFile = path.join(allowedDir, "sub", "deep", "notes.md");
    const res = validatePath({
      userId: "user-1",
      agentId: "agent-1",
      integration: "local_pc",
      requestedPath: targetFile,
      scopes: baseScopes,
    });

    expect(res.allowed).toBe(true);
    expect(res.resolvedPath).toBe(normalizePath(fs.realpathSync(targetFile)));
    expect(Number.isNaN(Date.parse(res.resolvedAt))).toBe(false);
  });

  it("bloqueia '..', symlinks externos, junctions, caminhos relativos e absolutos fora do escopo", () => {
    const symlinkPath = path.join(allowedDir, "leak-link.json");
    fs.symlinkSync(path.join(outsideDir, "credentials.json"), symlinkPath);

    const junctionPath = path.join(allowedDir, "dir-junction");
    fs.symlinkSync(outsideDir, junctionPath, "junction");

    expect(
      validatePath({
        userId: "user-1",
        agentId: "agent-1",
        integration: "local_pc",
        requestedPath: `${allowedDir}/sub/../../outside-secret/credentials.json`,
        scopes: baseScopes,
      }).reason
    ).toBe("ERR_PATH_TRAVERSAL_BLOCKED");

    expect(
      validatePath({
        userId: "user-1",
        agentId: "agent-1",
        integration: "local_pc",
        requestedPath: symlinkPath,
        scopes: baseScopes,
      }).reason
    ).toBe("ERR_SYMLINK_OR_JUNCTION_ESCAPE");

    expect(
      validatePath({
        userId: "user-1",
        agentId: "agent-1",
        integration: "local_pc",
        requestedPath: path.join(junctionPath, "credentials.json"),
        scopes: baseScopes,
      }).reason
    ).toBe("ERR_SYMLINK_OR_JUNCTION_ESCAPE");

    expect(
      validatePath({
        userId: "user-1",
        agentId: "agent-1",
        integration: "local_pc",
        requestedPath: "sub/deep/notes.md",
        scopes: baseScopes,
      }).reason
    ).toBe("ERR_RELATIVE_PATH_NOT_ALLOWED");

    expect(
      validatePath({
        userId: "user-1",
        agentId: "agent-1",
        integration: "local_pc",
        requestedPath: path.join(outsideDir, "credentials.json"),
        scopes: baseScopes,
      }).reason
    ).toBe("ERR_OUTSIDE_ALLOWED_SCOPE");
  });
});
