import { and, eq } from "drizzle-orm";
import { projectWorkers, submissions, tasks } from "@/db/schema";
import { OruError } from "@/lib/payouts/service";
import { forbidden, handle } from "@/lib/session";

export const POST = handle("worker", async ({ req, db, me }) => {
  const { taskId, content } = (await req.json()) ?? {};
  if (typeof taskId !== "string" || typeof content !== "string" || !content.trim()) throw new OruError("invalid_input");
  const [t] = await db.select().from(tasks).where(eq(tasks.id, taskId));
  if (!t) throw new OruError("not_found");
  const [a] = await db
    .select()
    .from(projectWorkers)
    .where(and(eq(projectWorkers.projectId, t.projectId), eq(projectWorkers.workerId, me.id)));
  if (!a) throw forbidden();
  const [s] = await db.insert(submissions).values({ taskId, workerId: me.id, content }).returning();
  return s;
});
