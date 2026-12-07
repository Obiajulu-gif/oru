import { eq } from "drizzle-orm";
import { db as realDb, type Db } from "@/db/client";
import { participants, payouts, projects, submissions, tasks } from "@/db/schema";
import type { AgencyNode } from "@/lib/agency-node";
import { getAgencyNode } from "@/lib/node";
import { OruError } from "@/lib/payouts/service";

type Participant = typeof participants.$inferSelect;
type Role = Participant["role"];

let dbOverride: Db | undefined;
export function setDbForTests(db: Db | undefined) {
  dbOverride = db;
}
export const getDbForRoutes = (): Db => dbOverride ?? realDb;

class HttpError extends Error {
  constructor(public status: number, public code: string) {
    super(code);
  }
}

export async function getParticipant(req: Request): Promise<Participant> {
  const code = /(?:^|;\s*)oru_code=([^;]+)/.exec(req.headers.get("cookie") ?? "")?.[1];
  const [p] = code ? await getDbForRoutes().select().from(participants).where(eq(participants.inviteCode, decodeURIComponent(code))) : [];
  if (!p) throw new HttpError(401, "unauthenticated");
  return p;
}

export const forbidden = () => new HttpError(403, "forbidden");

type Ctx = { params: Promise<{ id?: string }> };
type Args = { req: Request; me: Participant; db: Db; node: AgencyNode; id: string };

/** Wraps a handler: auth, role check, error mapping. */
export function handle(role: Role, fn: (a: Args) => Promise<unknown>) {
  return async (req: Request, ctx?: Ctx): Promise<Response> => {
    try {
      const me = await getParticipant(req);
      if (me.role !== role) throw forbidden();
      const id = (await ctx?.params)?.id ?? ""; // Next passes a ctx without params to static routes
      return Response.json(await fn({ req, me, db: getDbForRoutes(), node: getAgencyNode(), id }));
    } catch (e) {
      if (e instanceof HttpError) return Response.json({ error: e.code }, { status: e.status });
      if (e instanceof OruError) return Response.json({ error: e.code }, { status: 400 });
      throw e;
    }
  };
}

/** Ownership guards: unknown id -> not_found (400), someone else's -> 403. */
export async function assertClientOwnsSubmission(db: Db, me: Participant, submissionId: string) {
  const [r] = await db
    .select({ clientId: projects.clientId })
    .from(submissions)
    .innerJoin(tasks, eq(tasks.id, submissions.taskId))
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .where(eq(submissions.id, submissionId));
  if (!r) throw new OruError("not_found");
  if (r.clientId !== me.id) throw forbidden();
}

export async function assertPayoutParty(db: Db, me: Participant, payoutId: string) {
  const [r] = await db
    .select({ clientId: projects.clientId, workerId: submissions.workerId })
    .from(payouts)
    .innerJoin(submissions, eq(submissions.id, payouts.submissionId))
    .innerJoin(tasks, eq(tasks.id, submissions.taskId))
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .where(eq(payouts.id, payoutId));
  if (!r) throw new OruError("not_found");
  if ((me.role === "client" ? r.clientId : r.workerId) !== me.id) throw forbidden();
}

