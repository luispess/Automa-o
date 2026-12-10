# Setup do Local Agent (`@automator/local-agent`)

O **Local Agent** conecta sua máquina local (Linux, macOS, Windows) ou celular Android (via Termux) ao Control Plane por meio de conexão **WSS TLS 1.3** autenticada por token único e assinatura HMAC-SHA256.

## 1. Pareamento no Painel Web
1. Acesse `/devices` no painel do Multiagent Automator.
2. Informe um nome identificador, a plataforma (`pc_linux`, `pc_macos`, `pc_windows` ou `android_termux`) e o diretório raiz permitido (`allowedRoot`).
3. Copie imediatamente `DEVICE_ID`, `DEVICE_TOKEN` e `DEVICE_SECRET` exibidos **uma única vez**.

## 2. Instalação no PC (Linux / macOS / Windows)
```bash
pnpm --filter @automator/local-agent build
export WSS_PUBLIC_URL="wss://wss.automator.example.com"
export DEVICE_ID="<uuid-do-device>"
export DEVICE_TOKEN="<token-gerado-no-pareamento>"
export DEVICE_SECRET="<secret-gerado-no-pareamento>"
export LOCAL_AGENT_ALLOWED_ROOT="/caminho/absoluto/do/workspace"
node packages/local-agent/dist/index.js
```

## 3. Instalação no Android (Termux)
1. Instale o **Termux** (via F-Droid ou GitHub Releases).
2. Execute `termux-setup-storage` para liberar acesso ao armazenamento compartilhado.
3. Rode o script de provisionamento:
   ```bash
   chmod +x scripts/setup-termux.sh
   ./scripts/setup-termux.sh
   ```
4. Edite `~/automator-local-agent/.env` com as credenciais geradas no passo 1 e inicie o agente.

## 4. Garantias de Segurança Local
- **Re-realpath obrigatório:** todo comando reavalia `fs.realpathSync` imediatamente antes de tocar no disco, bloqueando travessias (`..`) e symlinks que apontem para fora de `LOCAL_AGENT_ALLOWED_ROOT`.
- **Verificação TOCTOU:** antes de qualquer gravação ou exclusão, o hash SHA-256 atual do arquivo é recalculado e comparado com `expectedBeforeHash`.
- **Zero binários no WSS:** leituras e escritas usam exclusivamente streams HTTP contra presigned URLs temporárias do Cloudflare R2.
- **Revogação imediata:** ao clicar em **Revogar** no painel `/devices`, o gateway encerra o socket com código `4001` e o daemon interrompe tentativas de reconexão.
