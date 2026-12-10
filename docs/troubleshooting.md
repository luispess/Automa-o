# Guia de Troubleshooting — Multiagent Automator

Referência rápida de diagnóstico (**Sintoma -> Causa -> Resolução**) para incidentes operacionais.

---

## 1. "Task stuck em running"

* **Sintoma:** Uma task permanece com status `running` por vários minutos sem progresso nem novas entradas em `audit_log`.
* **Causa:**
  1. O worker que processava o job sofreu OOM ou reinício no Fly.io antes de atualizar o status final; ou
  2. O provedor LLM ou Local Agent ficou pendente além do tempo esperado sem acionar timeout.
* **Resolução:**
  1. Verifique os logs do worker (`fly logs -a automator-worker`).
  2. Se o processo reiniciou, acione o **Kill Switch** para aquela task ou atualize o registro órfão e execute o `OrphanLockSweeper` para liberar os locks presos pela task interrompida.
  3. Re-enfileire a task após confirmar que o `StartupReconciler` concluiu a verificação de boot.

---

## 2. "Rollback retornando 409"

* **Sintoma:** Ao tentar restaurar um snapshot via UI (`RollbackModal`) ou endpoint `/api/v1/snapshots/:auditId/rollback`, a API retorna **HTTP 409 Conflict**.
* **Causa:** O hash SHA-256 atual do arquivo no destino difere do `after_hash` registrado no momento em que o agente concluiu a edição. Isso significa que o arquivo foi alterado manualmente ou por outra task depois da execução auditada.
* **Resolução:**
  1. Inspecione o diff atual do arquivo antes de sobrescrever alterações humanas recentes.
  2. Caso confirme que deseja descartar as alterações posteriores e voltar exatamente ao `before_hash`, confirme a ação **Forçar Sobrescrita (Overwrite)** no modal (enviando `{ "forceOverwrite": true }`).

---

## 3. "Kill Switch não abortou tudo"

* **Sintoma:** O botão Kill Switch foi acionado, mas algum processo filho ou agente local demorou a parar ou manteve um lock.
* **Causa:**
  1. Falha momentânea de conexão Pub/Sub com o Upstash Redis impediu a entrega imediata do broadcast `automator:kill-switch` a um worker secundário; ou
  2. O Local Agent estava temporariamente desconectado do WebSocket no instante do disparo.
* **Resolução:**
  1. Confirme no banco se todas as tasks do usuário foram marcadas como `cancelled` (`SELECT id, status FROM tasks WHERE status IN ('pending', 'running')`).
  2. Verifique se há processos filhos remanescentes no worker e reinicie a máquina se necessário (`fly machine restart`).
  3. Quando o Local Agent reconectar, o handshake inicial sincroniza o estado cancelado e aborta comandos pendentes.

---

## 4. "Skill não executa"

* **Sintoma:** O agente tenta invocar uma skill customizada, mas a execução falha imediatamente com `SKILL_NOT_APPROVED`, `ERR_INVALID_PARAMS` ou `ERR_SKILL_TIMEOUT`.
* **Causa:**
  1. **Pendente de aprovação:** A skill foi adicionada ou teve seu `manifest_hash` alterado e está com status `pending_approval` ou `deprecated`.
  2. **Parâmetros inválidos:** O payload enviado pelo modelo não atende ao `params_schema` do manifesto.
  3. **Timeout / Env:** A skill tentou ler `DATABASE_URL` (bloqueada pela whitelist de ambiente) ou ultrapassou `timeoutMs` (padrão 60s, máximo 300s) e recebeu `SIGKILL`.
* **Resolução:**
  1. Acesse `/skills`, revise o `manifest_hash` e aprove explicitamente a versão atual.
  2. Ajuste o `params_schema` ou o prompt do agente para fornecer os tipos esperados.
  3. Garanta que a skill utilize apenas os parâmetros recebidos via IPC (`execute`) e não dependa de variáveis de ambiente internas do host.

---

## 5. "Local Agent não conecta"

* **Sintoma:** O cliente local (PC ou Android/Termux) falha no handshake WebSocket ou desconecta repetidamente.
* **Causa:**
  1. Código de pareamento expirado (TTL de 10 minutos) ou já utilizado.
  2. Relógio do dispositivo local dessincronizado (NTP), invalidando a janela de timestamp da assinatura HMAC-SHA256.
  3. Caminho `--allowed-root` inexistente ou apontando para symlink fora do diretório real.
* **Resolução:**
  1. Gere um novo código de pareamento em `/devices`.
  2. Sincronize o relógio do sistema operacional (`timedatectl` no Linux ou ajuste automático de data/hora no Android).
  3. Verifique se o diretório passado em `--allowed-root` existe e possui permissões de leitura/escrita para o usuário do processo.

---

## 6. "Migrations falharam no meio"

* **Sintoma:** O comando `pnpm db:migrate:up` interrompeu por queda de rede ou permissão insuficiente no Neon.
* **Causa:** Falha transitória de conexão TLS durante a aplicação do DDL ou extensão `pgcrypto` não habilitada no banco de destino.
* **Resolução:**
  1. Como todas as instruções em `0001_initial.up.sql` utilizam `CREATE EXTENSION IF NOT EXISTS` e `CREATE TABLE IF NOT EXISTS`, a migration é **idempotente**: basta executar `pnpm db:migrate:up` novamente após restabelecer a conexão.
  2. Em ambiente de desenvolvimento/testes, caso precise recriar do zero, execute `pnpm db:migrate:down` seguido de `pnpm db:migrate:up` e valide se todas as **14 tabelas** estão presentes.
