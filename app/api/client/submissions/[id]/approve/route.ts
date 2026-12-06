import { approveSubmission } from "@/lib/payouts/service";
import { assertClientOwnsSubmission, handle } from "@/lib/session";

export const POST = handle("client", async ({ db, node, me, id }) => {
  await assertClientOwnsSubmission(db, me, id);
  const { payoutId, clientInvoice } = await approveSubmission(db, node, id);
  return { payoutId, clientInvoice };
});
