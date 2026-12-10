import type { Pool } from "pg";

export class GitHubPolicyError extends Error {
  public readonly code: "ERR_MAIN_BRANCH_PUSH_FORBIDDEN" | "ERR_FORCE_PUSH_FORBIDDEN";

  constructor(
    code: "ERR_MAIN_BRANCH_PUSH_FORBIDDEN" | "ERR_FORCE_PUSH_FORBIDDEN",
    message: string
  ) {
    super(message);
    this.name = "GitHubPolicyError";
    this.code = code;
  }
}

export interface OctokitLike {
  git: {
    updateRef(params: {
      owner: string;
      repo: string;
      ref: string;
      sha: string;
      force?: boolean;
    }): Promise<unknown>;
  };
  pulls: {
    create(params: {
      owner: string;
      repo: string;
      title: string;
      head: string;
      base: string;
      body?: string;
    }): Promise<{ data: { html_url: string; number: number } }>;
  };
}

const PROTECTED_BRANCHES = new Set(["main", "master", "heads/main", "heads/master"]);

export class SafeGitHubClient {
  constructor(
    private readonly octokit: OctokitLike,
    private readonly pool: Pool,
    private readonly maxRetries = 3
  ) {}

  async pushBranchRef(params: {
    owner: string;
    repo: string;
    branch: string;
    sha: string;
    force?: boolean;
  }): Promise<{ ref: string }> {
    const cleanBranch = params.branch.replace(/^refs\//, "").replace(/^heads\//, "");
    if (PROTECTED_BRANCHES.has(cleanBranch) || PROTECTED_BRANCHES.has(params.branch)) {
      throw new GitHubPolicyError(
        "ERR_MAIN_BRANCH_PUSH_FORBIDDEN",
        `Direct push to protected branch '${cleanBranch}' is strictly forbidden`
      );
    }

    if (params.force === true) {
      throw new GitHubPolicyError(
        "ERR_FORCE_PUSH_FORBIDDEN",
        "Force push is strictly forbidden"
      );
    }

    const ref = `heads/${cleanBranch}`;
    await this.octokit.git.updateRef({
      owner: params.owner,
      repo: params.repo,
      ref,
      sha: params.sha,
      force: false,
    });

    return { ref };
  }

  async openPullRequestWithRetry(params: {
    userId: string;
    taskId: string;
    agentId: string;
    owner: string;
    repo: string;
    headBranch: string;
    baseBranch?: string;
    title: string;
    body?: string;
  }): Promise<{
    created: boolean;
    prUrl: string | null;
    branchPreserved: boolean;
    attempts: number;
  }> {
    const cleanHead = params.headBranch.replace(/^refs\//, "").replace(/^heads\//, "");
    if (PROTECTED_BRANCHES.has(cleanHead)) {
      throw new GitHubPolicyError(
        "ERR_MAIN_BRANCH_PUSH_FORBIDDEN",
        "Cannot use protected branch as PR head"
      );
    }

    let attempts = 0;
    let lastError = "UNKNOWN_GITHUB_ERROR";

    while (attempts < this.maxRetries) {
      attempts++;
      try {
        const res = await this.octokit.pulls.create({
          owner: params.owner,
          repo: params.repo,
          title: params.title,
          head: cleanHead,
          base: params.baseBranch ?? "main",
          body: params.body,
        });

        return {
          created: true,
          prUrl: res.data.html_url,
          branchPreserved: true,
          attempts,
        };
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
      }
    }

    // Após 3 tentativas sem sucesso, preserva a branch remota e registra auditoria explícita
    await this.pool.query(
      `INSERT INTO audit_log (user_id, task_id, agent_id, action, outcome, integration, target, metadata)
       VALUES ($1, $2, $3, 'github_orphan_branch_noted', 'failed', 'github', $4, $5::jsonb)`,
      [
        params.userId,
        params.taskId,
        params.agentId,
        `${params.owner}/${params.repo}:${cleanHead}`,
        JSON.stringify({
          attempts,
          branchPreserved: true,
          lastError,
        }),
      ]
    );

    return {
      created: false,
      prUrl: null,
      branchPreserved: true,
      attempts,
    };
  }
}
