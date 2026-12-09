#!/usr/bin/env bash
# Opens a Cloudflare quick tunnel to a local port and writes the public host name to a file.
# Usage: bash scripts/node/tunnel.sh <localPort> <hostFile>
#   Agency node websocket: bash scripts/node/tunnel.sh 8229 ~/oru-node/node-tunnel.host
#   Oru web app:           bash scripts/node/tunnel.sh 3000 ~/oru-node/app-tunnel.host
# The host changes every time the tunnel restarts. Restart run-app.sh after the node tunnel changes.
set -euo pipefail
PORT="$1"
OUT="$2"
LOG="${OUT%.host}.log"
: > "$LOG"
"$HOME/oru-node/cloudflared" tunnel --no-autoupdate --url "http://localhost:$PORT" >"$LOG" 2>&1 &
PID=$!
trap 'kill $PID 2>/dev/null' EXIT
HOST=""
for _ in $(seq 60); do
  HOST=$(grep -ao 'https://[a-z0-9-]*\.trycloudflare\.com' "$LOG" | head -1 || true)
  [ -n "$HOST" ] && break
  sleep 1
done
[ -n "$HOST" ] || { echo "no tunnel URL after 60s, see $LOG"; exit 1; }
echo "${HOST#https://}" > "$OUT"
echo "tunnel localhost:$PORT -> $HOST"
wait "$PID"
