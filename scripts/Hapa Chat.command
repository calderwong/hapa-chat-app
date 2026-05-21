#!/bin/zsh
set -euo pipefail

APP_DIR="/Users/calderwong/Desktop/hapa-chat-app"
LOG_DIR="$HOME/.hapa-chat-app/logs"
mkdir -p "$LOG_DIR"
LOG_FILE="$LOG_DIR/desktop-launcher.log"

{
  echo "==== Hapa Chat launch $(date) ===="
  cd "$APP_DIR"

  if ! command -v npm >/dev/null 2>&1; then
    echo "ERROR: npm was not found on PATH. Install Node.js/npm, then run this launcher again."
    read -r "?Press Enter to close..."
    exit 1
  fi

  if [ ! -d node_modules ]; then
    echo "Installing dependencies because node_modules is missing..."
    npm install
  fi

  export HAPA_CHAT_STORE="${HAPA_CHAT_STORE:-sqlite}"
  # Default to real Hermes profiles. Set HAPA_CHAT_MOCK_AGENTS=1 before launching only for deterministic test/demo mode.
  export HAPA_CHAT_MOCK_AGENTS="${HAPA_CHAT_MOCK_AGENTS:-0}"

  echo "Project: $APP_DIR"
  echo "Data dir: ${HAPA_CHAT_DATA_DIR:-$HOME/.hapa-chat-app}"
  echo "Store: $HAPA_CHAT_STORE"
  echo "Mock agents: $HAPA_CHAT_MOCK_AGENTS"
  echo "Launching Electron app..."

  npm start
} 2>&1 | tee -a "$LOG_FILE"

echo ""
echo "Hapa Chat exited. Log: $LOG_FILE"
read -r "?Press Enter to close..."
