import { eq } from "drizzle-orm";
import { participants } from "@/db/schema";
import { OruError } from "@/lib/payouts/service";
import { handle } from "@/lib/session";

export const POST = handle("worker", async ({ req, db, me }) => {
  const { pubkey } = (await req.json()) ?? {};
  if (typeof pubkey !== "string" || !/^0[23][0-9a-f]{64}$/i.test(pubkey)) throw new OruError("invalid_input");
  await db.update(participants).set({ fiberPeerId: pubkey.toLowerCase() }).where(eq(participants.id, me.id));
  return { ok: true };
});
