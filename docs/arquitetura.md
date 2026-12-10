# Arquitetura do Sistema — Multiagent Automator

## 1. Visão Geral e Fluxo das Fases

O **Multiagent Automator** adota uma arquitetura desacoplada em dois planos principais (**Control Plane** e **Execution Plane**), governada por camadas transversais de segurança, auditoria e recuperação:

```text
+-----------------------------------------------------------------------------------+
|                        CONTROL PLANE (Next.js / Vercel)                           |
|  [Fase 1: Auth Allowlist + CSRF]  -->  [Fase 6: UI Dashboard / Skills / Audit]    |
+-----------------------------------------+-----------------------------------------+
                                          | Enfileira Tasks & Publica Kill Switch
                                          v
+-----------------------------------------------------------------------------------+
|                     FILAS & ESTADO (Neon Postgres + Upstash Redis)                |
|  [BullMQ Isolated Queues]   [14 Tabelas Auditáveis]   [Pub/Sub Kill Switch]       |
+-----------------------------------------+-----------------------------------------+
                                          | Consome Jobs
                                          v
+-----------------------------------------------------------------------------------+
|                      EXECUTION PLANE (Workers Fly.io)                             |
|  [Fase 3: PromptGuard 4 Camadas -> RateLimiter -> BudgetGuard -> TaskLoop]        |
|  [Fase 4: SkillRunner fork() Isolado | SafeGitHub | SafeDrive | SafeVercel]       |
|  [Fase 2: PathValidator -> FileLockManager -> SnapshotService -> Quarantine]      |
+-----------------------------------------+-----------------------------------------+
                                          | WSS + HMAC-SHA256
                                          v
+-----------------------------------------------------------------------------------+
|               [Fase 5: Local Agent (PC & Android/Termux)] + [Cloudflare R2]       |
+-----------------------------------------------------------------------------------+
```

### Resumo das 7 Fases Implementadas

1. **Fase 1 — Fundação:** Contratos tipados (`@automator/contracts`), criptografia `SecretBox` (AES-256-GCM), CSRF por usuário, Auth.js com allowlist e DDL de 14 tabelas.
2. **Fase 2 — Core Safety Net:** Validação de caminhos e anti-TOCTOU, locks distribuídos com TTL de 5 minutos, sweeper de locks órfãos, snapshots SHA-256 em streaming no R2, quarentena de 30 dias e outbox transacional.
3. **Fase 3 — Motor Agêntico:** Guardião de prompt em 4 camadas, filas BullMQ isoladas por agente, rate limiter token bucket, Kill Switch global em `<= 5s`, adapters LLM (`gemini`, `anthropic`, `deepseek`), loop com trava de 50 iterações e gerador de relatórios.
4. **Fase 4 — Skills & Integrações:** Execução isolada via `child_process.fork()` com whitelist de env e `SIGKILL`, registro de skills com aprovação humana, clientes seguros GitHub/Drive/Vercel e reconciliador de boot (`StartupReconciler`).
5. **Fase 5 — Local Agent:** Canal WSS autenticado com HMAC-SHA256 para execução local restrita ao escopo autorizado em PC e Android/Termux.
6. **Fase 6 — Control Plane UI:** Interface operacional para criação de tasks, aprovação de skills, rollback com detecção de conflito 409, filtros de auditoria e acionamento do Kill Switch.
7. **Fase 7 — Validação & Operação:** Cobertura de testes automatizados (fases 1–6 + E2E Playwright), relatório de validação, runbook operacional e guia de troubleshooting.

---

## 2. Dicionário das 14 Tabelas do Banco de Dados (PostgreSQL / Neon)

Todas as tabelas abaixo correspondem exatamente ao DDL oficial em `packages/shared/db/migrations/0001_initial.up.sql`:

| # | Nome da Tabela | Propósito Principal |
|---|---|---|
| 1 | `users` | Armazena o operador autorizado via allowlist de e-mail (`email`, `name`). |
| 2 | `agents` | Define cada agente configurado, provedor LLM, modelo, orçamento mensal (`monthly_budget_usd`), limite de tokens, RPM e teto de iterações. |
| 3 | `agent_credentials` | Guarda as chaves de API dos provedores LLM cifradas com AES-256-GCM (`encrypted_key`) e seu `key_fingerprint`. |
| 4 | `oauth_connections` | Armazena refresh tokens OAuth (Google Drive, GitHub) cifrados com `SecretBox` e os escopos concedidos. |
| 5 | `scopes` | Define a allowlist granular de diretórios/repositórios/pastas (`root_path_or_id`) e permissões (`can_read`, `can_write`, `can_delete`, `is_protected`) por agente. |
| 6 | `skills` | Catálogo de skills descobertas no repositório com `manifest_hash` SHA-256 e ciclo de aprovação (`pending_approval`, `approved`, `rejected`, `deprecated`). |
| 7 | `tasks` | Registro das tarefas submetidas pelo operador, escopo declarado, status de execução, branch/PR associado e contagem de iterações. |
| 8 | `task_files` | Rastreia os arquivos tocados em cada task juntamente com seus hashes `before_hash` e `after_hash`. |
| 9 | `audit_log` | Trilha imutável de auditoria de todas as ações executadas, bloqueadas, falhas ou expiradas por timeout. |
| 10 | `snapshots` | Mapeia cada ação mutável auditada (`audit_id`) ao objeto correspondente no Cloudflare R2 (`r2_key`) e aos hashes pré/pós-mutação para rollback seguro. |
| 11 | `quarantine` | Controla arquivos excluídos movidos para quarentena no R2 com retenção obrigatória de 30 dias (`expires_at`) e suporte a restauração (`restored_at`). |
| 12 | `budget_usage` | Contabiliza o consumo acumulado por mês (`period_ym`), tokens de entrada/saída e gasto em USD (`spent_usd`) por agente. |
| 13 | `reports` | Persiste os relatórios finais em Markdown (`summary_md`) vinculados a cada task concluída. |
| 14 | `outbox_events` | Fila transacional (*Transactional Outbox*) com `idempotency_key`, tentativas (`attempts`), agendamento de retry e status `dead_letter`. |
