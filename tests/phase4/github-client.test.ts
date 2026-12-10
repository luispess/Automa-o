import { describe, expect, it, vi } from "vitest";
import {
  GitHubPolicyError,
  SafeGitHubClient,
} from "../../apps/worker/src/integrations/github-client.js";

describe("Fase 4 — SafeGitHubClient (Bloqueio main/force-push, 3 retries e branch órfã preservada)", () => {
  it("rejeita push direto na branch main e rejeita force push", async () => {
    const octokit = {
      git: { updateRef: vi.fn() },
      pulls: { create: vi.fn() },
    };
    const pool = { query: vi.fn() };
    const client = new SafeGitHubClient(octokit, pool as never);

    await expect(
      client.pushBranchRef({
        owner: "luispess",
        repo: "Automa-o",
        branch: "main",
        sha: "abc123",
      })
    ).rejects.toMatchObject({ name: "GitHubPolicyError", code: "ERR_MAIN_BRANCH_PUSH_FORBIDDEN" });

    await expect(
      client.pushBranchRef({
        owner: "luispess",
        repo: "Automa-o",
        branch: "automator/task-1",
        sha: "abc123",
        force: true,
      })
    ).rejects.toMatchObject({ name: "GitHubPolicyError", code: "ERR_FORCE_PUSH_FORBIDDEN" });

    expect(octokit.git.updateRef).not.toHaveBeenCalled();
  });

  it("executa 3 retries na criação do PR, preserva a branch e registra github_orphan_branch_noted", async () => {
    const octokit = {
      git: { updateRef: vi.fn(async () => ({})) },
      pulls: {
        create: vi.fn(async () => {
          throw new Error("GITHUB_502_BAD_GATEWAY");
        }),
      },
    };
    const pool = {
      query: vi.fn(async () => ({ rows: [], rowCount: 1 })),
    };

    const client = new SafeGitHubClient(octokit, pool as never, 3);
    const res = await client.openPullRequestWithRetry({
      userId: "user-1",
      taskId: "task-9",
      agentId: "agent-1",
      owner: "luispess",
      repo: "Automa-o",
      headBranch: "automator/task-9",
      title: "feat: automated fix",
    });

    expect(octokit.pulls.create).toHaveBeenCalledTimes(3);
    expect(res.created).toBe(false);
    expect(res.branchPreserved).toBe(true);
    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining("github_orphan_branch_noted"),
      expect.arrayContaining(["user-1", "task-9", "agent-1"])
    );
  });
});
