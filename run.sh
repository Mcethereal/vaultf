#!/usr/bin/env bash
# VaultF dev launcher — Mac / Linux
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

echo "Starting VaultF..."

# Kill anything already on these ports
kill_port() {
  local port=$1
  local pid
  pid=$(lsof -ti tcp:"$port" 2>/dev/null || true)
  [ -n "$pid" ] && kill -9 "$pid" 2>/dev/null || true
}

kill_port 4737
kill_port 4738

# Create logs dir if missing
mkdir -p logs

# Start API server
npx tsx src/server/index.ts > logs/server.log 2>&1 &
API_PID=$!

# Wait for API to be ready
printf "Waiting for API server..."
for i in $(seq 1 30); do
  if curl -s http://127.0.0.1:4737/api/status > /dev/null 2>&1; then
    echo " ready."
    break
  fi
  printf "."
  sleep 1
done

# Start UI
npx vite --force --port 4738 --host 127.0.0.1 > logs/ui.log 2>&1 &
UI_PID=$!

# Wait for UI to be ready
printf "Waiting for UI..."
for i in $(seq 1 30); do
  if curl -s http://127.0.0.1:4738 > /dev/null 2>&1; then
    echo " ready."
    break
  fi
  printf "."
  sleep 1
done

echo ""
echo "============================================"
echo "  VaultF is running"
echo "  Open: http://127.0.0.1:4738"
echo "============================================"
echo ""

# Open browser
if command -v xdg-open &>/dev/null; then
  xdg-open http://127.0.0.1:4738
elif command -v open &>/dev/null; then
  open http://127.0.0.1:4738
fi

# Wait for Ctrl+C
trap "kill $API_PID $UI_PID 2>/dev/null; echo 'VaultF stopped.'" EXIT
wait $API_PID $UI_PID
