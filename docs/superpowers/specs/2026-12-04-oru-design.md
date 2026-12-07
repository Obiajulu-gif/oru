# Oru — design spec

Date: 4 Dec 2026
Hackathon: Show Me the Use Case: Fiber Network Product Hackathon (CKBoost). Build 4–18 Dec 2026. Submission closes Fri 18 Dec 23:59 UTC (Sat 00:59 WAT).
Status: approved in brainstorming, awaiting written-spec review.

## 1. Problem and users

Nigerian remote micro-workers (data annotators, AI trainers, transcribers, virtual assistants) do small tasks for foreign or local clients, usually through an agency or team lead. Today they are paid weekly or monthly in batches, by naira bank transfer or USDT. Per-task payment is uneconomical: a USDT transfer costs about $1, more than many tasks pay. Workers wait for money they have already earned, and agencies spend time on batch payouts.

The founder is the payer: they run a small team, pay workers by mixed naira transfer and crypto, and get paid by clients who approve the work. Client approval time varies from minutes to weeks.

Three roles:
- **Client**: pays for tasks and approves or rejects submitted work.
- **Agency** (the founder): assigns tasks, sets price and margin, pays workers.
- **Worker**: does tasks and gets paid.

Not for: large platforms with their own payment rails, workers who need naira today with no crypto step (served only once cash-out ships).

## 2. Value proposition

Client approves a task, the worker is paid in seconds. No weekly batch, no $1 fee on a $0.30 task.

## 3. Product scope (MVP)

### Client view
- Fund a task budget: opens an RUSD channel from the client's browser node to the agency node.
- See submitted tasks. Approve or reject each one.
- See remaining budget.

### Agency view
- Create projects: price per task, agency cut (percent), assigned workers, assigned client.
- Dashboard: locked budget per client, payouts sent, margin earned, failed or queued payouts.
- Fronted mode switch per client (for clients without a node, see 5.3).

### Worker view
- Join by invite link. App starts a browser Fiber node (Chromium).
- Task list with price and a "budget locked" badge when the client's channel covers the task.
- Submit work (text or file upload).
- Live balance that rises on each paid approval.
- Cash-out button (mocked, labelled as roadmap).

### Real on testnet
- Client funding channel, approve-to-pay, agency cut, fronted mode, queued payouts.

### Mocked and labelled in the submission
- Naira cash-out (roadmap: P2P off-ramp, for example integration with Twine).
- Task content (plain text or file upload, not a real annotation tool).
- Login (invite links and simple codes, no full auth).

### Out of scope
Disputes, ratings, mainnet, native mobile app, multi-agency marketplace.

## 4. Architecture

```
Client browser node --(channel, client funds)--> Agency fnn (VPS) --(channel, agency funds)--> Worker browser node
```

- Client channel = task budget. Only the client can spend it, so the agency never holds client funds.
- Worker channel is funded by the agency. The agency's outbound balance is the worker's inbound capacity, which removes the inbound-liquidity problem for receivers.
- Channels are direct. No public relay is needed. Browser nodes connect to the agency node over WSS.
- Asset: RUSD on testnet (Stable++ faucet), so amounts read as dollars.

### Components
1. **Web app**: Next.js, one app with three role views. Serves `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` so `@nervosnetwork/fiber-js` can use SharedArrayBuffer.
2. **Backend**: Next.js API routes with Postgres (Neon). Tables: `projects`, `tasks`, `submissions`, `payouts`, `participants`.
3. **Agency node**: fnn v0.10.1 on a VPS. JSON-RPC bound to localhost or private network, called only by the backend through `@ckb-ccc/fiber`. WSS listener behind TLS for browser peers.
4. **Client and worker nodes**: `fiber-js` in the browser. Keys stored in IndexedDB. App shows a key backup warning on first run.

### Changes on 7 Dec 2026 (from organiser guidance)
- Agency node is fnn **v0.11.0-rc2** (hosted LSP + hold invoices), not v0.10.1. Browser nodes must use a matching fiber-js.
- **RUSD is unavailable**: the Stable++ faucet is broken and organisers say it will not return. Oru deploys its own testnet xUDT "oUSD" (2 decimals, cents) with CCC and whitelists it on the agency node and browser nodes. Fallback: CKB, with the dollar value shown beside it.
- Host: the agency node runs on the founder's laptop (WSL). A Cloudflare tunnel exposes its websocket port as `wss://` for browser peers. Quick tunnels change URL on each restart; a named tunnel needs a Cloudflare account and a domain. The node is only reachable while the laptop is on, so the demo and judging windows need the laptop running.
- Offline worker: the agency node can act as the worker's hosted LSP and hold the payment until the worker reconnects (deadline set by the TLC expiry, about 160 minutes minimum on release builds). Longer gaps keep the existing `queued` path.

## 5. Flows

### 5.1 Fund budget
1. Client opens the project link, browser node starts, gets testnet CKB and RUSD from faucets (guided).
2. Client opens a channel to the agency node with the chosen RUSD amount.
3. Backend records the channel as the client's budget for the project.

### 5.2 Approve and pay (approach A)
1. Worker submits a task. Backend stores the submission as `submitted`.
2. Client clicks approve. Backend creates a payout with state `approved`.
3. Worker app creates an invoice for the net amount (task price minus agency cut) and sends it to the backend. If the worker is offline, the payout becomes `queued` (see 5.4).
4. Payment, one of two paths, decided by the day-1 spike:
   - **Path 1 (atomic)**: client node pays the worker invoice routed through the agency node. The agency channel fee carries the agency cut.
   - **Path 2 (two payments)**: client node pays an agency invoice for the gross amount. On `Paid`, the agency node pays the worker invoice for the net amount.
5. Backend waits for `Paid`, stores the payment hash as the receipt, sets the payout to `paid`. Worker balance updates live.

### 5.3 Fronted mode (approach B fallback)
For a client without a Fiber node:
1. When the agency marks a submission as accepted, the agency node pays the worker invoice directly.
2. Backend records an amount owed by the client, settled off-Fiber (naira invoice or other rail).
The agency carries the risk of client non-payment in this mode.

### 5.4 Payout states
`approved -> invoiced -> paying -> paid`, with `queued` (worker offline, waits for worker app to come online and issue an invoice) and `failed` (after 3 retries, shown on the agency dashboard).

## 6. Error handling

| Case | Behaviour |
|---|---|
| Worker offline at approval | Payout `queued`. Worker app issues the invoice on next open, payment runs automatically. |
| Client budget below task price | Approve button disabled, "Top up budget" shown. |
| Payment fails | Retry up to 3 times with backoff, then `failed` and flagged on agency dashboard. |
| Agency node down | Payouts stay `approved` or `queued`. Nothing lost. Resumes when the node is back. |
| Browser lacks cross-origin isolation or is not Chromium | Clear message: use Chrome or Edge. |

## 7. Risks to verify first (spikes, 4–6 Dec)

1. A `fiber-js` browser node connects to a self-hosted fnn over WSS and opens a channel.
2. RUSD channels work between a browser node and fnn.
3. A channel fee can carry about a 10% agency cut (decides Path 1 vs Path 2).

If spike 1 or 2 fails, fall back to two fnn nodes on the VPS controlled by the app for client and worker in the demo, and label it in the submission.

## 8. Testing

- Unit tests: payout state machine transitions and fee math (gross, cut, net).
- Integration script: on testnet, client node, agency node, worker node, one full approve-to-pay. Run before every demo recording.
- Manual check: worker offline, client approves, worker comes online, queued payout lands.

## 9. Timeline

| Dates | Work |
|---|---|
| 4–6 Dec | Spikes from section 7. Start interviews. |
| 7–10 Dec | Backend, approve flow, client and worker views, fronted mode. |
| 11–13 Dec | Agency dashboard, payout queue, pilot with own team (3–5 workers, 1 client). |
| 14–16 Dec | Deploy, collect pilot metrics, write all 15 submission answers. |
| 17 Dec | Demo video, 2–3 minutes: problem, client approves, worker paid in seconds, agency margin. |
| 18 Dec | Submit by 20:00 WAT, buffer before 00:59 WAT close. |

## 10. Submission evidence plan

- Field 1 (team): founder is the payer, which is founder-market fit. Recruit a business teammate if possible (Best Team prize, investor "builder plus seller").
- Field 9 (product-market fit): founder is the first customer and pilot user.
- Field 10 (validation): real pilot payouts with payment hashes, plus at least 10 worker and 3 payer interviews.
- Field 12 (revenue): agency SaaS fee or a percent of payout volume. State CAC and LTV assumptions.
- Field 13 (Fiber use): directional channels as budget and inbound capacity, instant per-task settlement.
- Field 14 (implementation): list what is real and what is mocked from section 3.
- Field 15 (regulation and risk): CBN rules on FX and payments; approach A is non-custodial for client funds; NDPA for worker data; browser key loss risk.

## 11. Rules to respect

- New code only. Do not reuse SendAm, AfriPuente or other earlier projects.
- Product, not infrastructure.
- Hosted UI and demo video required. Code shared privately with judges.
