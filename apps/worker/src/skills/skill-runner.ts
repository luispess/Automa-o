import { fork } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export interface JsonSchemaProperty {
  type?: "string" | "number" | "integer" | "boolean" | "object" | "array";
  enum?: unknown[];
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  pattern?: string;
}

export interface SkillParamsSchema {
  type: "object";
  required?: string[];
  properties?: Record<string, JsonSchemaProperty>;
  additionalProperties?: boolean;
}

export interface ExecutableSkillManifest {
  name: string;
  version: string;
  entrypoint: string;
  params_schema?: SkillParamsSchema;
  timeoutMs?: number;
}

export interface SkillExecutionContext {
  userId: string;
  agentId: string;
  taskId: string;
  allowedRoot?: string;
}

export interface RunSkillInput {
  skillManifest: ExecutableSkillManifest;
  params: Record<string, unknown>;
  context: SkillExecutionContext;
  timeoutMs?: number;
}

export interface RunSkillResult {
  success: boolean;
  output: unknown;
  errorCode: string | null;
}

const DEFAULT_TIMEOUT_MS = 60_000;
const MAX_TIMEOUT_MS = 300_000;

const ALLOWED_CHILD_ENV_KEYS = ["PATH", "LANG", "LC_ALL", "TZ", "NODE_ENV"] as const;

export function buildWhitelistedChildEnv(
  manifest: ExecutableSkillManifest,
  sourceEnv: NodeJS.ProcessEnv = process.env
): Record<string, string> {
  const cleanEnv: Record<string, string> = {};
  for (const key of ALLOWED_CHILD_ENV_KEYS) {
    const val = sourceEnv[key];
    if (typeof val === "string" && val.length > 0) {
      cleanEnv[key] = val;
    }
  }
  cleanEnv.AUTOMATOR_SKILL_NAME = manifest.name;
  cleanEnv.AUTOMATOR_SKILL_VERSION = manifest.version;
  return cleanEnv;
}

export function validateParamsAgainstSchema(
  params: Record<string, unknown>,
  schema?: SkillParamsSchema
): { valid: boolean; reason?: string } {
  if (!schema) return { valid: true };
  if (typeof params !== "object" || params === null || Array.isArray(params)) {
    return { valid: false, reason: "Params must be a plain JSON object" };
  }

  for (const reqKey of schema.required ?? []) {
    if (!(reqKey in params) || params[reqKey] === undefined || params[reqKey] === null) {
      return { valid: false, reason: `Missing required parameter: ${reqKey}` };
    }
  }

  const props = schema.properties ?? {};
  if (schema.additionalProperties === false) {
    for (const key of Object.keys(params)) {
      if (!(key in props)) {
        return { valid: false, reason: `Unexpected parameter: ${key}` };
      }
    }
  }

  for (const [key, propSchema] of Object.entries(props)) {
    if (!(key in params) || params[key] === undefined) continue;
    const val = params[key];

    if (propSchema.type) {
      const actualType = Array.isArray(val) ? "array" : typeof val;
      if (propSchema.type === "integer") {
        if (typeof val !== "number" || !Number.isInteger(val)) {
          return { valid: false, reason: `Parameter '${key}' must be an integer` };
        }
      } else if (actualType !== propSchema.type) {
        return { valid: false, reason: `Parameter '${key}' must be of type ${propSchema.type}` };
      }
    }

    if (propSchema.enum && !propSchema.enum.includes(val)) {
      return { valid: false, reason: `Parameter '${key}' must be one of allowed enum values` };
    }

    if (typeof val === "string") {
      if (propSchema.minLength !== undefined && val.length < propSchema.minLength) {
        return { valid: false, reason: `Parameter '${key}' shorter than minLength` };
      }
      if (propSchema.maxLength !== undefined && val.length > propSchema.maxLength) {
        return { valid: false, reason: `Parameter '${key}' exceeds maxLength` };
      }
      if (propSchema.pattern && !new RegExp(propSchema.pattern).test(val)) {
        return { valid: false, reason: `Parameter '${key}' does not match pattern` };
      }
    }

    if (typeof val === "number") {
      if (propSchema.minimum !== undefined && val < propSchema.minimum) {
        return { valid: false, reason: `Parameter '${key}' below minimum` };
      }
      if (propSchema.maximum !== undefined && val > propSchema.maximum) {
        return { valid: false, reason: `Parameter '${key}' above maximum` };
      }
    }
  }

  return { valid: true };
}

export async function runSkill(input: RunSkillInput): Promise<RunSkillResult> {
  const validation = validateParamsAgainstSchema(
    input.params,
    input.skillManifest.params_schema
  );
  if (!validation.valid) {
    return {
      success: false,
      output: { reason: validation.reason },
      errorCode: "ERR_INVALID_PARAMS",
    };
  }

  const entrypointPath = path.resolve(input.skillManifest.entrypoint);
  if (!fs.existsSync(entrypointPath)) {
    return {
      success: false,
      output: null,
      errorCode: "ERR_SKILL_ENTRYPOINT_NOT_FOUND",
    };
  }

  const requestedTimeout =
    input.timeoutMs ?? input.skillManifest.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const effectiveTimeoutMs = Math.min(Math.max(100, requestedTimeout), MAX_TIMEOUT_MS);
  const childEnv = buildWhitelistedChildEnv(input.skillManifest);

  return new Promise<RunSkillResult>((resolve) => {
    let settled = false;

    const child = fork(entrypointPath, [], {
      env: childEnv,
      stdio: ["ignore", "pipe", "pipe", "ipc"],
      execArgv: [],
    });

    const finish = (result: RunSkillResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };

    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      finish({
        success: false,
        output: null,
        errorCode: "ERR_SKILL_TIMEOUT",
      });
    }, effectiveTimeoutMs);

    child.on("message", (rawMsg: unknown) => {
      if (typeof rawMsg !== "object" || rawMsg === null) {
        child.kill("SIGKILL");
        finish({
          success: false,
          output: null,
          errorCode: "ERR_IPC_VIOLATION",
        });
        return;
      }

      const msg = rawMsg as Record<string, unknown>;
      if (msg.type === "result" && Object.keys(msg).every((k) => k === "type" || k === "output")) {
        child.kill("SIGTERM");
        finish({
          success: true,
          output: msg.output ?? null,
          errorCode: null,
        });
        return;
      }

      if (msg.type === "error") {
        child.kill("SIGTERM");
        finish({
          success: false,
          output: msg.message ?? null,
          errorCode: typeof msg.errorCode === "string" ? msg.errorCode : "ERR_SKILL_FAILED",
        });
        return;
      }

      child.kill("SIGKILL");
      finish({
        success: false,
        output: { rejectedMessageType: String(msg.type ?? "unknown") },
        errorCode: "ERR_IPC_VIOLATION",
      });
    });

    child.on("error", (err) => {
      finish({
        success: false,
        output: err.message,
        errorCode: "ERR_SKILL_PROCESS_ERROR",
      });
    });

    child.on("exit", (code) => {
      finish({
        success: false,
        output: { exitCode: code },
        errorCode: code === 0 ? "ERR_SKILL_NO_RESULT" : "ERR_SKILL_NONZERO_EXIT",
      });
    });

    child.send({
      type: "execute",
      params: input.params,
      context: {
        userId: input.context.userId,
        agentId: input.context.agentId,
        taskId: input.context.taskId,
        allowedRoot: input.context.allowedRoot ?? null,
      },
    });
  });
}
