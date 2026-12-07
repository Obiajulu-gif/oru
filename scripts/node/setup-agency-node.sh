#!/usr/bin/env bash
# Sets up the Oru agency Fiber node (fnn v0.11.0-rc2, testnet) under ~/oru-node in WSL.
# Safe to re-run: keeps existing keys.
set -euo pipefail
VER=v0.11.0-rc2
ROOT="$HOME/oru-node"
B="$ROOT/agency"
mkdir -p "$ROOT/dl" "$B/ckb"
cd "$ROOT/dl"
if [ ! -x fnn ]; then
  curl -sSLO "https://github.com/nervosnetwork/fiber/releases/download/$VER/fnn_${VER}-x86_64-linux-portable.tar.gz"
  tar xzf "fnn_${VER}-x86_64-linux-portable.tar.gz"
fi
cp fnn fnn-cli "$ROOT/"
[ -f "$B/ckb/key" ] || openssl rand -hex 32 > "$B/ckb/key"
[ -f "$B/.pw" ] || openssl rand -hex 16 > "$B/.pw"
chmod 600 "$B/ckb/key" "$B/.pw"
# Private node: no announce. Extra websocket listener on 8229 for browser (fiber-js) peers,
# exposed to the internet as wss:// through a Cloudflare tunnel.
sed -e 's|announce_listening_addr: true|announce_listening_addr: false|' \
    -e 's|^  listening_addr: "/ip4/0.0.0.0/tcp/8228"|  listening_addr: "/ip4/0.0.0.0/tcp/8228"\n  listening_addrs:\n    - "/ip4/0.0.0.0/tcp/8229/ws"|' \
    config/testnet/config.yml > "$B/config.yml"
grep -n -A3 'listening_addr' "$B/config.yml" | head -8
echo "ready: $B"
