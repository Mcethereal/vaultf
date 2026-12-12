#!/usr/bin/env bash
# VaultF first-time setup
set -e
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

BOLD='\033[1m'
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[0;33m'
RESET='\033[0m'

echo ""
echo -e " ${BOLD}===========================================${RESET}"
echo -e "   VaultF — First-time Setup"
echo -e " ${BOLD}===========================================${RESET}"
echo ""

# ── Check Node.js ─────────────────────────────────────────────────────────
if ! command -v node &>/dev/null; then
  echo -e " ${RED}[ERROR]${RESET} Node.js is not installed."
  echo "  Install from https://nodejs.org (v22 or later required)"
  exit 1
fi

NODE_MAJOR=$(node -e "console.log(process.version.split('.')[0].replace('v',''))")
if [ "$NODE_MAJOR" -lt 22 ]; then
  echo -e " ${RED}[ERROR]${RESET} Node.js v22+ required. You have: $(node --version)"
  echo "  Install from https://nodejs.org"
  exit 1
fi
echo -e " ${GREEN}[OK]${RESET} Node.js $(node --version)"

# ── Create .env if missing ────────────────────────────────────────────────
if [ ! -f ".env" ]; then
  cp .env.example .env
  echo -e " ${GREEN}[OK]${RESET} Created .env from .env.example"
else
  echo -e " ${GREEN}[OK]${RESET} .env already exists"
fi

# ── Install dependencies ──────────────────────────────────────────────────
echo ""
echo " Installing dependencies..."
echo " (first install compiles better-sqlite3 — may take 1-3 minutes)"
echo ""

npm install

echo ""
echo -e " ${GREEN}[OK]${RESET} Dependencies installed"

# ── Build MCP server ──────────────────────────────────────────────────────
echo ""
echo " Building MCP server for agent connections..."
npm run build:server && echo -e " ${GREEN}[OK]${RESET} MCP server built → dist/mcp/stdio.js" \
  || echo -e " ${YELLOW}[WARN]${RESET} Build failed — MCP stdio won't work until fixed."

# Make scripts executable
chmod +x run.sh setup.sh 2>/dev/null || true

# ── Done ──────────────────────────────────────────────────────────────────
echo ""
echo -e " ${BOLD}===========================================${RESET}"
echo -e "   Setup complete!"
echo -e " ${BOLD}===========================================${RESET}"
echo ""
echo "  Start VaultF:  ./run.sh"
echo "  Or manually:   npm run dev   (terminal 1)"
echo "                 npm run ui    (terminal 2)"
echo ""
echo "  On first launch, set your master passphrase"
echo "  and name your first profile."
echo ""

read -r -p " Start VaultF now? [Y/n]: " LAUNCH
case "$LAUNCH" in
  n|N|no|No|NO) echo "  Run ./run.sh when you're ready." ;;
  *) ./run.sh ;;
esac
