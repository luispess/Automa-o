import { spawn } from "node:child_process";
import fs from "node:fs";
import { resolveAndGuardLocalPath } from "./local-guard.js";

const MAX_OUTPUT_BYTES = 8 * 1024; // 8 KB

export interface RepoCheckSpec {
  id: string;
  bin: string;
  args: string[];
}

const ALLOWED_REPO_CHECKS: Record<string, RepoCheckSpec> = {
  git_status: { id: "git_status", bin: "git", args: ["status", "--short"] },
  git_diff_stat: { id: "git_diff_stat", bin: "git", args: ["diff", "--stat"] },
  pnpm_typecheck: { id: "pnpm_typecheck", bin: "pnpm", args: ["typecheck"] },
  pnpm_test: { id: "pnpm_test", bin: "pnpm", args: ["test"] },
};

export interface RepoCheckExecutionResult {
  exitCode: number;
  output: string;
  outputTruncated: boolean;
}

export async function runAllowlistedRepoCheck(params: {
  repoSubdir: string;
  allowedRoot: string;
  checkId: string;
  timeoutMs?: number;
  abortSignal?: AbortSignal;
}): Promise<RepoCheckExecutionResult> {
  const spec = ALLOWED_REPO_CHECKS[params.checkId];
  if (!spec) {
    throw new Error(`ERR_REPO_CHECK_NOT_ALLOWLISTED:${params.checkId}`);
  }

  const canonicalRepoDir = resolveAndGuardLocalPath(params.repoSubdir, params.allowedRoot);
  if (!fs.existsSync(canonicalRepoDir) || !fs.statSync(canonicalRepoDir).isDirectory()) {
    throw new Error(`ERR_REPO_DIR_NOT_FOUND:${canonicalRepoDir}`);
  }

  const timeoutMs = Math.min(Math.max(1000, params.timeoutMs ?? 30_000), 120_000);

  return new Promise<RepoCheckExecutionResult>((resolve, reject) => {
    if (params.abortSignal?.aborted) {
      reject(new Error("ERR_REPO_CHECK_ABORTED"));
      return;
    }

    const child = spawn(spec.bin, spec.args, {
      cwd: canonicalRepoDir,
      shell: false,
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        PATH: process.env.PATH ?? "/usr/local/bin:/usr/bin:/bin",
        HOME: process.env.HOME ?? "/tmp",
        LANG: "C.UTF-8",
      },
    });

    let captured = Buffer.alloc(0);
    let outputTruncated = false;

    const appendChunk = (chunk: Buffer) => {
      if (captured.length >= MAX_OUTPUT_BYTES) {
        outputTruncated = true;
        return;
      }
      const remaining = MAX_OUTPUT_BYTES - captured.length;
      if (chunk.length > remaining) {
        captured = Buffer.concat([captured, chunk.subarray(0, remaining)]);
        outputTruncated = true;
      } else {
        captured = Buffer.concat([captured, chunk]);
      }
    };

    child.stdout?.on("data", appendChunk);
    child.stderr?.on("data", appendChunk);

    const cleanup = () => {
      clearTimeout(timer);
      params.abortSignal?.removeEventListener("abort", onAbort);
    };

    const onAbort = () => {
      cleanup();
      child.kill("SIGKILL");
      reject(new Error("ERR_REPO_CHECK_ABORTED"));
    };

    const timer = setTimeout(() => {
      cleanup();
      child.kill("SIGKILL");
      reject(new Error(`ERR_REPO_CHECK_TIMEOUT:${spec.id}`));
    }, timeoutMs);

    params.abortSignal?.addEventListener("abort", onAbort, { once: true });

    child.on("error", (err) => {
      cleanup();
      reject(err);
    });

    child.on("close", (code) => {
      cleanup();
      resolve({
        exitCode: code ?? 1,
        output: captured.toString("utf8"),
        outputTruncated,
      });
    });
  });
}
