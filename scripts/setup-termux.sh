#!/usr/bin/env bash
set -euo pipefail

echo "=== Multiagent Automator — Setup Local Agent (Android Termux) ==="

if ! command -v pkg >/dev/null 2>&1; then
  echo "Erro: este script deve ser executado dentro do ambiente Termux no Android." >&2
  exit 1
fi

pkg update -y
pkg install -y nodejs-lts git openssh termux-api

AGENT_DIR="${HOME}/automator-local-agent"
WORKSPACE_DIR="${HOME}/storage/shared/automator-workspace"

mkdir -p "${AGENT_DIR}" "${WORKSPACE_DIR}"

if [ ! -f "${AGENT_DIR}/.env" ]; then
  cat > "${AGENT_DIR}/.env" <<'EOF'
WSS_PUBLIC_URL="wss://wss.automator.example.com"
DEVICE_ID="cole-o-device-id-aqui"
DEVICE_TOKEN="cole-o-device-token-aqui"
DEVICE_SECRET="cole-o-device-secret-aqui"
LOCAL_AGENT_ALLOWED_ROOT="${HOME}/storage/shared/automator-workspace"
EOF
  chmod 600 "${AGENT_DIR}/.env"
  echo "Arquivo ${AGENT_DIR}/.env criado com permissão 600. Preencha as credenciais do pareamento."
fi

if command -v termux-wake-lock >/dev/null 2>&1; then
  termux-wake-lock || true
fi

echo "Setup concluído. Para iniciar o daemon:"
echo "  set -a && source ${AGENT_DIR}/.env && set +a && node dist/index.js"
