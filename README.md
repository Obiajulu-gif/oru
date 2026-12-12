# Oru

Per-task payroll for micro-workers, paid over the Nervos Fiber Network.

An agency runs projects for clients. Workers do small tasks (label photos, transcribe a clip).
When the client approves a task, the worker is paid in seconds over a Fiber channel, not at the
end of the month. The agency keeps a set cut of each payment.

## Live demo (CKB testnet)

| Role | URL |
| --- | --- |
| Client and agency | https://oru-fiber.vercel.app |
| Worker | https://oru-fiber-worker.vercel.app |

The worker site is the same app on a second address, so one browser can hold a client wallet and
a worker wallet at the same time (wallet keys are stored per site).

Invite codes for judges are in the hackathon submission, not in this repo.
Every code gets one free claim of test funds.

The agency's Fiber node runs on the team's machine. If the wallet says
"Can't reach the agency node", the node is offline; the rest of the site still works.

## How to test

Use a desktop browser. Each step takes a few seconds unless stated.

1. **Client.** Open the client URL, log in with the client code, and click
   **I understand, start my wallet**. Wait for **Connected to agency**.
2. Click **Get test funds** (1000 test CKB and 20.00 oUSD). Wait about one minute.
   If it says to try again, another claim is still settling; wait a minute and click again.
3. Click **Add budget** with 10.00. This opens a Fiber channel from your wallet to the agency
   and takes 1 to 2 minutes on testnet. The budget then shows **$10.00**.
4. **Worker.** In a second tab, open the worker URL and log in with the worker code.
   Start the wallet and click **Get test funds** (1000 test CKB). Wait about one minute.
5. **Agency.** In a third tab, open the client URL in a private window (or sign out first)
   and log in with the agency code. Under **Worker payout channels**, find your worker and click
   **Open channel**. This takes about a minute.
6. **Worker.** Open a task, write an answer, and click **Submit work**.
7. **Client.** Click **Refresh**, then **Approve and pay $0.50**.
8. **Worker.** Keep the worker tab open (reloading it restarts the wallet). **Earned so far** goes up
   by $0.45 within seconds.
   The agency keeps $0.05 (10%).

## How it uses Fiber

- Each client and worker gets a Fiber node in the browser (`@nervosnetwork/fiber-js`, WASM).
  Keys never leave the browser.
- The agency runs `fnn` v0.11.0-rc2 on CKB testnet.
- Money is **oUSD**, a test xUDT stablecoin minted for this demo, so prices stay in dollars.
- The client locks budget by opening a channel to the agency. Approving a task sends the full
  price to the agency over that channel; the agency then pays the worker the net amount over its
  channel to the worker. Both legs are Fiber payments with invoices and payment hashes.
- If the worker is offline, the payout waits and retries until their wallet is back.

## What works now

- Client, worker and agency roles with invite-code login.
- Browser Fiber wallets, test-fund faucet, budget channels, worker payout channels.
- Submit, approve, pay. Measured on the live site: 4.5 s and 18.7 s from the client's click to the worker's
  balance going up (two runs).
- Agency: projects, tasks, failed-payout retry, fronted work (agency pays before the client).
- Test log with transaction and payment hashes: [scripts/e2e-testnet.md](scripts/e2e-testnet.md).

## What comes next

- Cash out to Naira (the button is there; it says "coming soon").
- An always-on server for the agency node instead of a laptop.
- Mainnet with a real stablecoin through a Fiber LSP.
- Worker login without invite codes.

## Run it yourself

Needs Node 22, WSL (or Linux) for the Fiber node, and a Postgres database (Neon works).

```bash
npm install
npm test                                    # 69 tests
bash scripts/node/setup-agency-node.sh      # in WSL: downloads fnn, makes keys
```

Hosting: [deploy/DEPLOY.md](deploy/DEPLOY.md). The app runs on Vercel and talks to the node
through `scripts/node/gateway.mjs` and a Cloudflare tunnel (`scripts/node/run-laptop-agency.sh`).
