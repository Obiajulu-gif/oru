import { attachWorkerInvoice, OruError, runPayouts } from "@/lib/payouts/service";
import { assertPayoutParty, handle } from "@/lib/session";

export const POST = handle("worker", async ({ req, db, node, me, id }) => {
  const { invoice } = (await req.json()) ?? {};
  if (typeof invoice !== "string" || !invoice) throw new OruError("invalid_input");
  await assertPayoutParty(db, me, id);
  await attachWorkerInvoice(db, node, id, invoice); // expiry is read from the invoice itself
  await runPayouts(db, node);
  return { ok: true };
});
