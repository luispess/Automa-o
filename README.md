# Multiagent Automator

Orquestrador de agentes autônomos de IA para engenharia de software e operações pessoais, projetado para desenvolvedores e operadores solo que precisam delegar tarefas sem abrir mão de rastreabilidade. O sistema separa um **Control Plane** web (autenticação, políticas de escopo, aprovação de skills e auditoria) de **Workers** isolados que executam loops agênticos com snapshots imutáveis, quarentena de 30 dias e Kill Switch global em menos de 5 segundos. Toda ação mutável passa por validação de escopo (`path-validator`), guarda contra prompt injection em 4 camadas e trilha de auditoria persistida em PostgreSQL e Cloudflare R2.

## Stack Tecnológica

* **Runtime & Linguagem:** Node.js 22+ / TypeScript 5.7+ (monorepo `pnpm` workspaces)
* **Control Plane & UI:** Next.js 15 (App Router) + Auth.js v5 (Google OAuth com allowlist de operador) hospedado na **Vercel**
* **Workers & Local Agent:** Node.js Workers hospedados no **Fly.io** + Local Agent via WSS/HMAC para PC e Android (Termux)
* **Banco de Dados Relacional:** PostgreSQL 16 serverless no **Neon** (14 tabelas com migrations SQL idempotentes)
* **Filas & Pub/Sub:** Redis serverless no **Upstash** + BullMQ (filas isoladas por agente e canal de Kill Switch)
* **Object Storage:** **Cloudflare R2** (compatível com S3 API para snapshots pré-mutação e quarentena de 30 dias)

## Pré-requisitos

* **Node.js** `>= 22.0.0`
* **pnpm** `>= 9.0.0` (`corepack enable && corepack prepare pnpm@9.15.0 --activate`)
* **Docker** (opcional para desenvolvimento diário; obrigatório para testes de integração com Postgres/Redis/MinIO efêmeros via Testcontainers)

## Setup Local Passo a Passo

1. **Clone o repositório e instale as dependências:**
   ```bash
   git clone https://github.com/luispess/Automa-o.git
   cd Automa-o
   pnpm install
   ```

2. **Configure as variáveis de ambiente:**
   ```bash
   cp .env.example .env
   # Preencha DATABASE_URL, REDIS_URL, ENCRYPTION_MASTER_KEY (64 chars hex),
   # GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, ALLOWED_USER_EMAIL e credenciais R2.
   ```

3. **Execute as migrations do banco de dados:**
   ```bash
   pnpm db:migrate:up
   ```

4. **Inicie o ambiente de desenvolvimento (Web + Worker):**
   ```bash
   pnpm dev
   ```

## Estrutura de Pastas

```text
Automa-o/
├── apps/
│   ├── web/                  # Control Plane Next.js (UI, API REST, Auth.js, E2E Playwright)
│   ├── worker/               # Execution Plane (TaskLoop, SkillRunner, Quarantine, Reconciler)
│   └── local-agent/          # Cliente WSS/HMAC para PC e Android/Termux
├── packages/
│   ├── contracts/            # OpenAPI 3.1, JSON Schemas v1 e contratos WSS/Policy
│   └── shared/               # SecretBox AES-256-GCM, PathValidator, PromptGuard, Locks, R2, Outbox
├── tests/
│   ├── phase1/               # Contratos, criptografia, CSRF, migrations e auth
│   ├── phase2/               # Locks, sweeper, R2, snapshots, quarentena e outbox
│   ├── phase3/               # BullMQ, rate limiter, kill switch, providers, task loop e reports
│   ├── phase4/               # Skill registry, GitHub, Drive, Vercel e startup reconciler
│   └── phase6/               # Testes unitários de componentes React e api-client
├── docs/
│   ├── arquitetura.md        # Diagrama das fases e dicionário das 14 tabelas
│   ├── runbook-operacional.md# Deploy, rotação de segredos, DR e monitoramento
│   └── troubleshooting.md    # Diagnóstico rápido de incidentes comuns
├── CHANGELOG.md
├── VALIDATION-REPORT.md
└── package.json
```

## Scripts Disponíveis

| Script | Descrição |
|---|---|
| `pnpm dev` | Inicia simultaneamente o Control Plane (`apps/web`) e o Worker (`apps/worker`) |
| `pnpm build` | Compila todos os pacotes e aplicações do monorepo |
| `pnpm typecheck` | Executa verificação estrita de tipos TypeScript (`tsc --noEmit`) |
| `pnpm lint` | Executa análise estática de código |
| `pnpm test` | Executa todas as suítes de testes unitários e de integração (Vitest) |
| `pnpm test:e2e` | Executa os testes ponta a ponta no navegador com Playwright |
| `pnpm test:security` | Executa as suítes focadas em `path-validator`, `prompt-guard`, `skill-runner` e `crypto` |
| `pnpm test:resilience` | Executa testes de falha de rede, outbox dead-letter e reconciliação |
| `pnpm test:load` | Executa benchmark de concorrência, streaming de 100 MB e latência do Kill Switch |

## Como Rodar Cada Suíte de Testes

* **Testes Unitários (todas as fases):** `pnpm test` (sem dependência externa; usa mocks para Octokit, Google Drive, Vercel e LLMs).
* **Testes de Segurança:** `pnpm vitest run packages/shared/tests apps/worker/tests tests/phase1/crypto.test.ts tests/phase1/csrf.test.ts`
* **Testes de Integração com Containers (Postgres/MinIO):** requer Docker ativo; rode `pnpm test` com `RUN_INTEGRATION_TESTS=true`.
* **Testes E2E (Playwright):** suba a aplicação (`pnpm dev`) e execute `pnpm test:e2e` (ou `pnpm --filter @automator/web exec playwright test`).

## Deploy em Produção

Consulte o guia completo passo a passo (Neon, Upstash, Cloudflare R2, Vercel e Fly.io) em **[docs/runbook-operacional.md](docs/runbook-operacional.md)**.

## Licença e Contato

Projeto privado mantido por **Luis Henrique C. Santos** (`luispess`). Uso restrito ao operador autorizado via allowlist.
