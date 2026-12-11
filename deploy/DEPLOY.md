# Hosting Oru for judges

Two free pieces:

| Piece | Where | Why there |
|---|---|---|
| Web app (Next.js) + database | Vercel Hobby + Neon free | Pages and API routes run fine serverless |
| Agency Fiber node + payout ticker | Free Linux VM (Oracle Always Free AMD micro or Google Cloud e2-micro) | `fnn` is a long-running process with a websocket; Vercel cannot run it, and Vercel Hobby cron runs only once a day |

Vercel has no background loop, so the VM calls `GET /api/cron/payouts` every 15 s
(`Authorization: Bearer $CRON_SECRET`). The node RPC is reachable only through Caddy at
`https://<host>/rpc` with `Authorization: Bearer $RPC_TOKEN`; the websocket is at `wss://<host>`.

## 1. Secrets

```bash
openssl rand -hex 32   # CRON_SECRET
openssl rand -hex 32   # RPC_TOKEN (FNN_RPC_TOKEN on Vercel). Anyone with it can spend the agency's testnet funds.
```

## 2. VM

1. Create an Ubuntu 24.04 x86_64 VM. Open TCP 22, 80 and 443 in the cloud firewall.
2. Stop the node on the old machine. Then on the VM:

```bash
git clone -b feat/oru-mvp https://github.com/Obiajulu-gif/oru ~/oru
rsync -a old-machine:~/oru-node/agency/ ~/oru-node/agency/     # keeps keys and channels
APP_URL=https://<vercel-domain> CRON_SECRET=... RPC_TOKEN=... bash ~/oru/deploy/server-setup.sh
```

The script prints the host, for example `203-0-113-7.sslip.io`.

## 3. Database

Create a Neon project (free). Then, from a checkout:

```bash
DATABASE_URL=postgres://... npx drizzle-kit migrate
DATABASE_URL=postgres://... npx tsx scripts/seed.ts     # prints the invite codes
```

## 4. Vercel

Import the GitHub repo, then set these environment variables:

| Name | Value |
|---|---|
| `DATABASE_URL` | Neon connection string |
| `FNN_RPC_URL` | `https://<host>/rpc` |
| `FNN_RPC_TOKEN` | `RPC_TOKEN` |
| `CRON_SECRET` | `CRON_SECRET` |
| `ORU_UDT_CODE_HASH` / `NEXT_PUBLIC_ORU_UDT_CODE_HASH` | `0x25c29dc317811a6f6f3985a7a9ebc4838bd388d19d0feeecf0bcd60f6c0975bb` |
| `ORU_UDT_ARGS` / `NEXT_PUBLIC_ORU_UDT_ARGS` | `0xdff7d3796f42fa047d2edbac12b91a05e4e5ea7bc5c1b8083be2b5275a0387a8` |
| `ORU_UDT_UNITS_PER_CENT` | `1` |
| `NEXT_PUBLIC_AGENCY_WSS` | `/dns4/<host>/tcp/443/wss/p2p/<peer id>` |
| `NEXT_PUBLIC_AGENCY_PUBKEY` | agency node pubkey (`node_info`) |

`NEXT_PUBLIC_*` values are built into the page, so redeploy after changing them.
Add a second `*.vercel.app` domain to the project for workers: each origin keeps its own browser wallet,
so a client and a worker can be tried side by side in one browser.

## Check

- `curl https://<host>/rpc` without the token returns 401.
- `systemctl status oru-fnn oru-ticker caddy` on the VM.
- Log in as client and worker, approve a task, and watch the worker balance rise.
