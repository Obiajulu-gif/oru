#!/usr/bin/env bash
# Runs the agency side on a laptop for the hosted app (Vercel): Fiber node, gateway, quick tunnel.
# Needs ~/oru-node/gateway.env with APP_URL, CRON_SECRET, RPC_TOKEN. Logs in ~/oru-node/*.log.
# Stop with Ctrl+C: everything started here stops with it. If any one part dies, the script
# exits (stopping the rest) so keep-agency-up.sh can start all three again.
set -uo pipefail
cd "$(dirname "$0")/../.."
export NVM_DIR="$HOME/.nvm"; . "$NVM_DIR/nvm.sh"; nvm use 22 >/dev/null
set -a; . "$HOME/oru-node/gateway.env"; set +a
trap 'kill 0' EXIT
bash scripts/node/run-agency-node.sh > "$HOME/oru-node/fnn.log" 2>&1 &
until curl -s -m 2 -o /dev/null -X POST -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"node_info","params":[{}]}' http://127.0.0.1:8227; do sleep 2; done
echo "node up"
node scripts/node/gateway.mjs &
bash scripts/node/tunnel.sh 8230 "$HOME/oru-node/gw-tunnel.host" &
wait -n
echo "$(date -u +%FT%TZ) a part stopped, shutting down the rest"
