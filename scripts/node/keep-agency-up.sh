#!/usr/bin/env bash
# Keeps the agency side (node, gateway, tunnel) running until a stop date, restarting it if it dies.
# Started at Windows logon by scripts/windows/oru-agency.vbs. Log: ~/oru-node/keeper.log
# Usage: bash scripts/node/keep-agency-up.sh [stopDate YYYYMMDD, default 20270111 = runs through 10 Jan 2027]
set -uo pipefail
STOP="${1:-20270111}"
DIR="$(cd "$(dirname "$0")" && pwd)"
LOG="$HOME/oru-node/keeper.log"
exec 9>"$HOME/oru-node/keeper.lock"
flock -n 9 || { echo "$(date -u +%FT%TZ) keeper already running" >> "$LOG"; exit 0; }
while [ "$(date -u +%Y%m%d)" -lt "$STOP" ]; do
  # Clear leftovers from a crash or a manual run, so only one copy of each part runs.
  pkill -f "oru-node/fnn -c" ; pkill -f "scripts/node/gateway.mjs" ; pkill -f "oru-node/cloudflared tunnel"
  sleep 2
  echo "$(date -u +%FT%TZ) starting agency side" >> "$LOG"
  # Own session: run-laptop-agency.sh stops its whole process group on exit, which must not include this loop.
  setsid -w bash "$DIR/run-laptop-agency.sh" >> "$LOG" 2>&1
  echo "$(date -u +%FT%TZ) agency side stopped, restarting in 15 s" >> "$LOG"
  sleep 15
done
echo "$(date -u +%FT%TZ) stop date $STOP reached, not restarting" >> "$LOG"
