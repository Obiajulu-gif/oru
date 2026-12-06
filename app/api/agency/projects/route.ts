import { eq } from "drizzle-orm";
import { payouts, projects, projectWorkers, submissions, tasks } from "@/db/schema";
import { handle } from "@/lib/session";
import { OruError } from "@/lib/payouts/service";

export const POST = handle("agency", async ({ req, db }) => {
  const b = await req.json();
  const { name, clientId, priceCents, cutBps, fronted, workerIds } = b ?? {};
  if (typeof name !== "string" || typeof clientId !== "string" || !Number.isInteger(priceCents) || priceCents < 1 || !Number.isInteger(cutBps) || cutBps < 0 || cutBps > 5000 || !Array.isArray(workerIds))
    throw new OruError("invalid_input");
  const [p] = await db.insert(projects).values({ name, clientId, priceCents, cutBps, fronted: !!fronted }).returning();
  if (workerIds.length) await db.insert(projectWorkers).values(workerIds.map((workerId: string) => ({ projectId: p.id, workerId })));
  return p;
});

// Totals per project, in cents. margin = our cut on paid payouts; queued = net owed to workers
// (funded/queued/paying); locked = gross of approved payouts awaiting client payment.
export const GET = handle("agency", async ({ db }) => {
  const rows = await db
    .select({ projectId: tasks.projectId, state: payouts.state, gross: payouts.grossCents, cut: payouts.cutCents, net: payouts.netCents, payoutId: payouts.id })
    .from(payouts)
    .innerJoin(submissions, eq(submissions.id, payouts.submissionId))
    .innerJoin(tasks, eq(tasks.id, submissions.taskId));
  return (await db.select().from(projects)).map((p) => {
    const mine = rows.filter((r) => r.projectId === p.id);
    const sum = (states: string[], k: "gross" | "cut" | "net") => mine.filter((r) => states.includes(r.state)).reduce((a, r) => a + r[k], 0);
    return {
      ...p,
      lockedCents: sum(["approved"], "gross"),
      paidCents: sum(["paid"], "net"),
      marginCents: sum(["paid"], "cut"),
      queuedCents: sum(["funded", "queued", "paying"], "net"),
      failedCents: sum(["failed"], "net"),
      failedPayoutIds: mine.filter((r) => r.state === "failed").map((r) => r.payoutId),
    };
  });
});
