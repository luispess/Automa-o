import fs from "node:fs";
import path from "node:path";

const REQUIRED_FILES = [
  "packages/shared/db/migrations/0001_initial.up.sql",
  "packages/shared/db/migrations/0002_devices.up.sql",
  "apps/web/src/middleware.ts",
  "apps/web/src/app/api/health/route.ts",
  "apps/web/src/app/api/v1/metrics/route.ts",
  "apps/web/src/app/api/v1/kill-switch/route.ts",
  "apps/web/src/app/api/v1/devices/route.ts",
  "apps/worker/src/wss/gateway.ts",
  "apps/worker/src/health/server.ts",
  "apps/worker/Dockerfile",
  "apps/worker/fly.toml",
  "packages/local-agent/src/local-guard.ts",
  "packages/local-agent/src/r2-stream-transfer.ts",
  "scripts/setup-termux.sh",
  ".github/workflows/ci-cd.yml",
  "docs/runbook-operacional.md",
];

const REQUIRED_WEB_ENV_VARS = [
  "DATABASE_URL",
  "REDIS_URL",
  "ENCRYPTION_MASTER_KEY",
  "AUTH_SECRET",
  "CSRF_SECRET",
  "CRON_SECRET",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "ALLOWED_USER_EMAIL",
  "R2_ENDPOINT",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "R2_BUCKET_NAME",
];

export function checkRequiredArtifacts(repoRoot: string): { ok: boolean; missingFiles: string[] } {
  const missingFiles = REQUIRED_FILES.filter(
    (rel) => !fs.existsSync(path.join(repoRoot, rel))
  );
  return { ok: missingFiles.length === 0, missingFiles };
}

export function checkEnvExampleCompleteness(envExampleContent: string): {
  ok: boolean;
  missingVars: string[];
} {
  const missingVars = REQUIRED_WEB_ENV_VARS.filter(
    (key) => !new RegExp(`^${key}=`, "m").test(envExampleContent)
  );
  return { ok: missingVars.length === 0, missingVars };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const root = process.cwd();
  const artifacts = checkRequiredArtifacts(root);
  const envContent = fs.existsSync(path.join(root, "apps/web/.env.example"))
    ? fs.readFileSync(path.join(root, "apps/web/.env.example"), "utf8")
    : "";
  const envCheck = checkEnvExampleCompleteness(envContent);

  if (!artifacts.ok || !envCheck.ok) {
    console.error("Production readiness check FAILED:", { artifacts, envCheck });
    process.exit(1);
  }
  console.log("Production readiness check PASSED.");
}
