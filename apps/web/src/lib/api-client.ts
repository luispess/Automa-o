export interface ApiClientOptions {
  baseUrl?: string;
  csrfToken?: string;
  fetchImpl?: typeof fetch;
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export class ControlPlaneApiClient {
  private readonly baseUrl: string;
  private readonly csrfToken?: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: ApiClientOptions = {}) {
    this.baseUrl = (options.baseUrl ?? "").replace(/\/+$/, "");
    this.csrfToken = options.csrfToken;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  private async request<T>(
    method: "GET" | "POST" | "PATCH" | "DELETE",
    path: string,
    body?: unknown
  ): Promise<T> {
    const headers: Record<string, string> = {
      Accept: "application/json",
    };

    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
    }

    if (method !== "GET" && this.csrfToken) {
      headers["X-CSRF-Token"] = this.csrfToken;
    }

    const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
      method,
      headers,
      credentials: "include",
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

    const text = await res.text();
    let parsed: Record<string, unknown> = {};
    if (text) {
      try {
        parsed = JSON.parse(text) as Record<string, unknown>;
      } catch {
        parsed = { raw: text };
      }
    }

    if (!res.ok) {
      throw new ApiError(
        res.status,
        String(parsed.code ?? `HTTP_${res.status}`),
        String(parsed.message ?? res.statusText ?? "Request failed"),
        parsed
      );
    }

    return parsed as T;
  }

  listTasks(): Promise<{ tasks: Array<{ id: string; title: string; status: string }> }> {
    return this.request("GET", "/api/v1/tasks");
  }

  createTask(payload: {
    agentId: string;
    title: string;
    prompt: string;
    declaredScope?: string[];
  }): Promise<{ id: string; status: string }> {
    return this.request("POST", "/api/v1/tasks", payload);
  }

  approveSkill(skillId: string): Promise<{ id: string; status: "approved" }> {
    return this.request("POST", `/api/v1/skills/${encodeURIComponent(skillId)}/approve`, {});
  }

  rollbackSnapshot(
    auditId: string,
    options: { forceOverwrite?: boolean } = {}
  ): Promise<{ restored: boolean; auditId: string }> {
    return this.request("POST", `/api/v1/snapshots/${encodeURIComponent(auditId)}/rollback`, {
      forceOverwrite: Boolean(options.forceOverwrite),
    });
  }

  triggerKillSwitch(reason: string): Promise<{
    cancelledTasksCount: number;
    abortedStreamsCount: number;
  }> {
    return this.request("POST", "/api/v1/kill-switch", { reason });
  }
}
