import { eq } from "drizzle-orm";
import { participants } from "@/db/schema";
import { OruError } from "@/lib/payouts/service";
import { handle } from "@/lib/session";

export const POST = handle("client", async ({ req, db, me }) => {
  const { peerId } = (await req.json()) ?? {};
  if (typeof peerId !== "string" || !/^0[23][0-9a-f]{64}$/i.test(peerId)) throw new OruError("invalid_input");
  await db.update(participants).set({ fiberPeerId: peerId.toLowerCase() }).where(eq(participants.id, me.id));
  return { ok: true };
});
