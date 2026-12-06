import { confirmClientPayment, runPayouts } from "@/lib/payouts/service";
import { assertPayoutParty, handle } from "@/lib/session";

export const POST = handle("client", async ({ db, node, me, id }) => {
  await assertPayoutParty(db, me, id);
  const state = await confirmClientPayment(db, node, id);
  await runPayouts(db, node);
  return { state };
});
