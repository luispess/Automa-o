import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export class LocalGuardError extends Error {
  public readonly code:
    | "ERR_NULL_BYTE"
    | "ERR_PATH_TRAVERSAL"
    | "ERR_SYMLINK_ESCAPE"
    | "ERR_OUTSIDE_ALLOWED_ROOT"
    | "ERR_TOCTOU_HASH_MISMATCH"
    | "ERR_DIRECTORY_DELETE_FORBIDDEN";

  constructor(
    code:
      | "ERR_NULL_BYTE"
      | "ERR_PATH_TRAVERSAL"
      | "ERR_SYMLINK_ESCAPE"
      | "ERR_OUTSIDE_ALLOWED_ROOT"
      | "ERR_TOCTOU_HASH_MISMATCH"
      | "ERR_DIRECTORY_DELETE_FORBIDDEN",
    message: string
  ) {
    super(message);
    this.name = "LocalGuardError";
    this.code = code;
  }
}

function isInsideRoot(target: string, root: string): boolean {
  const normRoot = path.resolve(root);
  const normTarget = path.resolve(target);
  if (normTarget === normRoot) return true;
  const prefix = normRoot.endsWith(path.sep) ? normRoot : `${normRoot}${path.sep}`;
  return normTarget.startsWith(prefix);
}

/**
 * Executa re-realpath imediatamente antes de qualquer leitura/escrita/exclusão no disco
 * para impedir bypass por symlink swap entre a validação inicial e a operação de I/O.
 */
export function resolveAndGuardLocalPath(rawTarget: string, allowedRoot: string): string {
  if (!rawTarget || rawTarget.includes("\0")) {
    throw new LocalGuardError("ERR_NULL_BYTE", "Path contains null byte or is empty");
  }

  const segments = rawTarget.split(/[/\\]+/);
  if (segments.includes("..")) {
    throw new LocalGuardError("ERR_PATH_TRAVERSAL", `Traversal '..' rejected: ${rawTarget}`);
  }

  const canonicalRoot = fs.realpathSync(allowedRoot);
  const candidate = path.isAbsolute(rawTarget)
    ? path.resolve(rawTarget)
    : path.resolve(canonicalRoot, rawTarget);

  let current = candidate;
  const missing: string[] = [];

  while (!fs.existsSync(current)) {
    const parent = path.dirname(current);
    if (parent === current) break;
    missing.unshift(path.basename(current));
    current = parent;
  }

  const stat = fs.lstatSync(current);
  const realExisting = fs.realpathSync(current);
  const canonicalTarget = missing.length > 0 ? path.join(realExisting, ...missing) : realExisting;

  if (!isInsideRoot(canonicalTarget, canonicalRoot)) {
    throw new LocalGuardError(
      stat.isSymbolicLink() ? "ERR_SYMLINK_ESCAPE" : "ERR_OUTSIDE_ALLOWED_ROOT",
      `Path resolves outside LOCAL_AGENT_ALLOWED_ROOT: ${rawTarget}`
    );
  }

  return canonicalTarget;
}

export async function computeFileSha256(filePath: string): Promise<string | null> {
  if (!fs.existsSync(filePath)) return null;
  return new Promise<string>((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    const stream = fs.createReadStream(filePath);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("error", reject);
    stream.on("end", () => resolve(hash.digest("hex")));
  });
}

/**
 * Verificação TOCTOU (Time-of-Check to Time-of-Use):
 * Recalcula o SHA-256 real do arquivo no instante exato da escrita/exclusão e compara
 * com expectedBeforeHash enviado pelo Control Plane.
 */
export async function verifyToctouBeforeHash(
  canonicalFilePath: string,
  expectedBeforeHash: string | null | undefined
): Promise<string | null> {
  const actualBeforeHash = await computeFileSha256(canonicalFilePath);
  if (expectedBeforeHash !== undefined && expectedBeforeHash !== null) {
    if (actualBeforeHash !== expectedBeforeHash) {
      throw new LocalGuardError(
        "ERR_TOCTOU_HASH_MISMATCH",
        `TOCTOU mismatch on ${canonicalFilePath}: expected ${expectedBeforeHash}, found ${String(actualBeforeHash)}`
      );
    }
  }
  return actualBeforeHash;
}
