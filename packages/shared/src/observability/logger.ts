import crypto from "node:crypto";

export type LogLevel = "debug" | "info" | "warn" | "error";

export interface StructuredLogContext {
  service: "web" | "worker" | "local-agent";
  correlationId?: string;
  taskId?: string;
  agentId?: string;
  deviceId?: string;
  userId?: string;
  [key: string]: unknown;
}

const SECRET_PATTERNS: RegExp[] = [
  /sk-[a-zA-Z0-9_-]{12,}/g,
  /AIza[0-9A-Za-z_-]{20,}/g,
  /ghp_[0-9A-Za-z]{20,}/g,
  /github_pat_[0-9A-Za-z_]{20,}/g,
  /devtok_[0-9a-f]{16,}/gi,
  /Bearer\s+[A-Za-z0-9._~+/=-]+/gi,
  /(postgres(?:ql)?|rediss?):\/\/[^:\s]+:[^@\s]+@/gi,
];

const SENSITIVE_KEY_REGEX =
  /(secret|token|password|api[_-]?key|authorization|cookie|encrypted|credential|private[_-]?key)/i;

export function redactSensitiveString(input: string): string {
  let sanitized = input;
  for (const pattern of SECRET_PATTERNS) {
    sanitized = sanitized.replace(pattern, "[REDACTED]");
  }
  return sanitized;
}

export function redactValue(value: unknown, depth = 0): unknown {
  if (depth > 6) return "[MAX_DEPTH]";
  if (value === null || value === undefined) return value;

  if (typeof value === "string") {
    return redactSensitiveString(value);
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return value;
  }

  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactSensitiveString(value.message),
      stack: value.stack ? redactSensitiveString(value.stack) : undefined,
    };
  }

  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, depth + 1));
  }

  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_REGEX.test(key)) {
        out[key] = "[REDACTED]";
      } else {
        out[key] = redactValue(val, depth + 1);
      }
    }
    return out;
  }

  return String(value);
}

export class StructuredLogger {
  private readonly baseContext: StructuredLogContext;

  constructor(baseContext: StructuredLogContext) {
    this.baseContext = {
      ...baseContext,
      correlationId: baseContext.correlationId ?? crypto.randomUUID(),
    };
  }

  child(extra: Partial<StructuredLogContext>): StructuredLogger {
    return new StructuredLogger({
      ...this.baseContext,
      ...extra,
    });
  }

  private emit(level: LogLevel, event: string, data?: Record<string, unknown>): string {
    const entry = {
      ts: new Date().toISOString(),
      level,
      event,
      ...(redactValue(this.baseContext) as Record<string, unknown>),
      ...(data ? (redactValue(data) as Record<string, unknown>) : {}),
    };

    const serialized = JSON.stringify(entry);
    if (level === "error") {
      console.error(serialized);
    } else if (level === "warn") {
      console.warn(serialized);
    } else {
      console.log(serialized);
    }
    return serialized;
  }

  debug(event: string, data?: Record<string, unknown>): string {
    return this.emit("debug", event, data);
  }

  info(event: string, data?: Record<string, unknown>): string {
    return this.emit("info", event, data);
  }

  warn(event: string, data?: Record<string, unknown>): string {
    return this.emit("warn", event, data);
  }

  error(event: string, data?: Record<string, unknown>): string {
    return this.emit("error", event, data);
  }
}
