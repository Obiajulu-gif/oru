import { eq } from "drizzle-orm";
import { participants, payouts, projects, submissions, tasks } from "@/db/schema";
import { handle } from "@/lib/session";

/** Failed payouts with their last error, for the agency Retry list. */
export const GET = handle("agency", async ({ db }) =>
  db
    .select({
      id: payouts.id,
      projectName: projects.name,
      taskTitle: tasks.title,
      workerName: participants.name,
      netCents: payouts.netCents,
      attempts: payouts.attempts,
      lastError: payouts.lastError,
    })
    .from(payouts)
    .innerJoin(submissions, eq(submissions.id, payouts.submissionId))
    .innerJoin(tasks, eq(tasks.id, submissions.taskId))
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .innerJoin(participants, eq(participants.id, submissions.workerId))
    .where(eq(payouts.state, "failed")),
);
