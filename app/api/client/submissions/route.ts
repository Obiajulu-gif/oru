import { desc, eq } from "drizzle-orm";
import { payouts, projects, submissions, tasks } from "@/db/schema";
import { availableBudget } from "@/lib/budget";
import { handle } from "@/lib/session";

export const GET = handle("client", async ({ db, node, me }) => {
  const rows = await db
    .select({
      id: submissions.id,
      content: submissions.content,
      status: submissions.status,
      taskTitle: tasks.title,
      projectName: projects.name,
      priceCents: projects.priceCents,
      fronted: projects.fronted,
      payoutId: payouts.id,
      payoutState: payouts.state,
      clientInvoice: payouts.clientInvoice,
    })
    .from(submissions)
    .innerJoin(tasks, eq(tasks.id, submissions.taskId))
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .leftJoin(payouts, eq(payouts.submissionId, submissions.id))
    .where(eq(projects.clientId, me.id))
    .orderBy(desc(submissions.createdAt));
  return { budgetCents: await availableBudget(db, node, me), submissions: rows };
});
