// Client-only. fiber-js is imported dynamically so server rendering never loads it.
import { parseDocument } from "yaml";
import { ccc } from "@ckb-ccc/core";

export interface Wallet {
  pubkey: string;
  address: string;
  balanceCents(): Promise<number>;
  openBudgetChannel(cents: number): Promise<void>;
  pay(invoice: string): Promise<{ ok: boolean; error?: string }>;
  createInvoice(cents: number, memo: string): Promise<{ invoice: string; expiresAt: Date }>;
  lastError?: string;
}
export type Role = "client" | "worker";

const OUSD = {
  code_hash: process.env.NEXT_PUBLIC_ORU_UDT_CODE_HASH ?? "0x25c29dc317811a6f6f3985a7a9ebc4838bd388d19d0feeecf0bcd60f6c0975bb",
  hash_type: "type" as const,
  args: process.env.NEXT_PUBLIC_ORU_UDT_ARGS ?? "0xdff7d3796f42fa047d2edbac12b91a05e4e5ea7bc5c1b8083be2b5275a0387a8",
};
const WHITELIST = {
  name: "oUSD",
  script: OUSD,
  cell_deps: [{ cell_dep: { out_point: { tx_hash: "0xbf6fb538763efec2a70a6a3dcb7242787087e1030c4e7d86585bc63a9d337f5f", index: "0x0" }, dep_type: "code" } }],
  auto_accept_amount: "1000",
};
const AGENCY_WSS = process.env.NEXT_PUBLIC_AGENCY_WSS ?? "";
const AGENCY_PUBKEY = process.env.NEXT_PUBLIC_AGENCY_PUBKEY ?? "";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const toHex = (b: Uint8Array) => "0x" + Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const fromHex = (s: string) => Uint8Array.from(s.replace(/^0x/, "").match(/../g)!.map((b) => parseInt(b, 16)));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const sameScript = (s: Any) => !!s && s.code_hash?.toLowerCase() === OUSD.code_hash && s.hash_type === OUSD.hash_type && s.args?.toLowerCase() === OUSD.args;
const centsHex = (c: number) => {
  if (!Number.isSafeInteger(c) || c <= 0) throw new Error("cents must be a positive integer");
  return "0x" + c.toString(16);
};

// Keys live in a small IndexedDB store of our own, one per role.
function keyDb(role: Role): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("oru-keys-" + role, 1);
    req.onupgradeneeded = () => req.result.createObjectStore("k");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function loadKeys(role: Role): Promise<{ fiberKey: string; ckbKey: string }> {
  const db = await keyDb(role);
  const store = (mode: IDBTransactionMode) => db.transaction("k", mode).objectStore("k");
  const get = () => new Promise<Any>((res, rej) => { const r = store("readonly").get("keys"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  let keys = await get();
  if (!keys) {
    keys = { fiberKey: toHex(crypto.getRandomValues(new Uint8Array(32))), ckbKey: toHex(crypto.getRandomValues(new Uint8Array(32))) };
    await new Promise<void>((res, rej) => { const r = store("readwrite").put(keys, "keys"); r.onsuccess = () => res(); r.onerror = () => rej(r.error); });
  }
  db.close();
  return keys;
}

const singletons: Partial<Record<Role, Promise<Wallet>>> = {};
export function startWallet(role: Role): Promise<Wallet> {
  const p = (singletons[role] ??= boot(role));
  p.catch(() => delete singletons[role]); // let a failed start be retried
  return p;
}

async function boot(role: Role): Promise<Wallet> {
  const { Fiber } = await import("@nervosnetwork/fiber-js");
  const { fiberKey, ckbKey } = await loadKeys(role);
  const f: Any = new Fiber();
  const doc = parseDocument(f.getDefaultConfig("testnet", "https://testnet.ckbapp.dev/"), { schema: "failsafe" });
  doc.setIn(["fiber", "listening_addr"], "/ip4/127.0.0.1/tcp/8228");
  doc.setIn(["fiber", "bootnode_addrs"], []);
  doc.setIn(["fiber", "announce_listening_addr"], "false");
  const wl = (doc.getIn(["ckb", "udt_whitelist"]) as Any)?.toJSON?.() ?? [];
  doc.setIn(["ckb", "udt_whitelist"], [...wl, WHITELIST]);
  await f.start(doc.toString({ lineWidth: 0 }), fromHex(fiberKey), fromHex(ckbKey), undefined, "info", "/oru-wallet-" + role);

  const info = await f.nodeInfo();
  const signer = new ccc.SignerCkbPrivateKey(new ccc.ClientPublicTestnet(), ckbKey);
  const address = (await signer.getRecommendedAddressObj()).toString();

  const wallet: Wallet = {
    pubkey: info.pubkey ?? info.public_key,
    address,
    async balanceCents() {
      const { channels } = await f.listChannels({});
      return channels
        .filter((c: Any) => c.state?.state_name === "ChannelReady" && sameScript(c.funding_udt_type_script))
        .reduce((sum: number, c: Any) => sum + Number(BigInt(c.local_balance)), 0);
    },
    async openBudgetChannel(cents) {
      await f.openChannel({ pubkey: AGENCY_PUBKEY, funding_amount: centsHex(cents), public: false, funding_udt_type_script: OUSD });
    },
    async pay(invoice) {
      try {
        let hash: string;
        try {
          hash = (await f.sendPayment({ invoice })).payment_hash;
        } catch (e) {
          // Fiber refuses a repeat of the same invoice; report the existing payment's status.
          const m = String(e);
          const found = /already exists/i.test(m) && (await f.parseInvoice?.({ invoice }))?.invoice?.data?.payment_hash;
          if (!found) return /already exists/i.test(m) && /status: Success/i.test(m) ? { ok: true } : { ok: false, error: m };
          hash = found;
        }
        const deadline = Date.now() + 60_000;
        while (Date.now() < deadline) {
          const p = await f.getPayment({ payment_hash: hash });
          if (p.status === "Success") return { ok: true };
          if (p.status === "Failed") return { ok: false, error: p.failed_error ?? "Failed" };
          await sleep(500);
        }
        return { ok: false, error: "payment timed out" };
      } catch (e) {
        return { ok: false, error: String(e) };
      }
    },
    async createInvoice(cents, memo) {
      const amount = centsHex(cents);
      const r = await f.newInvoice({ amount, currency: "Fibt", description: memo, payment_preimage: toHex(crypto.getRandomValues(new Uint8Array(32))), expiry: "0xe10", udt_type_script: OUSD });
      return { invoice: r.invoice_address, expiresAt: new Date(Date.now() + 3600_000) };
    },
  };
  try {
    await f.connectPeer({ address: AGENCY_WSS });
  } catch (e) {
    wallet.lastError = String(e);
  }
  return wallet;
}
