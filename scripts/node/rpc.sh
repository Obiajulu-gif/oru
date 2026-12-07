#!/usr/bin/env bash
# Call the local agency node RPC. Usage: rpc.sh <method> [params-json-array]
# Example: rpc.sh list_channels '[{"include_closed":true}]'
set -euo pipefail
curl -s -X POST -H "content-type: application/json" \
  -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"$1\",\"params\":${2:-[]}}" \
  http://127.0.0.1:8227
echo
