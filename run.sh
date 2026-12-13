#!/usr/bin/env bash
# VaultF launcher - Mac / Linux
# One address for everything: http://127.0.0.1:4737 serves the UI, the API and
# the MCP endpoint. This builds the UI and the MCP bridge, then starts the server.
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"
PORT=4737
URL="http://127.0.0.1:$PORT"

echo "Starting VaultF..."

kill_port() {
  local pid
  pid=$(lsof -ti tcp:"$1" 2>/dev/null || true)
  [ -n "$pid" ] && kill -9 $pid 2>/dev/null || true
}

kill_port "$PORT"
kill_port 4738   # old dev UI server, no longer used

mkdir -p logs

printf "Building (server, MCP bridge and UI)..."
if npm run build > logs/build.log 2>&1; then echo " done."; else
  echo " failed, see logs/build.log."
  [ -f dist/ui/index.html ] || exit 1
  echo "Using the last good build."
fi

npx tsx src/server/index.ts > logs/server.log 2>&1 &
API_PID=$!

printf "Waiting for VaultF..."
for i in $(seq 1 30); do
  if curl -s "$URL/api/status" > /dev/null 2>&1; then echo " ready."; break; fi
  printf "."
  sleep 1
done

echo ""
echo "============================================"
echo "  VaultF is running"
echo "  Open: $URL"
echo "  (UI, API and MCP all live at this address)"
echo "  The vault starts locked: unlock it in the"
echo "  browser before agents connect."
echo "============================================"
echo ""

if command -v xdg-open &>/dev/null; then xdg-open "$URL"
elif command -v open &>/dev/null; then open "$URL"
fi

trap "kill $API_PID 2>/dev/null; echo 'VaultF stopped.'" EXIT
wait $API_PID
