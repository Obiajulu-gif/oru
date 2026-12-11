#!/usr/bin/env bash
# Sets up the Oru agency server on a fresh Ubuntu 22.04/24.04 VM (x86_64, 1 GB RAM is enough).
# Runs: the agency Fiber node (fnn), Caddy for HTTPS, and a ticker that calls the app's payout sweep.
#
# Usage, as the login user (needs sudo), from a clone of the repo:
#   APP_URL=https://oru.vercel.app CRON_SECRET=... RPC_TOKEN=... bash deploy/server-setup.sh
# Optional: HOST=node.example.com (default: <public-ip>.sslip.io, a free DNS name for the IP).
#
# Before the first start, copy the node data from the old machine (same keys and channels):
#   rsync -a old:~/oru-node/agency/ ~/oru-node/agency/
# Never run the same node data on two machines at once.
set -euo pipefail
: "${APP_URL:?set APP_URL}" "${CRON_SECRET:?set CRON_SECRET}" "${RPC_TOKEN:?set RPC_TOKEN}"
REPO="$(cd "$(dirname "$0")/.." && pwd)"
IP=$(curl -fsS https://api.ipify.org)
HOST="${HOST:-${IP//./-}.sslip.io}"

# 1. Fiber node binary and config (keeps existing keys).
sudo apt-get update -qq && sudo apt-get install -y -qq curl openssl rsync debian-keyring debian-archive-keyring apt-transport-https gnupg
bash "$REPO/scripts/node/setup-agency-node.sh"

# 2. Caddy: HTTPS on 443. /rpc (with token) goes to the node RPC, everything else to the node websocket.
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  sudo apt-get update -qq && sudo apt-get install -y -qq caddy
fi
sudo tee /etc/caddy/Caddyfile >/dev/null <<CADDY
$HOST {
	handle /rpc {
		@ok header Authorization "Bearer $RPC_TOKEN"
		handle @ok {
			rewrite * /
			reverse_proxy 127.0.0.1:8227
		}
		respond 401
	}
	handle {
		reverse_proxy 127.0.0.1:8229
	}
}
CADDY
sudo systemctl reload caddy || sudo systemctl restart caddy

# 3. systemd: node and payout ticker restart on crash and on reboot.
sudo mkdir -p /etc/oru
printf 'APP_URL=%s\nCRON_SECRET=%s\n' "$APP_URL" "$CRON_SECRET" | sudo tee /etc/oru/ticker.env >/dev/null
sudo chmod 600 /etc/oru/ticker.env
sudo tee /etc/systemd/system/oru-fnn.service >/dev/null <<UNIT
[Unit]
Description=Oru agency Fiber node
After=network-online.target
Wants=network-online.target
[Service]
User=$USER
ExecStart=/usr/bin/env bash $REPO/scripts/node/run-agency-node.sh
Restart=always
RestartSec=5
[Install]
WantedBy=multi-user.target
UNIT
sudo tee /etc/systemd/system/oru-ticker.service >/dev/null <<'UNIT'
[Unit]
Description=Oru payout sweep (calls the app every 15 s)
After=network-online.target
[Service]
EnvironmentFile=/etc/oru/ticker.env
ExecStart=/bin/bash -c 'while true; do curl -fsS -m 70 -o /dev/null -H "Authorization: Bearer $CRON_SECRET" "$APP_URL/api/cron/payouts" || true; sleep 15; done'
Restart=always
[Install]
WantedBy=multi-user.target
UNIT
sudo systemctl daemon-reload
sudo systemctl enable --now oru-fnn oru-ticker

# 4. Firewall: some cloud images (Oracle) block 80/443 in iptables as well as in the cloud console.
if sudo iptables -S INPUT 2>/dev/null | grep -q REJECT; then
  sudo iptables -I INPUT -p tcp -m multiport --dports 80,443 -j ACCEPT 2>/dev/null || { sudo iptables -I INPUT -p tcp --dport 80 -j ACCEPT; sudo iptables -I INPUT -p tcp --dport 443 -j ACCEPT; }
  command -v netfilter-persistent >/dev/null && sudo netfilter-persistent save || true
fi

echo
echo "Node websocket: wss://$HOST   RPC for Vercel: FNN_RPC_URL=https://$HOST/rpc"
echo "Check: systemctl status oru-fnn oru-ticker caddy"
