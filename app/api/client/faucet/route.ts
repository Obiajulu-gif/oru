import { claimTestFunds } from "@/lib/faucet";
import { handle } from "@/lib/session";

// 1000 testnet CKB for channel fees + 20.00 oUSD to fund a budget.
export const POST = handle("client", async ({ req, db, me }) => {
  const { address } = (await req.json().catch(() => ({}))) as { address?: string };
  return claimTestFunds(db, me.id, String(address ?? ""), 1000, 2000);
});
