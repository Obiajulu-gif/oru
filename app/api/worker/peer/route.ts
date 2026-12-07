import { eq } from "drizzle-orm";
import { participants } from "@/db/schema";
import { OruError } from "@/lib/payouts/service";
import { handle } from "@/lib/session";

export const POST = handle("worker", async ({ req, db, me }) => {
  const { pubkey } = (await req.json()) ?? {};
  if (typeof pubkey !== "string" || !pubkey) throw new OruError("invalid_input");
  await db.update(participants).set({ fiberPeerId: pubkey }).where(eq(participants.id, me.id));
  return { ok: true };
});
