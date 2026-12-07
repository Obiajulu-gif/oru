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
# Whitelist oUSD (Oru test xUDT, minted by scripts/node/mint-ousd.mjs). auto_accept 1000 = 10.00 oUSD.
sed -i 's|^  udt_whitelist:|  udt_whitelist:\
    - name: oUSD\
      script:\
        code_hash: 0x25c29dc317811a6f6f3985a7a9ebc4838bd388d19d0feeecf0bcd60f6c0975bb\
        hash_type: type\
        args: 0xdff7d3796f42fa047d2edbac12b91a05e4e5ea7bc5c1b8083be2b5275a0387a8\
      cell_deps:\
        - cell_dep:\
            out_point:\
              tx_hash: 0xbf6fb538763efec2a70a6a3dcb7242787087e1030c4e7d86585bc63a9d337f5f\
              index: 0x0\
            dep_type: code\
      auto_accept_amount: 1000|' "$B/config.yml"
grep -n -A3 'listening_addr' "$B/config.yml" | head -8
echo "ready: $B"
