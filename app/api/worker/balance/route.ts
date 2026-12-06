import { and, eq } from "drizzle-orm";
import { payouts, submissions } from "@/db/schema";
import { handle } from "@/lib/session";

export const GET = handle("worker", async ({ db, me }) => {
  const paid = await db
    .select({ payoutId: payouts.id, netCents: payouts.netCents, paymentHash: payouts.workerPaymentHash, paidAt: payouts.updatedAt })
    .from(payouts)
    .innerJoin(submissions, eq(submissions.id, payouts.submissionId))
    .where(and(eq(submissions.workerId, me.id), eq(payouts.state, "paid")));
  return { paidCents: paid.reduce((a, p) => a + p.netCents, 0), payouts: paid };
});
