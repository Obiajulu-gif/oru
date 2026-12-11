import { randomBytes } from "node:crypto";
import { sameScript, type AgencyNode, type PaymentStatus, type UdtScript } from "@/lib/agency-node";

export type { UdtScript };

const HASH_TYPES: Record<number, UdtScript["hash_type"]> = { 0: "data", 1: "type", 2: "data1", 4: "data2" };

/** Decodes a molecule-serialized CKB Script (the invoice's `udt_script` attr). */
export function decodeScript(hex: string): UdtScript | undefined {
  const b = Buffer.from(hex.replace(/^0x/, ""), "hex");
  if (b.length < 53 || b.readUInt32LE(0) !== b.length) return undefined;
  const [o0, o1, o2] = [b.readUInt32LE(4), b.readUInt32LE(8), b.readUInt32LE(12)];
  const hashType = HASH_TYPES[b[o1]];
  if (o1 - o0 !== 32 || o2 !== o1 + 1 || !hashType) return undefined;
  return { code_hash: "0x" + b.subarray(o0, o1).toString("hex"), hash_type: hashType, args: "0x" + b.subarray(o2 + 4).toString("hex") };
}

// Adapter for the agency's fnn node (v0.11.0-rc2) over plain JSON-RPC.
export function createFnnAgencyNode(opts: { rpcUrl: string | (() => Promise<string>); udtTypeScript: UdtScript; unitsPerCent: bigint; payTimeoutMs?: number; pollMs?: number; rpcToken?: string }): AgencyNode {
  const { rpcUrl, rpcToken, udtTypeScript: udt, unitsPerCent, payTimeoutMs = 60_000, pollMs = 500 } = opts;
  if (unitsPerCent <= BigInt(0)) throw new Error("unitsPerCent must be > 0");
  let id = 0;

  async function rpc(method: string, param: object): Promise<any> {
    const res = await fetch(typeof rpcUrl === "string" ? rpcUrl : await rpcUrl(), {
      method: "POST",
      signal: AbortSignal.timeout(15_000),
      headers: { "content-type": "application/json", ...(rpcToken ? { authorization: `Bearer ${rpcToken}` } : {}) },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params: [param] }),
    });
    if (!res.ok) throw new Error("fnn http " + res.status);
    const body = await res.json();
    if (body.error) throw new Error(body.error.message ?? JSON.stringify(body.error));
    return body.result;
  }

  async function paymentStatus(paymentHash: string): Promise<PaymentStatus> {
    // Only "not found" means no payment; any other error (timeout, node down) is rethrown.
    try {
      return (await rpc("get_payment", { payment_hash: paymentHash })).status;
    } catch (e) {
      if (/Payment session not found/.test((e as Error).message)) return "none";
      throw e;
    }
  }

  return {
    udtScript: udt,
    unitsPerCent,
    paymentStatus,

    async parseInvoice(invoice) {
      const { invoice: inv } = await rpc("parse_invoice", { invoice });
      if (inv?.currency !== "Fibt") throw new Error("not a Fibt invoice");
      const attrs: Record<string, string> = Object.assign({}, ...(inv.data?.attrs ?? []));
      return {
        paymentHash: inv.data.payment_hash,
        amountUnits: BigInt(inv.amount ?? 0),
        udtScript: attrs.udt_script ? decodeScript(attrs.udt_script) : undefined,
        payee: attrs.payee_public_key,
        // timestamp is ms, expiry_time is seconds
        expiresAt: attrs.expiry_time ? new Date(Number(BigInt(inv.data.timestamp) + BigInt(attrs.expiry_time) * BigInt(1000))) : undefined,
      };
    },

    async createInvoice(amountCents, memo) {
      const r = await rpc("new_invoice", {
        amount: "0x" + (BigInt(amountCents) * unitsPerCent).toString(16),
        currency: "Fibt",
        description: memo,
        payment_preimage: "0x" + randomBytes(32).toString("hex"),
        expiry: "0xe10",
        udt_type_script: udt,
      });
      const invoice: string = r.invoice_address;
      const paymentHash: string =
        r.invoice?.data?.payment_hash ?? (await rpc("parse_invoice", { invoice })).invoice?.data?.payment_hash;
      if (!paymentHash) throw new Error("fnn returned no payment_hash");
      return { invoice, paymentHash };
    },

    async invoiceStatus(paymentHash) {
      const { status } = await rpc("get_invoice", { payment_hash: paymentHash });
      return status === "Received" ? "Open" : status; // Received = HTLC held, not yet settled
    },

    async payInvoice(invoice) {
      // Idempotent: look up any existing payment for this invoice before sending.
      const paymentHash: string = (await rpc("parse_invoice", { invoice })).invoice.data.payment_hash;
      const existing = await paymentStatus(paymentHash);
      if (existing === "Success") return { paymentHash, ok: true };
      if (existing !== "Created" && existing !== "Inflight") {
        try {
          await rpc("send_payment", { invoice });
        } catch (e) {
          return { paymentHash, ok: false, error: (e as Error).message };
        }
      }
      for (const deadline = Date.now() + payTimeoutMs; Date.now() < deadline; await new Promise((r) => setTimeout(r, pollMs))) {
        const p = await rpc("get_payment", { payment_hash: paymentHash });
        if (p.status === "Success") return { paymentHash, ok: true };
        if (p.status === "Failed") return { paymentHash, ok: false, error: p.failed_error ?? "Failed" };
      }
      throw new Error("payment timeout"); // still in flight: caller requeues without burning an attempt
    },

    async openChannel(pubkey, cents) {
      try {
        await rpc("open_channel", {
          pubkey,
          funding_amount: "0x" + (BigInt(cents) * unitsPerCent).toString(16),
          public: false,
          funding_udt_type_script: udt,
        });
        return { ok: true };
      } catch (e) {
        return { ok: false, error: (e as Error).message };
      }
    },

    async clientBudgetCents(clientPubkey) {
      const { channels } = (await rpc("list_channels", {})) ?? {};
      let units = BigInt(0);
      for (const c of channels ?? []) {
        if (c.state?.state_name === "ChannelReady" && c.pubkey?.toLowerCase() === clientPubkey.toLowerCase() && sameScript(c.funding_udt_type_script, udt))
          units += BigInt(c.remote_balance);
      }
      return Number(units / unitsPerCent);
    },
  };
}
