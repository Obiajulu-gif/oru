import { and, eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { payouts, projects, submissions, tasks } from "@/db/schema";
import type { AgencyNode } from "@/lib/agency-node";

/** Client budget on the node minus gross of its `approved` (not yet funded) payouts; same rule as approveSubmission. */
export async function availableBudget(db: Db, node: AgencyNode, client: { id: string; fiberPeerId: string | null }) {
  const budget = client.fiberPeerId ? await node.clientBudgetCents(client.fiberPeerId) : 0;
  const [{ pending }] = await db
    .select({ pending: sql<number>`coalesce(sum(${payouts.grossCents}), 0)::int` })
    .from(payouts)
    .innerJoin(submissions, eq(submissions.id, payouts.submissionId))
    .innerJoin(tasks, eq(tasks.id, submissions.taskId))
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .where(and(eq(projects.clientId, client.id), eq(payouts.state, "approved")));
  return budget - Number(pending);
}
