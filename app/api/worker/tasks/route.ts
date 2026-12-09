import { eq } from "drizzle-orm";
import { participants, projects, projectWorkers, tasks } from "@/db/schema";
import { availableBudget } from "@/lib/budget";
import { splitFee } from "@/lib/money";
import { handle } from "@/lib/session";

export const GET = handle("worker", async ({ db, node, me }) => {
  const rows = await db
    .select({ task: tasks, project: projects, client: participants })
    .from(projectWorkers)
    .innerJoin(projects, eq(projects.id, projectWorkers.projectId))
    .innerJoin(tasks, eq(tasks.projectId, projects.id))
    .innerJoin(participants, eq(participants.id, projects.clientId))
    .where(eq(projectWorkers.workerId, me.id));
  const budgets = new Map<string, number>();
  for (const r of rows) if (!budgets.has(r.client.id)) budgets.set(r.client.id, await availableBudget(db, node, r.client));
  return rows.map(({ task, project, client }) => ({
    id: task.id,
    projectName: project.name,
    title: task.title,
    body: task.body,
    priceCents: project.priceCents,
    netCents: splitFee(project.priceCents, project.cutBps).netCents,
    fronted: project.fronted,
    budgetLocked: budgets.get(client.id)! >= project.priceCents,
  }));
});
