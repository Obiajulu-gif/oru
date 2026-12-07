"use client";
// Dev-only Task 0 spike: browser fiber-js node -> agency fnn over the Cloudflare wss tunnel,
// opens an oUSD channel and pays an agency invoice. Not linked from the app.
import { useState } from "react";
import { parseDocument } from "yaml";

const OUSD = {
  code_hash: "0x25c29dc317811a6f6f3985a7a9ebc4838bd388d19d0feeecf0bcd60f6c0975bb",
  hash_type: "type" as const,
  args: "0xdff7d3796f42fa047d2edbac12b91a05e4e5ea7bc5c1b8083be2b5275a0387a8",
};
const OUSD_WHITELIST = {
  name: "oUSD",
  script: OUSD,
  cell_deps: [{ cell_dep: { out_point: { tx_hash: "0xbf6fb538763efec2a70a6a3dcb7242787087e1030c4e7d86585bc63a9d337f5f", index: "0x0" }, dep_type: "code" } }],
  auto_accept_amount: "1000",
};

const hex = (s: string) => Uint8Array.from(s.replace(/^0x/, "").match(/../g)!.map((b) => parseInt(b, 16)));
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

export default function FiberSpike() {
  const [log, setLog] = useState<string[]>([]);
  const [fiber, setFiber] = useState<Any>(null);
  const [ckbKey, setCkbKey] = useState("");
  const [peerAddr, setPeerAddr] = useState("");
  const [peerPubkey, setPeerPubkey] = useState("02168fe6ef613b4f543612d2c0134da1294e9680107bf3edddceff6d68c8dcafe2");
  const [invoice, setInvoice] = useState("");
  const add = (m: string, v?: unknown) => setLog((l) => [...l, `${new Date().toISOString().slice(11, 19)} ${m}${v === undefined ? "" : " " + JSON.stringify(v)}`]);

  async function run(name: string, fn: () => Promise<unknown>) {
    try { add(`${name}…`); add(`${name} ok`, await fn()); } catch (e) { add(`${name} FAILED`, String(e)); }
  }

  const start = () => run("start", async () => {
    const { Fiber } = await import("@nervosnetwork/fiber-js");
    const f = new Fiber();
    const doc = parseDocument(f.getDefaultConfig("testnet", "https://testnet.ckbapp.dev/"), { schema: "failsafe" });
    doc.setIn(["fiber", "listening_addr"], "/ip4/127.0.0.1/tcp/8228");
    doc.setIn(["fiber", "bootnode_addrs"], []);
    doc.setIn(["fiber", "announce_listening_addr"], "false");
    const wl = (doc.getIn(["ckb", "udt_whitelist"]) as Any)?.toJSON?.() ?? [];
    doc.setIn(["ckb", "udt_whitelist"], [...wl, OUSD_WHITELIST]);
    // Fiber identity key is per-session for the spike; CKB key is the funded test-client key.
    const fiberKey = crypto.getRandomValues(new Uint8Array(32));
    await f.start(doc.toString({ lineWidth: 0 }), fiberKey, hex(ckbKey), undefined, "info", "/oru-" + (new URLSearchParams(location.search).get("db") ?? "spike"));
    setFiber(f);
    return { crossOriginIsolated: self.crossOriginIsolated, node: await f.nodeInfo() };
  });

  return (
    <main style={{ padding: 24, fontFamily: "monospace", maxWidth: 900 }}>
      <h1>Fiber spike (dev only)</h1>
      <p>crossOriginIsolated: {String(typeof self !== "undefined" && self.crossOriginIsolated)}</p>
      <label>CKB key (test-client) <input id="ckbKey" type="password" value={ckbKey} onChange={(e) => setCkbKey(e.target.value)} style={{ width: "100%" }} /></label>
      <button onClick={start} disabled={!!fiber || !ckbKey}>1. Start browser node</button>
      <label>Agency wss multiaddr <input id="peerAddr" value={peerAddr} onChange={(e) => setPeerAddr(e.target.value)} style={{ width: "100%" }} /></label>
      <label>Agency pubkey <input id="peerPubkey" value={peerPubkey} onChange={(e) => setPeerPubkey(e.target.value)} style={{ width: "100%" }} /></label>
      <button disabled={!fiber} onClick={() => run("connect", () => fiber.connectPeer({ address: peerAddr }))}>2. Connect</button>
      <button disabled={!fiber} onClick={() => run("open oUSD channel 50.00", () => fiber.openChannel({ pubkey: peerPubkey, funding_amount: "0x" + (5000).toString(16), public: false, funding_udt_type_script: OUSD }))}>3. Open channel</button>
      <button disabled={!fiber} onClick={() => run("channels", () => fiber.listChannels({}))}>4. List channels</button>
      <label>Agency invoice <input id="invoice" value={invoice} onChange={(e) => setInvoice(e.target.value)} style={{ width: "100%" }} /></label>
      <button disabled={!fiber} onClick={() => run("pay", () => fiber.sendPayment({ invoice }))}>5. Pay invoice</button>
      <button disabled={!fiber} onClick={() => run("new invoice 0.90", async () => {
        const preimage = "0x" + Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
        const r = await fiber.newInvoice({ amount: "0x5a", currency: "Fibt", description: "worker task", payment_preimage: preimage, expiry: "0xe10", udt_type_script: OUSD });
        setInvoice(r.invoice_address);
        return r.invoice_address;
      })}>6. Create 0.90 invoice (worker)</button>
      <pre id="log" style={{ whiteSpace: "pre-wrap", background: "#111", color: "#0f0", padding: 12 }}>{log.join("\n")}</pre>
    </main>
  );
}
