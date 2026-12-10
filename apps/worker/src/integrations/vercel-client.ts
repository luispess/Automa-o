export interface SanitizedDeploymentSummary {
  id: string;
  name: string;
  url: string;
  state: string;
  createdAt: number;
}

const SENSITIVE_KEY_PATTERN = /(token|secret|authorization|password|apikey|api_key|bearer)/i;

export function sanitizeVercelPayload<T>(value: T, secretToken?: string): T {
  const maskString = (str: string): string => {
    let cleaned = str.replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]");
    if (secretToken && secretToken.length > 0) {
      cleaned = cleaned.split(secretToken).join("[REDACTED]");
    }
    return cleaned;
  };

  if (typeof value === "string") {
    return maskString(value) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeVercelPayload(item, secretToken)) as unknown as T;
  }
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        out[k] = "[REDACTED]";
      } else {
        out[k] = sanitizeVercelPayload(v, secretToken);
      }
    }
    return out as T;
  }
  return value;
}

export class SafeVercelClient {
  constructor(
    private readonly apiToken: string,
    private readonly fetchImpl: typeof fetch = fetch
  ) {
    if (!apiToken || apiToken.trim().length === 0) {
      throw new Error("VERCEL_API_TOKEN_REQUIRED");
    }
  }

  async listRecentDeployments(projectId: string): Promise<SanitizedDeploymentSummary[]> {
    const url = `https://api.vercel.com/v6/deployments?projectId=${encodeURIComponent(projectId)}&limit=5`;
    const response = await this.fetchImpl(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${this.apiToken}`,
        "Content-Type": "application/json",
      },
    });

    if (!response.ok) {
      const rawBody = await response.text();
      const safeBody = sanitizeVercelPayload(rawBody, this.apiToken);
      throw new Error(`VERCEL_API_ERROR_${response.status}: ${safeBody}`);
    }

    const rawJson = (await response.json()) as {
      deployments?: Array<{
        uid?: string;
        id?: string;
        name?: string;
        url?: string;
        state?: string;
        readyState?: string;
        created?: number;
        createdAt?: number;
      }>;
    };

    const sanitized = sanitizeVercelPayload(rawJson, this.apiToken);
    const list = sanitized.deployments ?? [];

    return list.map((d) => ({
      id: String(d.uid ?? d.id ?? ""),
      name: String(d.name ?? ""),
      url: String(d.url ?? ""),
      state: String(d.state ?? d.readyState ?? "UNKNOWN"),
      createdAt: Number(d.createdAt ?? d.created ?? 0),
    }));
  }
}
