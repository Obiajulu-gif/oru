// Agency gateway for a node that runs on a laptop behind a Cloudflare quick tunnel.
// One port (127.0.0.1:8230) carries both:
//   POST /rpc with "Authorization: Bearer $RPC_TOKEN"  -> node JSON-RPC on 127.0.0.1:8227
//   websocket upgrade on any path                       -> node websocket on 127.0.0.1:8229
// Every 15 s it also tells the hosted app the tunnel's current host (it changes on restart)
// and asks the app to run one payout sweep (the hosted app has no background loop).
//
// Usage (inside WSL, node 22):
//   APP_URL=https://oru.vercel.app CRON_SECRET=... RPC_TOKEN=... node scripts/node/gateway.mjs
//   bash scripts/node/tunnel.sh 8230 ~/oru-node/gw-tunnel.host
import { createServer, request } from "node:http";
import { connect } from "node:net";
import { readFileSync } from "node:fs";
import { timingSafeEqual } from "node:crypto";
import { homedir } from "node:os";

const { APP_URL, CRON_SECRET, RPC_TOKEN } = process.env;
const HOST_FILE = process.env.HOST_FILE ?? `${homedir()}/oru-node/gw-tunnel.host`;
if (!APP_URL || !CRON_SECRET || !RPC_TOKEN) throw new Error("set APP_URL, CRON_SECRET and RPC_TOKEN");

const tokenOk = (h = "") => {
  const got = Buffer.from(h), want = Buffer.from(`Bearer ${RPC_TOKEN}`);
  return got.length === want.length && timingSafeEqual(got, want);
};

const server = createServer((req, res) => {
  if (req.method !== "POST" || req.url !== "/rpc" || !tokenOk(req.headers.authorization)) {
    res.writeHead(req.url === "/rpc" ? 401 : 404).end();
    return;
  }
  const up = request({ host: "127.0.0.1", port: 8227, path: "/", method: "POST", headers: { "content-type": "application/json" } }, (r) => {
    res.writeHead(r.statusCode ?? 502, { "content-type": "application/json" });
    r.pipe(res);
  });
  up.on("error", () => res.writeHead(502).end());
  req.pipe(up);
});

// Websocket: replay the upgrade request to the node and splice the two sockets.
server.on("upgrade", (req, sock, head) => {
  const up = connect(8229, "127.0.0.1", () => {
    const lines = [`${req.method} ${req.url} HTTP/1.1`];
    for (let i = 0; i < req.rawHeaders.length; i += 2) lines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
    up.write(lines.join("\r\n") + "\r\n\r\n");
    if (head.length) up.write(head);
    up.pipe(sock).pipe(up);
  });
  const close = () => { up.destroy(); sock.destroy(); };
  up.on("error", close);
  sock.on("error", close);
});

server.listen(8230, "127.0.0.1", () => console.log("gateway on 127.0.0.1:8230"));

const auth = { authorization: `Bearer ${CRON_SECRET}` };
let registered = "", registeredAt = 0;
async function tick() {
  let host = "";
  try { host = readFileSync(HOST_FILE, "utf8").trim().replace(/^https:\/\//, ""); } catch {}
  if (host && (host !== registered || Date.now() - registeredAt > 300_000)) {
    const r = await fetch(`${APP_URL}/api/node/register`, { method: "POST", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify({ host }) });
    if (r.ok) { if (host !== registered) console.log("registered", host); registered = host; registeredAt = Date.now(); }
    else console.error("register failed", r.status);
  }
  const p = await fetch(`${APP_URL}/api/cron/payouts`, { headers: auth, signal: AbortSignal.timeout(70_000) });
  if (!p.ok) console.error("payout sweep", p.status);
}
let busy = false;
setInterval(async () => {
  if (busy) return;
  busy = true;
  try { await tick(); } catch (e) { console.error("tick", e.message); } finally { busy = false; }
}, 15_000);
