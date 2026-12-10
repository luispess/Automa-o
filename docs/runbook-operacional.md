# Runbook Operacional — Multiagent Automator

Este guia descreve os procedimentos padrão de provisionamento, operação, rotação de credenciais, backup e recuperação de desastres (DR) do **Multiagent Automator**.

---

## 1. Pré-requisitos de Contas e Serviços Externos

Antes do deploy inicial, garanta acesso administrativo às seguintes contas:

1. **Neon (PostgreSQL 16):** Criar projeto `multiagent-automator` e obter a string `DATABASE_URL` (com SSL obrigatório `?sslmode=require`).
2. **Upstash (Redis Serverless):** Criar instância Redis regional próxima ao worker e obter `REDIS_URL` (`rediss://...`).
3. **Cloudflare R2:** Criar bucket privado `automator-vault` e gerar par de chaves S3 API (`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`).
4. **Google Cloud Console:** Configurar tela de consentimento OAuth e criar credenciais Web (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`) com callback `https://<seu-dominio>/api/auth/callback/google`. Habilitar Google Drive API se a integração Drive for utilizada.
5. **GitHub App / Personal Access Token Fine-Grained:** Permissão `Contents: Read & Write` e `Pull Requests: Read & Write` apenas nos repositórios autorizados (nunca permitir bypass de branch protection na `main`).
6. **Vercel:** Projeto conectado ao repositório para hospedar `apps/web`.
7. **Fly.io:** Organização criada e `flyctl` autenticado para hospedar `apps/worker`.

---

## 2. Deploy Inicial Passo a Passo

### Passo 2.1 — Migrations no Banco (Neon)
```bash
export DATABASE_URL="postgres://user:pass@ep-xyz.us-east-2.aws.neon.tech/neondb?sslmode=require"
pnpm install --frozen-lockfile
pnpm db:migrate:up
```

### Passo 2.2 — Deploy do Worker no Fly.io (`apps/worker`)
```bash
cd apps/worker
fly apps create automator-worker --org personal
fly secrets set \
  DATABASE_URL="$DATABASE_URL" \
  REDIS_URL="$REDIS_URL" \
  ENCRYPTION_MASTER_KEY="$(openssl rand -hex 32)" \
  R2_ENDPOINT="https://<ACCOUNT_ID>.r2.cloudflarestorage.com" \
  R2_ACCESS_KEY_ID="<R2_AK>" \
  R2_SECRET_ACCESS_KEY="<R2_SK>" \
  R2_BUCKET_NAME="automator-vault"
fly deploy --remote-only
```

### Passo 2.3 — Deploy do Control Plane na Vercel (`apps/web`)
```bash
cd apps/web
vercel link --yes
vercel env add DATABASE_URL production
vercel env add REDIS_URL production
vercel env add ENCRYPTION_MASTER_KEY production
vercel env add AUTH_SECRET production
vercel env add GOOGLE_CLIENT_ID production
vercel env add GOOGLE_CLIENT_SECRET production
vercel env add ALLOWED_USER_EMAIL production
vercel --prod
```

---

## 3. Pareamento do Local Agent (PC e Android/Termux)

### 3.1 Desktop / Workstation (Linux, macOS, Windows)
1. Acesse `/devices` no Control Plane e clique em **Gerar Token de Pareamento** (validade de 10 minutos).
2. No diretório workspace autorizado da máquina local, execute:
   ```bash
   pnpm --filter @automator/local-agent start \
     --control-plane "wss://<seu-dominio>/ws/agent" \
     --pair-code "<CODIGO_TEMPORARIO>" \
     --allowed-root "$HOME/projetos/workspace-seguro"
   ```

### 3.2 Android via Termux
1. Instale o **Termux** (via F-Droid) e atualize pacotes:
   ```bash
   pkg update && pkg upgrade -y
   pkg install -y nodejs-lts git
   termux-setup-storage
   ```
2. Clone o cliente leve ou copie `apps/local-agent` e inicie apontando exclusivamente para uma subpasta dedicada em `~/storage/shared/AutomatorWorkspace`:
   ```bash
   mkdir -p ~/storage/shared/AutomatorWorkspace
   node apps/local-agent/dist/index.js \
     --control-plane "wss://<seu-dominio>/ws/agent" \
     --pair-code "<CODIGO_TEMPORARIO>" \
     --allowed-root "$HOME/storage/shared/AutomatorWorkspace"
   ```

---

## 4. Rotação de Segredos

| Segredo | Frequência Recomendada | Procedimento Seguro |
|---|---|---|
| `ENCRYPTION_MASTER_KEY` | A cada 90 dias ou suspeita de exposição | 1. Gerar nova chave `openssl rand -hex 32`. 2. Executar script de re-cifragem (`SecretBox` antigo -> novo) nas colunas `agent_credentials.encrypted_key` e `oauth_connections.encrypted_refresh_token`. 3. Atualizar secret no Fly.io e Vercel e reiniciar workers. |
| Tokens LLM (`Gemini`, `Claude`, `DeepSeek`) | A cada 90 dias | Gerar nova API key no console do provedor, atualizar via UI `/agents` (cifrada automaticamente com AES-256-GCM) e revogar a chave antiga no provedor. |
| `VERCEL_API_TOKEN` | A cada 60 dias | Criar novo token escopado no dashboard Vercel, atualizar secret no Fly.io (`fly secrets set VERCEL_API_TOKEN=...`) e revogar o anterior. |
| Device Tokens (Local Agent) | A cada 30 dias ou perda de dispositivo | Revogar sessão do dispositivo em `/devices` e gerar novo código de pareamento. |

---

## 5. Recuperação de Desastres (Disaster Recovery)

* **Worker caiu (Fly.io):** O Fly.io reinicia automaticamente via health check. No boot, o `StartupReconciler` inspeciona branches órfãs, operações Drive pendentes e snapshots ausentes, enquanto o `OrphanLockSweeper` libera locks expirados.
* **Redis fora (Upstash):** Workers pausam consumo de novas jobs BullMQ sem perda de estado persistido (estado autoritativo reside no PostgreSQL Neon). Ao restabelecer o Redis, executar varredura manual do `OrphanLockSweeper`.
* **Neon (PostgreSQL) fora:** Control Plane retorna `503` em `/api/health`. Nenhuma mutação de arquivo é iniciada sem registro prévio em `audit_log` e `snapshots`.
* **Cloudflare R2 fora:** Operações de escrita/exclusão que dependem de snapshot prévio ou quarentena falham de forma segura (*fail-closed*) antes de modificar o arquivo original.
* **Local Agent offline:** Tasks direcionadas a `local_pc` ou `local_phone` permanecem na fila até reconexão ou expiram com status `failed` sem corromper estado remoto.
* **Kill Switch acionado:** Todos os `AbortController` ativos são abortados, tasks `pending`/`running` passam para `cancelled` e locks são liberados. Para retomar operações, valide o motivo no `audit_log` antes de submeter novas tasks.

---

## 6. Política de Backup e Retenção

* **Quarentena (`quarantine` + R2 prefixo `quarantine/`):** Retenção mínima obrigatória de **30 dias** (`expires_at = NOW() + INTERVAL '30 days'`). Exclusão definitiva ocorre apenas após expiração via rotina de limpeza agendada.
* **Snapshots (`snapshots` + R2 prefixo `snapshots/`):** Retenção de **90 dias** para rollback ponto-a-ponto.
* **Trilha de Auditoria (`audit_log`):** Retenção ativa de **90 dias** no PostgreSQL Neon, com exportação mensal arquivada em bucket frio no R2 (`audit-archive/YYYY-MM.jsonl.gz`).

---

## 7. Monitoramento e Alertas

Monitore diariamente os seguintes indicadores:

1. **Consumo de Orçamento (`budget_usage` >= 80%):** Alertar o operador quando `spent_usd / monthly_budget_usd >= 0.80` para evitar bloqueio inesperado de tasks críticas.
2. **Locks Órfãos (`action = 'lock_released_orphan'`):** Picos indicam queda abrupta de workers ou timeout de rede com o Local Agent.
3. **Devices Offline:** Verificar heartbeat WSS dos agentes locais em `/devices`.
4. **Outbox Dead Letter (`outbox_events.status = 'dead_letter'`):** Qualquer registro em `dead_letter` exige inspeção da integração de destino e reprocessamento manual após correção.
