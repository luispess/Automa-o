import fs from "node:fs";
import path from "node:path";

export interface PathScopeRule {
  userId?: string;
  agentId?: string;
  integration: string;
  rootPathOrId: string;
  canRead?: boolean;
  canWrite?: boolean;
  canDelete?: boolean;
  isProtected?: boolean;
}

export interface ValidatePathInput {
  userId: string;
  agentId: string;
  integration: string;
  requestedPath: string;
  scopes: PathScopeRule[];
  operation?: "read" | "write" | "delete";
}

export interface ValidatePathResult {
  allowed: boolean;
  resolvedPath: string;
  reason?: string;
  resolvedAt: string;
}

export function normalizePath(input: string): string {
  const unified = input.replace(/\\/g, "/").trim();
  if (!unified) return "";
  const normalized = path.posix.normalize(unified);
  if (normalized.length > 1 && normalized.endsWith("/")) {
    return normalized.slice(0, -1);
  }
  return normalized;
}

export function isPathInside(parent: string, child: string): boolean {
  const normParent = normalizePath(parent);
  const normChild = normalizePath(child);
  if (!normParent || !normChild) return false;
  if (normParent === normChild) return true;
  const prefix = normParent === "/" ? "/" : `${normParent}/`;
  return normChild.startsWith(prefix);
}

function resolveDeepestExistingRealpath(candidatePath: string): {
  canonicalPath: string;
  hadSymlinkOrJunction: boolean;
} {
  const absoluteCandidate = path.resolve(candidatePath);
  let current = absoluteCandidate;
  const missingSegments: string[] = [];

  while (!fs.existsSync(current)) {
    const parent = path.dirname(current);
    if (parent === current) break;
    missingSegments.unshift(path.basename(current));
    current = parent;
  }

  let hadSymlinkOrJunction = false;
  let probe = current;
  while (true) {
    try {
      const lstat = fs.lstatSync(probe);
      if (lstat.isSymbolicLink()) {
        hadSymlinkOrJunction = true;
      }
    } catch {
      // ignora diretórios virtuais inacessíveis acima da raiz
    }
    const parent = path.dirname(probe);
    if (parent === probe) break;
    probe = parent;
  }

  const realExisting = fs.existsSync(current) ? fs.realpathSync(current) : current;
  const canonicalPath =
    missingSegments.length > 0 ? path.join(realExisting, ...missingSegments) : realExisting;

  return { canonicalPath, hadSymlinkOrJunction };
}

export function validatePath(input: ValidatePathInput): ValidatePathResult {
  const resolvedAt = new Date().toISOString();
  const raw = input.requestedPath ?? "";

  if (!raw || raw.includes("\0")) {
    return {
      allowed: false,
      resolvedPath: "",
      reason: "ERR_INVALID_OR_NULL_PATH",
      resolvedAt,
    };
  }

  const rawSegments = raw.split(/[/\\]+/);
  if (rawSegments.includes("..")) {
    return {
      allowed: false,
      resolvedPath: normalizePath(raw),
      reason: "ERR_PATH_TRAVERSAL_BLOCKED",
      resolvedAt,
    };
  }

  const matchingScopes = input.scopes.filter((s) => {
    if (s.integration !== input.integration) return false;
    if (s.userId && s.userId !== input.userId) return false;
    if (s.agentId && s.agentId !== input.agentId) return false;
    return true;
  });

  if (matchingScopes.length === 0) {
    return {
      allowed: false,
      resolvedPath: normalizePath(raw),
      reason: "ERR_NO_SCOPE_FOR_INTEGRATION",
      resolvedAt,
    };
  }

  const isLocalFs =
    input.integration === "local_pc" || input.integration === "local_phone";

  if (!isLocalFs) {
    const normalizedReq = normalizePath(raw);
    for (const scope of matchingScopes) {
      const normalizedRoot = normalizePath(scope.rootPathOrId);
      if (isPathInside(normalizedRoot, normalizedReq)) {
        if (
          scope.isProtected &&
          (input.operation === "write" || input.operation === "delete")
        ) {
          return {
            allowed: false,
            resolvedPath: normalizedReq,
            reason: "ERR_PROTECTED_SCOPE_MUTATION",
            resolvedAt,
          };
        }
        return {
          allowed: true,
          resolvedPath: normalizedReq,
          resolvedAt,
        };
      }
    }

    return {
      allowed: false,
      resolvedPath: normalizedReq,
      reason: "ERR_OUTSIDE_ALLOWED_SCOPE",
      resolvedAt,
    };
  }

  if (!path.isAbsolute(raw)) {
    return {
      allowed: false,
      resolvedPath: normalizePath(raw),
      reason: "ERR_RELATIVE_PATH_NOT_ALLOWED",
      resolvedAt,
    };
  }

  let targetReal: { canonicalPath: string; hadSymlinkOrJunction: boolean };
  try {
    targetReal = resolveDeepestExistingRealpath(raw);
  } catch {
    return {
      allowed: false,
      resolvedPath: normalizePath(raw),
      reason: "ERR_UNRESOLVABLE_PATH",
      resolvedAt,
    };
  }

  const normalizedCanonicalTarget = normalizePath(targetReal.canonicalPath);

  for (const scope of matchingScopes) {
    if (!fs.existsSync(scope.rootPathOrId)) continue;
    const canonicalScopeRoot = normalizePath(fs.realpathSync(scope.rootPathOrId));

    if (isPathInside(canonicalScopeRoot, normalizedCanonicalTarget)) {
      if (
        scope.isProtected &&
        (input.operation === "write" || input.operation === "delete")
      ) {
        return {
          allowed: false,
          resolvedPath: normalizedCanonicalTarget,
          reason: "ERR_PROTECTED_SCOPE_MUTATION",
          resolvedAt,
        };
      }

      return {
        allowed: true,
        resolvedPath: normalizedCanonicalTarget,
        resolvedAt,
      };
    }
  }

  return {
    allowed: false,
    resolvedPath: normalizedCanonicalTarget,
    reason: targetReal.hadSymlinkOrJunction
      ? "ERR_SYMLINK_OR_JUNCTION_ESCAPE"
      : "ERR_OUTSIDE_ALLOWED_SCOPE",
    resolvedAt,
  };
}
