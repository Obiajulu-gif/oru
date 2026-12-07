import { eq } from "drizzle-orm";
import { participants } from "@/db/schema";
import { OruError } from "@/lib/payouts/service";
import { handle } from "@/lib/session";

/** Agency opens a payout channel (funded by the agency) to a worker's wallet. */
export const POST = handle("agency", async ({ req, db, node, id }) => {
  const { cents } = (await req.json()) ?? {};
  if (!Number.isSafeInteger(cents) || cents < 1 || cents > 100_000) // cap 1,000.00 oUSD
    throw new OruError("invalid_input");
  const [p] = await db.select().from(participants).where(eq(participants.id, id));
  if (!p || p.role !== "worker" || !/^0[23][0-9a-f]{64}$/i.test(p.fiberPeerId ?? "")) throw new OruError("invalid_input");
  return node.openChannel(p.fiberPeerId!, cents);
});
