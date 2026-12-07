import { afterEach, describe, expect, it, vi } from "vitest";
import { createFnnAgencyNode } from "@/lib/fnn-agency-node";

const udt = { code_hash: "0xaa", hash_type: "type" as const, args: "0xbb" };
const node = createFnnAgencyNode({ rpcUrl: "http://rpc", udtTypeScript: udt, unitsPerCent: BigInt(10) });

// Stub fetch: handlers keyed by RPC method; each returns a result (or {error}). Records calls.
function stub(handlers: Record<string, (p: any) => any>) {
  const calls: { method: string; params: any }[] = [];
  vi.stubGlobal("fetch", async (_u: string, init: { body: string }) => {
    const { method, params } = JSON.parse(init.body);
    calls.push({ method, params: params[0] });
    const out = handlers[method](params[0]);
    return { ok: true, json: async () => (out?.error ? { error: out.error } : { result: out }) };
  });
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe("fnn agency node", () => {
  it("createInvoice sends hex units and returns hash", async () => {
    const calls = stub({ new_invoice: () => ({ invoice_address: "fibt1x", invoice: { data: { payment_hash: "0xh" } } }) });
    expect(await node.createInvoice(5, "m")).toEqual({ invoice: "fibt1x", paymentHash: "0xh" });
    expect(calls[0].params.amount).toBe("0x32"); // 5 * 10 = 50
    expect(calls[0].params.udt_type_script).toEqual(udt);
    expect(calls[0].params.payment_preimage).toMatch(/^0x[0-9a-f]{64}$/);
  });

  it("createInvoice falls back to parse_invoice", async () => {
    stub({ new_invoice: () => ({ invoice_address: "fibt1x" }), parse_invoice: () => ({ invoice: { data: { payment_hash: "0xp" } } }) });
    expect((await node.createInvoice(1, "m")).paymentHash).toBe("0xp");
  });

  it("invoiceStatus maps Received to Open", async () => {
    stub({ get_invoice: () => ({ status: "Received" }) });
    expect(await node.invoiceStatus("0xh")).toBe("Open");
    stub({ get_invoice: () => ({ status: "Paid" }) });
    expect(await node.invoiceStatus("0xh")).toBe("Paid");
  });

  const parse = () => ({ invoice: { data: { payment_hash: "0xh" } } });
  const noSend = () => { throw new Error("send_payment must not be called"); };

  it("payInvoice sends then succeeds, or fails", async () => {
    let sent = false;
    stub({
      parse_invoice: parse,
      get_payment: () => (sent ? { status: "Success" } : { error: { message: "InvalidParameter: Payment session not found: x" } }),
      send_payment: () => ((sent = true), { payment_hash: "0xh" }),
    });
    expect(await node.payInvoice("fibt1x")).toEqual({ paymentHash: "0xh", ok: true });
    stub({ parse_invoice: parse, get_payment: () => ({ status: "Failed", failed_error: "no route" }), send_payment: () => ({}) });
    expect(await node.payInvoice("fibt1x")).toEqual({ paymentHash: "0xh", ok: false, error: "no route" });
    stub({ parse_invoice: parse, get_payment: () => ({ error: { message: "Payment session not found" } }), send_payment: () => ({ error: { message: "bad invoice" } }) });
    expect(await node.payInvoice("fibt1x")).toEqual({ paymentHash: "0xh", ok: false, error: "bad invoice" });
  });

  it("payInvoice already Success does not send", async () => {
    stub({ parse_invoice: parse, get_payment: () => ({ status: "Success" }), send_payment: noSend });
    expect(await node.payInvoice("fibt1x")).toEqual({ paymentHash: "0xh", ok: true });
  });

  it("payInvoice Inflight is polled to Success without sending", async () => {
    const seq = ["Inflight", "Inflight", "Success"];
    stub({ parse_invoice: parse, get_payment: () => ({ status: seq.shift() }), send_payment: noSend });
    expect(await createFnnAgencyNode({ rpcUrl: "x", udtTypeScript: udt, unitsPerCent: BigInt(1), pollMs: 1 }).payInvoice("fibt1x")).toEqual({
      paymentHash: "0xh",
      ok: true,
    });
  });

  it("payInvoice timeout throws", async () => {
    stub({ parse_invoice: parse, get_payment: () => ({ status: "Inflight" }), send_payment: noSend });
    const n = createFnnAgencyNode({ rpcUrl: "x", udtTypeScript: udt, unitsPerCent: BigInt(1), pollMs: 1, payTimeoutMs: 20 });
    await expect(n.payInvoice("fibt1x")).rejects.toThrow("payment timeout");
  });

  it("payInvoice rethrows a get_payment error that is not 'not found', without sending", async () => {
    stub({ parse_invoice: parse, get_payment: () => ({ error: { message: "node busy" } }), send_payment: noSend });
    await expect(node.payInvoice("fibt1x")).rejects.toThrow("node busy");
  });

  it("openChannel sends hex units, private, with the udt script; RPC error gives ok:false", async () => {
    const calls = stub({ open_channel: () => ({ temporary_channel_id: "0x1" }) });
    expect(await node.openChannel("02ab", 20)).toEqual({ ok: true });
    expect(calls[0].params).toEqual({ pubkey: "02ab", funding_amount: "0xc8", public: false, funding_udt_type_script: udt }); // 20 * 10 = 200
    stub({ open_channel: () => ({ error: { message: "peer not connected" } }) });
    expect(await node.openChannel("02ab", 20)).toEqual({ ok: false, error: "peer not connected" });
  });

  it("rejects unitsPerCent <= 0", () => {
    expect(() => createFnnAgencyNode({ rpcUrl: "x", udtTypeScript: udt, unitsPerCent: BigInt(0) })).toThrow();
  });

  it("throws RPC error message", async () => {
    stub({ get_invoice: () => ({ error: { message: "nope" } }) });
    await expect(node.invoiceStatus("0xh")).rejects.toThrow("nope");
  });

  it("clientBudgetCents filters by pubkey, state, script and floors", async () => {
    const ch = (pubkey: string, state: string, script: object, remote: string) => ({
      pubkey, state: { state_name: state }, funding_udt_type_script: script, remote_balance: remote,
    });
    stub({
      list_channels: () => ({
        channels: [
          ch("02AB", "ChannelReady", udt, "0x64"), // 100 units
          ch("02ab", "ChannelReady", udt, "0x37"), // 55 units
          ch("02ab", "NegotiatingFunding", udt, "0x3e8"), // wrong state
          ch("02cd", "ChannelReady", udt, "0x3e8"), // wrong peer
          ch("02ab", "ChannelReady", { ...udt, args: "0xcc" }, "0x3e8"), // wrong asset
          ch("02ab", "ChannelReady", { ...udt, hash_type: "data" }, "0x3e8"), // wrong hash_type
          { state: { state_name: "ChannelReady" }, remote_balance: "0x1" }, // no pubkey
        ],
      }),
    });
    expect(await node.clientBudgetCents("02ab")).toBe(15); // 155 / 10 floored
  });

  // Captured from the live agency fnn v0.11.0-rc2 parse_invoice (oUSD, 0x2d units).
  const OUSD = {
    code_hash: "0x25c29dc317811a6f6f3985a7a9ebc4838bd388d19d0feeecf0bcd60f6c0975bb",
    hash_type: "type" as const,
    args: "0xdff7d3796f42fa047d2edbac12b91a05e4e5ea7bc5c1b8083be2b5275a0387a8",
  };
  const live = {
    invoice: {
      currency: "Fibt",
      amount: "0x2d",
      data: {
        timestamp: "0x1a2512b154d",
        payment_hash: "0xdf19ff1ba66ddb5eb2f913cd13c48d06851b122196a22366b26e7e2d0d0b43ac",
        attrs: [
          { description: "oru parse probe" },
          { expiry_time: "0xe10" },
          { final_htlc_minimum_expiry_delta: "0x927c00" },
          { udt_script: "0x5500000010000000300000003100000025c29dc317811a6f6f3985a7a9ebc4838bd388d19d0feeecf0bcd60f6c0975bb0120000000dff7d3796f42fa047d2edbac12b91a05e4e5ea7bc5c1b8083be2b5275a0387a8" },
          { payee_public_key: "02168fe6ef613b4f543612d2c0134da1294e9680107bf3edddceff6d68c8dcafe2" },
        ],
      },
    },
  };

  it("parseInvoice reads amount, decoded udt script, payee and timestamp+expiry", async () => {
    stub({ parse_invoice: () => live });
    expect(await node.parseInvoice("fibt1x")).toEqual({
      paymentHash: live.invoice.data.payment_hash,
      amountUnits: BigInt(45),
      udtScript: OUSD,
      payee: "02168fe6ef613b4f543612d2c0134da1294e9680107bf3edddceff6d68c8dcafe2",
      expiresAt: new Date(0x1a2512b154d + 3600_000),
    });
  });

  it("parseInvoice: a CKB invoice has no udt script; a non-Fibt invoice throws", async () => {
    stub({ parse_invoice: () => ({ invoice: { ...live.invoice, data: { ...live.invoice.data, attrs: [] } } }) });
    expect((await node.parseInvoice("fibt1x")).udtScript).toBeUndefined();
    stub({ parse_invoice: () => ({ invoice: { ...live.invoice, currency: "Fibb" } }) });
    await expect(node.parseInvoice("fibb1x")).rejects.toThrow("not a Fibt invoice");
  });

  it("paymentStatus maps 'not found' to none and rethrows other errors", async () => {
    stub({ get_payment: () => ({ error: { message: "InvalidParameter: Payment session not found: PaymentSessionKey {..}" } }) });
    expect(await node.paymentStatus("0xh")).toBe("none");
    stub({ get_payment: () => ({ status: "Inflight" }) });
    expect(await node.paymentStatus("0xh")).toBe("Inflight");
    stub({ get_payment: () => ({ error: { message: "node busy" } }) });
    await expect(node.paymentStatus("0xh")).rejects.toThrow("node busy");
  });
});
