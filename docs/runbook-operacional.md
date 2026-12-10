# Runbook Operacional & Resposta a Incidentes — Multiagent Automator

## 1. Endpoints de Saúde e Telemetria
- **Control Plane (Vercel):** `GET /api/health` valida conectividade ativa com Neon Postgres (`SELECT 1`) e Upstash Redis (`PING`). Retorna HTTP `200` (`status: "ok"`) ou `503` (`status: "degraded"`).
- **Worker & WSS Gateway (Fly.io):**
  - `GET /livez`: liveness do processo Node.js e contagem de Local Agents conectados.
  - `GET /healthz`: readiness completo (Postgres + Redis + estado de shutdown).
- **SLIs do Operador:** `GET /api/v1/metrics` retorna profundidade das filas BullMQ (`light` e `heavy`), taxa de sucesso de tasks (24h), ações bloqueadas pelo Policy Engine, status dos devices e gasto acumulado no mês.

## 2. Procedimentos de Emergência

### 2.1 Acionamento do Kill Switch Global
1. No painel lateral do Control Plane, clique em **KILL SWITCH GLOBAL** e confirme digitando `PARAR TUDO`.
2. O endpoint `POST /api/v1/kill-switch` executa em cadeia:
   - Marca todas as tasks `pending` e `running` como `cancelled` no Neon Postgres.
   - Publica `KILL_SWITCH` no canal Redis Pub/Sub `automator:kill-switch`.
   - O Worker aborta imediatamente os `AbortController` ativos dos SDKs de IA e transmite envelope assinado `cancel` para todos os Local Agents conectados via WSS.

### 2.2 Comprometimento ou Perda de Dispositivo Local (PC / Android Termux)
1. Acesse `/devices` e clique em **Revogar** no dispositivo comprometido.
2. O banco marca `status = 'revoked'` e `revoked_at = NOW()`.
3. O gateway WSS fecha o socket ativo imediatamente com código `4001` (`DEVICE_REVOKED`), e o daemon encerra o loop de reconexão automática.

### 2.3 Restauração de Arquivos (Snapshot ou Quarentena)
- **Sobrescrita indevida:** em `/audit` ou `/tasks/[id]`, clique em **Rollback** na linha correspondente. Se o arquivo tiver sido alterado após a ação do agente (`409 Conflict`), valide o hash SHA-256 atual antes de marcar a sobrescrita forçada.
- **Exclusão acidental:** acesse `/quarantine` (retenção de 30 dias no Cloudflare R2) e clique em **Restaurar**.

## 3. Rotação de Segredos e Chaves
1. **Chaves de Provedores LLM (`agent_credentials`):** insira a nova chave em `/agents` (`POST /api/v1/agents/:id/credentials`). A credencial anterior é revogada automaticamente (`revoked_at = NOW()`).
2. **`CSRF_SECRET` / `CRON_SECRET` / `AUTH_SECRET`:** atualize as variáveis no painel da Vercel e reinicie os deployments.
3. **`ENCRYPTION_MASTER_KEY`:** nunca substitua sem executar previamente script de re-criptografia envelope (`SecretBox`) nas tabelas `agent_credentials`, `oauth_connections` e `devices`.
