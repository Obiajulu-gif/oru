#!/usr/bin/env bash
# Runs the Oru agency Fiber node in the foreground. RPC stays on 127.0.0.1:8227.
set -euo pipefail
B="$HOME/oru-node/agency"
export FIBER_SECRET_KEY_PASSWORD="$(cat "$B/.pw")"
export RUST_LOG="${RUST_LOG:-info}"
exec "$HOME/oru-node/fnn" -c "$B/config.yml" -d "$B"
