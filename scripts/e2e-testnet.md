# Testnet end-to-end check (laptop host)

Run this before a demo or after any change to payments. It uses real CKB testnet and the agency Fiber node.

## 1. Start everything (WSL, distro "Ubuntu")

1. Agency node: `bash scripts/node/run-agency-node.sh`
2. Node tunnel: `bash scripts/node/tunnel.sh 8229 ~/oru-node/node-tunnel.host`
3. App (from the WSL checkout `~/oru-app`): `bash scripts/node/run-app.sh`
   - Empty database: stop the app, run `ORU_LOCAL_DB=1 npx tsx scripts/seed.ts`, start the app again. Note the invite codes.
4. App tunnel for the client: `bash scripts/node/tunnel.sh 3000 ~/oru-node/app-tunnel.host`
5. Second app tunnel for the worker: `bash scripts/node/tunnel.sh 3000 ~/oru-node/app2-tunnel.host`
   (A different host gives the worker its own cookie and wallet in the same browser.)

If the node tunnel restarts, its host changes: rerun `run-app.sh` so the browser wallets get the new address.

## 2. Safety checks

- [ ] `ss -ltnp` shows `127.0.0.1:8227` (node RPC) and `127.0.0.1:3000` (app). Only 8228/8229 listen on all addresses.
- [ ] `/client` and `/worker` through the tunnel return `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`.
- [ ] An API call without a login cookie returns 401.

## 3. Payment flow

Use Chrome or Edge. Client on tunnel 1, worker on tunnel 2.

1. [ ] Client logs in, accepts the key warning, sees "Wallet: connected" and a wallet address.
2. [ ] Fund the client address: `ORU_SENDER_KEY=<issuer key> node scripts/node/send-ckb.mjs <address> 1000`, wait for commit, then `ORU_ISSUER_KEY=<issuer key> node scripts/node/mint-ousd.mjs 2000 <address>`.
3. [ ] Client enters at least $10.00 and clicks "Fund budget". "Channel opening…" shows; budget appears after 1–2 minutes.
4. [ ] Worker logs in, wallet connects, tasks show "Budget locked ✓".
5. [ ] Send the worker 1000 CKB reserve (send-ckb.mjs). Agency clicks "Open payout channel" for the worker (or POST `/api/agency/participants/<id>/channel` `{cents:2000}`). Wait for ChannelReady.
6. [ ] Worker submits a task. Worker stays on the `/worker` page.
7. [ ] Client clicks Approve. Worker balance rises within 10 seconds. Record the time.
8. [ ] Agency view: paid and margin match (price 0.50, worker 0.45, margin 0.05 per task at 10%).
9. [ ] Offline worker: worker closes the tab. Worker submits another task first (or from another tab, then closes it). Client approves: state shows "queued". Worker opens `/worker` again: paid within about 15 seconds after "Wallet: connected" shows (wallet start takes 30–45 s; then invoice on the next 5s tick, payout runner every 10s).
10. [ ] Record payment hashes from `/api/worker/balance` in the run log below.

## Run log

| Date | Step | Result | Payment hash |
|------|------|--------|--------------|
| 2026-12-07 | Safety checks (RPC and app on 127.0.0.1, COOP/COEP via tunnel, 401 without cookie) | pass | |
| 2026-12-07 | Client budget channel 15.00 oUSD via public URL | ready in about 1 min | |
| 2026-12-07 | Agency payout channel 20.00 oUSD to worker | ready in about 2 min | |
| 2026-12-07 | Approve with worker online: click to paid | 4.2 s, worker +0.45, margin 0.05 | 0xd4bb8e5f8f447b349a5465891faa53b9d139365a129c25099c79529e9f0bb0a7 |
| 2026-12-07 | Approve with worker offline: queued, then worker reopens `/worker` | paid 48 s after reopen (wallet start about 40 s) | 0x09b50cb30f60c5e2e4d77a19a5a9332d58cdddef019ba1917331dccc8863cc2e |
| 2026-12-07 | After final-review fixes (4277b18): worker invoice passes amount/asset/payee check; click to paid | 11.7 s, worker +0.45, margin 0.05 | 0x58a775e4d9d92d7c1170efc9ff103d7a459bf0ebd6c8d35599b315bb30393c2a |
| 2026-12-09 | Restart on 1174582. Quick tunnels died after a network drop ("Unauthorized: Tunnel not found"); restarted tunnels, rebuilt app | pass after restart | |
| 2026-12-09 | Fresh client and worker wallets (new origins), funded 1000 CKB each + 20.00 oUSD to client | committed | |
| 2026-12-09 | Client budget channel 15.00 oUSD | ready in about 1 min | |
| 2026-12-09 | Agency payout channel 20.00 oUSD to worker | first try failed ("capacity not enough", cells busy with client channel); retry ready in about 4 min | |
| 2026-12-09 | Approve, worker tab in background: queued, paid once the tab was in front | 33.8 s, worker +0.45 | 0x11f03a1831c41fd637425a3bec3caa92aa48ad60073490afe3a0299f8ee3eecb |
| 2026-12-09 | Approve, worker tab in front: click to paid | 14.0 s, worker +0.45, margin 0.05 per task | 0x6b474d630b25381464b9984ce49c93b3855215ed4f4dfa0abae21c4248bfc7a2 |
| 2026-12-12 | Hosted: app on Vercel (oru-fiber.vercel.app, worker on oru-fiber-worker.vercel.app), Neon DB, node on laptop behind gateway + quick tunnel | site reads node address at runtime | |
| 2026-12-12 | Hosted: client budget channel 10.00 oUSD, agency channel 20.00 oUSD to worker | ready in about 1 min each | |
| 2026-12-12 | Hosted: approve with worker online, click to paid | 4.5 s, worker +0.45 | 0x29d23671d80c9bae0164e2f8ba6f7474ba70435bc1c405245f765216fab93e12 |
| 2026-12-12 | Demo recording (Playwright, Chrome, one browser per wallet): faucet, budget, agency channel, task, approve | worker paid 18.7 s after approve | |
| 2026-12-12 | Found: two channel opens at once against the agency's single CKB/oUSD cells fail ("capacity not enough"); gave the agency 15 more cells | parallel judges ok | 0x37f9313a67db2a897d2685f94d4a955771f20f97798ccb897c2a35362ca02a3a |
