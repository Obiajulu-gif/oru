#!/usr/bin/env bash
# Builds and starts the Oru web app on 127.0.0.1:3000 (laptop host, inside WSL).
# Usage, from a checkout inside WSL: bash scripts/node/run-app.sh
# Needs, already running:
#   1. the agency node:          bash scripts/node/run-agency-node.sh
#   2. its websocket tunnel:     bash scripts/node/tunnel.sh 8229 ~/oru-node/node-tunnel.host
# Then expose the app with:      bash scripts/node/tunnel.sh 3000 ~/oru-node/app-tunnel.host
# First run on an empty database: ORU_LOCAL_DB=1 npx tsx scripts/seed.ts (with the app stopped).
# The browser wallet reads the node address at build time, so rerun this script after the node tunnel changes.
set -euo pipefail
cd "$(dirname "$0")/../.."

export NVM_DIR="$HOME/.nvm"
. "$NVM_DIR/nvm.sh"
nvm use 22 >/dev/null

NODE_HOST=$(cat "$HOME/oru-node/node-tunnel.host")
INFO=$(bash scripts/node/rpc.sh node_info)
PUBKEY=$(echo "$INFO" | grep -o '"pubkey":"0[23][0-9a-f]\{64\}"' | head -1 | cut -d'"' -f4)
# Peer id = base58(0x1220 || sha256(compressed pubkey)), the tentacle/libp2p sha256 multihash.
PEER_ID=$([ -n "$PUBKEY" ] && node -e '
const h = require("crypto").createHash("sha256").update(Buffer.from(process.argv[1], "hex")).digest();
const A = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
let n = BigInt("0x1220" + h.toString("hex")), s = "";
while (n > 0n) { s = A[Number(n % 58n)] + s; n /= 58n; }
console.log(s);' "$PUBKEY")
[ -n "$PUBKEY" ] && [ -n "$PEER_ID" ] || { echo "agency node not reachable on 127.0.0.1:8227"; exit 1; }

cat > .env.production.local <<EOF
ORU_LOCAL_DB=1
FNN_RPC_URL=http://127.0.0.1:8227
ORU_UDT_CODE_HASH=${ORU_UDT_CODE_HASH:-0x25c29dc317811a6f6f3985a7a9ebc4838bd388d19d0feeecf0bcd60f6c0975bb}
ORU_UDT_ARGS=${ORU_UDT_ARGS:-0xdff7d3796f42fa047d2edbac12b91a05e4e5ea7bc5c1b8083be2b5275a0387a8}
ORU_UDT_UNITS_PER_CENT=1
NEXT_PUBLIC_AGENCY_WSS=/dns4/$NODE_HOST/tcp/443/wss/p2p/$PEER_ID
NEXT_PUBLIC_AGENCY_PUBKEY=$PUBKEY
EOF
echo "agency node: $PUBKEY via $NODE_HOST"

[ -d node_modules ] || npm ci
npx next build
exec npx next start -H 127.0.0.1 -p 3000
