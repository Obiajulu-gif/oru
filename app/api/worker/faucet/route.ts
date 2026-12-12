import { claimTestFunds } from "@/lib/faucet";
import { handle } from "@/lib/session";

// 1000 testnet CKB: covers the reserve a worker's wallet needs to accept the agency's payout channel.
export const POST = handle("worker", async ({ req, db, me }) => {
  const { address } = (await req.json().catch(() => ({}))) as { address?: string };
  return claimTestFunds(db, me.id, String(address ?? ""), 1000, 0);
});
