#!/usr/bin/env bash
# Create an oUSD invoice on the agency node. Usage: new-invoice.sh <amountCents> [description]
# Prints the invoice string.
set -euo pipefail
AMT=$(printf '0x%x' "$1")
DESC=${2:-oru invoice}
P=0x$(openssl rand -hex 32)
PARAMS=$(cat <<EOF
[{"amount":"$AMT","currency":"Fibt","description":"$DESC","payment_preimage":"$P","expiry":"0xe10",
  "udt_type_script":{"code_hash":"0x25c29dc317811a6f6f3985a7a9ebc4838bd388d19d0feeecf0bcd60f6c0975bb","hash_type":"type","args":"0xdff7d3796f42fa047d2edbac12b91a05e4e5ea7bc5c1b8083be2b5275a0387a8"}}]
EOF
)
bash "$(dirname "$0")/rpc.sh" new_invoice "$PARAMS" | grep -oE '"invoice_address":"[^"]+"|"error":\{.*\}'
