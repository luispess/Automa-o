export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: Record<string, unknown>;

  constructor(status: number, code: string, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function readCsrfCookie(): string {
  if (typeof document === "undefined") return "";
  const match = document.cookie
    .split("; ")
    .find((row) => row.startsWith("automator_csrf="));
  return match ? decodeURIComponent(match.split("=")[1] ?? "") : "";
}

export async function apiRequest<T>(
  url: string,
  init: RequestInit & { maxRetries?: number } = {}
): Promise<T> {
  const method = (init.method ?? "GET").toUpperCase();
  const isMutating = ["POST", "PUT", "PATCH", "DELETE"].includes(method);
  const maxRetries = isMutating ? 0 : (init.maxRetries ?? 2);

  let attempt = 0;
  while (true) {
    const headers = new Headers(init.headers);
    if (!headers.has("Content-Type") && init.body) {
      headers.set("Content-Type", "application/json");
    }
    if (isMutating) {
      const csrf = readCsrfCookie();
      if (csrf) headers.set("X-CSRF-Token", csrf);
    }

    const res = await fetch(url, {
      ...init,
      headers,
      credentials: "same-origin",
    });

    if (res.status === 401) {
      if (typeof window !== "undefined") {
        window.location.assign("/login");
      }
      throw new ApiClientError(401, "UNAUTHORIZED", "Sessão expirada ou inválida");
    }

    if (res.ok) {
      return (await res.json()) as T;
    }

    const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    const code = String(payload.error ?? `HTTP_${res.status}`);
    const message = String(payload.message ?? `Request failed with status ${res.status}`);

    if (res.status >= 500 && attempt < maxRetries) {
      attempt++;
      await new Promise((r) => setTimeout(r, 200 * Math.pow(2, attempt)));
      continue;
    }

    throw new ApiClientError(res.status, code, message, payload);
  }
}
