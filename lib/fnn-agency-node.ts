import { randomBytes } from "node:crypto";
import type { AgencyNode } from "@/lib/agency-node";

export type UdtScript = { code_hash: string; hash_type: "type" | "data" | "data1" | "data2"; args: string };

// Adapter for the agency's fnn node (v0.11.0-rc2) over plain JSON-RPC.
export function createFnnAgencyNode(opts: { rpcUrl: string; udtTypeScript: UdtScript; unitsPerCent: bigint; payTimeoutMs?: number; pollMs?: number }): AgencyNode {
  const { rpcUrl, udtTypeScript: udt, unitsPerCent, payTimeoutMs = 60_000, pollMs = 500 } = opts;
  if (unitsPerCent <= BigInt(0)) throw new Error("unitsPerCent must be > 0");
  let id = 0;

  async function rpc(method: string, param: object): Promise<any> {
    const res = await fetch(rpcUrl, {
      method: "POST",
      signal: AbortSignal.timeout(15_000),
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params: [param] }),
    });
    if (!res.ok) throw new Error("fnn http " + res.status);
    const body = await res.json();
    if (body.error) throw new Error(body.error.message ?? JSON.stringify(body.error));
    return body.result;
  }

  const sameScript = (s?: UdtScript) =>
    !!s && s.hash_type === udt.hash_type && s.code_hash.toLowerCase() === udt.code_hash.toLowerCase() && s.args.toLowerCase() === udt.args.toLowerCase();

  return {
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
      // Only "not found" means no payment yet; any other error (timeout, node down) must not trigger a send.
      const existing = await rpc("get_payment", { payment_hash: paymentHash }).catch((e: Error) => {
        if (/Payment session not found/.test(e.message)) return undefined;
        throw e;
      });
      if (existing?.status === "Success") return { paymentHash, ok: true };
      if (existing?.status !== "Created" && existing?.status !== "Inflight") {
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
        if (c.state?.state_name === "ChannelReady" && c.pubkey?.toLowerCase() === clientPubkey.toLowerCase() && sameScript(c.funding_udt_type_script))
          units += BigInt(c.remote_balance);
      }
      return Number(units / unitsPerCent);
    },
  };
}
