import { and, eq } from "drizzle-orm";
import { projects, submissions, tasks, participants } from "@/db/schema";
import { handle } from "@/lib/session";

/** Submitted work on fronted projects, awaiting "Accept & pay". Optional ?projectId= filter. */
export const GET = handle("agency", async ({ req, db }) => {
  const projectId = new URL(req.url).searchParams.get("projectId");
  const where = and(eq(projects.fronted, true), eq(submissions.status, "submitted"), projectId ? eq(projects.id, projectId) : undefined);
  return db
    .select({
      id: submissions.id,
      projectId: projects.id,
      projectName: projects.name,
      taskTitle: tasks.title,
      workerName: participants.name,
      content: submissions.content,
      priceCents: projects.priceCents,
      createdAt: submissions.createdAt,
    })
    .from(submissions)
    .innerJoin(tasks, eq(tasks.id, submissions.taskId))
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .innerJoin(participants, eq(participants.id, submissions.workerId))
    .where(where);
});
