// Manual check against a live fnn node (not part of npm test).
// Usage: npx tsx scripts/check-agency-node.ts <client pubkey hex>
// Pay the printed invoice from the client node by hand; the script waits up to 5 min for Paid.
import { createFnnAgencyNode } from "../lib/fnn-agency-node";

const peer = process.argv[2];
if (!peer) throw new Error("usage: check-agency-node.ts <client pubkey>");

const node = createFnnAgencyNode({
  rpcUrl: process.env.FNN_RPC_URL ?? "http://127.0.0.1:8227",
  udtTypeScript: {
    code_hash: process.env.ORU_UDT_CODE_HASH ?? "0x25c29dc317811a6f6f3985a7a9ebc4838bd388d19d0feeecf0bcd60f6c0975bb",
    hash_type: "type",
    args: process.env.ORU_UDT_ARGS ?? "0xdff7d3796f42fa047d2edbac12b91a05e4e5ea7bc5c1b8083be2b5275a0387a8",
  },
  unitsPerCent: BigInt(process.env.ORU_UDT_UNITS_PER_CENT ?? 1),
});

async function main() {
  const before = await node.clientBudgetCents(peer);
  console.log("budget before (cents):", before);
  const { invoice, paymentHash } = await node.createInvoice(5, "oru check");
  console.log("invoice:", invoice);
  console.log("payment hash:", paymentHash);
  console.log("polling every 2s (max 5 min) ...");
  for (const deadline = Date.now() + 5 * 60_000; Date.now() < deadline; await new Promise((r) => setTimeout(r, 2000))) {
    const status = await node.invoiceStatus(paymentHash);
    console.log("status:", status);
    if (status === "Paid") {
      const after = await node.clientBudgetCents(peer);
      console.log("budget after (cents):", after, "difference:", before - after);
      return;
    }
    if (status !== "Open") throw new Error("invoice " + status);
  }
  throw new Error("timed out waiting for Paid");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
