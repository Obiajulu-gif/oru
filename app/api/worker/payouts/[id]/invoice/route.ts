import { attachWorkerInvoice, OruError, runPayouts } from "@/lib/payouts/service";
import { assertPayoutParty, handle } from "@/lib/session";

export const POST = handle("worker", async ({ req, db, node, me, id }) => {
  const { invoice, expiresAt } = (await req.json()) ?? {};
  const exp = new Date(expiresAt);
  if (typeof invoice !== "string" || !invoice || isNaN(exp.getTime())) throw new OruError("invalid_input");
  await assertPayoutParty(db, me, id);
  await attachWorkerInvoice(db, id, invoice, exp);
  await runPayouts(db, node);
  return { ok: true };
});
