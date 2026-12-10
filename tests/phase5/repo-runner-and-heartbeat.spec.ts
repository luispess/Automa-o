import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runAllowlistedRepoCheck } from "../../packages/local-agent/src/local-repo-runner.js";
import { LocalAgentHeartbeatMonitor } from "../../packages/local-agent/src/heartbeat/monitor.js";

describe("Fase 5 — LocalRepoRunner (allowlist + truncamento 8KB) e HeartbeatMonitor", () => {
  let rootDir: string;

  beforeEach(() => {
    rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "f5-repo-"));
  });

  afterEach(() => {
    fs.rmSync(rootDir, { recursive: true, force: true });
  });

  it("rejeita comandos fora da allowlist e executa git_status dentro do diretório permitido", async () => {
    await expect(
      runAllowlistedRepoCheck({
        repoSubdir: ".",
        allowedRoot: rootDir,
        checkId: "rm_rf_root",
      })
    ).rejects.toThrow(/ERR_REPO_CHECK_NOT_ALLOWLISTED/);

    const res = await runAllowlistedRepoCheck({
      repoSubdir: ".",
      allowedRoot: rootDir,
      checkId: "git_status",
    });
    expect(typeof res.exitCode).toBe("number");
    expect(Buffer.byteLength(res.output, "utf8")).toBeLessThanOrEqual(8192);
  });

  it("dispara callback de conexão obsoleta quando o servidor não confirma heartbeat em >90s", () => {
    vi.useFakeTimers();
    const sent: unknown[] = [];
    const onStale = vi.fn();

    const monitor = new LocalAgentHeartbeatMonitor(
      "dev-1",
      (snap) => sent.push(snap),
      onStale
    );
    monitor.start();

    // Avança 30s -> envia 1º heartbeat
    vi.advanceTimersByTime(30_000);
    expect(sent.length).toBe(1);
    expect(onStale).not.toHaveBeenCalled();

    // Avança mais 65s sem recordServerAck() (>90s total) -> detecta timeout
    vi.advanceTimersByTime(65_000);
    expect(onStale).toHaveBeenCalledTimes(1);

    monitor.stop();
    vi.useRealTimers();
  });
});
