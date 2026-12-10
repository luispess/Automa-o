# Changelog

Todas as mudanças notáveis neste projeto serão documentadas neste arquivo.

O formato é baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/),
e este projeto adere ao [Semantic Versioning](https://semver.org/lang/pt-BR/).

## [1.0.0] - 2026-12-10

### Adicionado
* **Fase 1 — Fundação & Contratos:** Estrutura do monorepo (`pnpm` workspaces), pacote `@automator/contracts` (OpenAPI 3.1.0, 4 JSON Schemas v1 e envelope WSS v1.0.0), criptografia `SecretBox` (AES-256-GCM com IV único), proteção CSRF vinculada a `userId`, migrations SQL idempotentes (`0001_initial.up.sql` / `down.sql`) com 14 tabelas e autenticação Google OAuth com allowlist de operador único.
* **Fase 2 — Core Safety Net:** Validador de caminhos `path-validator.ts` (bloqueio de `..`, symlinks externos, junctions e registro `resolvedAt` para TOCTOU), `FileLockManager` com TTL de 5 minutos, `OrphanLockSweeper`, `R2StorageClient` com validação `Content-MD5` e presigned URLs, `SnapshotService` com hashing SHA-256 em streaming sem `Buffer.concat`, `QuarantineService` com retenção de 30 dias e `OutboxProcessor` transacional.
* **Fase 3 — Motor de Execução Agêntica:** `prompt-guard.ts` com defesa em 4 camadas, `BullMQManager` com filas isoladas por agente, `TokenBucketRateLimiter` com backoff para HTTP 429, `executeGlobalKillSwitch` via Redis Pub/Sub (`<= 5s`), `ProviderFactory` (Gemini, Claude e DeepSeek) com contabilização em `budget_usage`, `runTaskLoop` com trava rígida de 50 iterações e `ReportGenerator` atômico.
* **Fase 4 — Skills & Integrações Blindadas:** `skill-runner.ts` com isolamento via `child_process.fork()`, whitelist explícita de variáveis de ambiente, validação de `params_schema` e timeout com `SIGKILL`; `SkillRegistry` com aprovação humana obrigatória; clientes seguros para GitHub, Google Drive e Vercel; `StartupReconciler` somente-leitura no boot.
* **Fase 5 — Local Agent (PC & Android/Termux):** Cliente WebSocket seguro (WSS) assinado com HMAC-SHA256 e pareamento por código temporário.
* **Fase 6 — Control Plane Web UI:** Componentes de operação (`KillSwitch`, `TaskForm`, `SkillApprove`, `RollbackModal`, `AuditFilters`), cliente HTTP tipado com CSRF (`ControlPlaneApiClient`) e suíte de 8 testes E2E Playwright.
* **Fase 7 — Auditoria, Validação & Runbook:** Suítes completas de testes das fases 1–6, `VALIDATION-REPORT.md`, `docs/runbook-operacional.md`, `docs/troubleshooting.md` e alinhamento de schema em `docs/arquitetura.md`.

### Alterado
* Nomes de tabelas na documentação técnica alinhados ao DDL real da Fase 1 (`quarantine`, `budget_usage`, `task_files`, `agent_credentials`).

### Corrigido
* Bloqueio preventivo de marcação prematura de `tasks.status = 'completed'` quando a gravação no `outbox_events` falha.
* Prevenção de vazamento de tokens Vercel e chaves de provedores LLM em logs e respostas de erro.

### Segurança
* Isolamento completo de processos filhos em `skill-runner.ts` sem herança de `DATABASE_URL` ou `ENCRYPTION_MASTER_KEY`.
* Bloqueio de push direto na branch `main` e `force push` no `SafeGitHubClient`.
* Quatro bloqueios obrigatórios de exclusão destrutiva no `QuarantineService` (`ERR_ROOT_DELETE_FORBIDDEN`, `ERR_FOLDER_DELETE_FORBIDDEN`, `ERR_PROTECTED_FILE`, `ERR_FOREIGN_FILE`).

## [Não lançado]

* **TOCTOU residual em filesystem local:** Embora `validatePath` retorne `resolvedAt` para revalidação imediata antes do `open()`, operações assíncronas entre processos externos no mesmo host ainda possuem janela mínima de corrida até adoção de `O_NOFOLLOW` nativo via binding C++/N-API.
* **Suporte iOS fora de escopo:** Local Agent mobile suporta exclusivamente Android via Termux na v1.0.
* **Empacotamento APK nativo adiado:** Distribuição mobile na v1.0 utiliza script bootstrap em Termux; APK dedicado planejado para v1.1.
* **Paginação cursor-based em `/audit`:** Listagem atual limita retorno recente; paginação por cursor planejada para v1.1.
