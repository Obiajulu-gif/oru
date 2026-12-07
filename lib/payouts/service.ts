import { and, eq, gt, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { participants, payouts, projects, submissions, tasks } from "@/db/schema";
import type { AgencyNode } from "@/lib/agency-node";
import { splitFee } from "@/lib/money";
import { next, type PayoutState } from "@/lib/payouts/machine";

/** Expected business error; API routes map `code` to HTTP 400. */
export class OruError extends Error {
  constructor(public code: string) {
    super(code);
    this.name = "OruError";
  }
}

// No db.transaction(): neon-http has none. Every write is a single guarded statement
// (insert ... on conflict do nothing, or update ... where state = <expected>).

async function loadSubmission(db: Db, submissionId: string) {
  const [row] = await db
    .select({ sub: submissions, project: projects, client: participants })
    .from(submissions)
    .innerJoin(tasks, eq(tasks.id, submissions.taskId))
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .innerJoin(participants, eq(participants.id, projects.clientId))
    .where(eq(submissions.id, submissionId));
  if (!row) throw new OruError("not_found");
  return row;
}

const payoutFor = async (db: Db, submissionId: string) =>
  (await db.select().from(payouts).where(eq(payouts.submissionId, submissionId)))[0];

/** submitted|approved -> approved. Fails only if the submission is (or just became) rejected. */
async function markApproved(db: Db, submissionId: string) {
  const r = await db
    .update(submissions)
    .set({ status: "approved" })
    .where(and(eq(submissions.id, submissionId), inArray(submissions.status, ["submitted", "approved"])))
    .returning({ id: submissions.id });
  if (!r.length) throw new OruError("not_submitted");
}

export async function approveSubmission(db: Db, node: AgencyNode, submissionId: string) {
  const { sub, project, client } = await loadSubmission(db, submissionId);
  if (project.fronted) throw new OruError("project_is_fronted");
  if (sub.status === "rejected") throw new OruError("not_submitted");

  let payout = await payoutFor(db, submissionId);
  if (!payout) {
    // ponytail: check-then-insert, so two approvals for *different* submissions racing
    // can both pass; needs a per-client lock/reservation row if that matters.
    const budget = client.fiberPeerId ? await node.clientBudgetCents(client.fiberPeerId) : 0;
    const [{ pending }] = await db
      .select({ pending: sql<number>`coalesce(sum(${payouts.grossCents}), 0)::int` })
      .from(payouts)
      .innerJoin(submissions, eq(submissions.id, payouts.submissionId))
      .innerJoin(tasks, eq(tasks.id, submissions.taskId))
      .innerJoin(projects, eq(projects.id, tasks.projectId))
      .where(and(eq(projects.clientId, client.id), eq(payouts.state, "approved")));
    if (budget - Number(pending) < project.priceCents) throw new OruError("top_up_budget");

    await markApproved(db, submissionId);
    const split = splitFee(project.priceCents, project.cutBps);
    await db
      .insert(payouts)
      .values({ submissionId, state: "approved", ...split })
      .onConflictDoNothing({ target: payouts.submissionId });
    payout = (await payoutFor(db, submissionId))!;
  }

  if (!payout.clientInvoice) {
    // Concurrent callers may both create an invoice; only the first stored one is ever shown.
    const inv = await node.createInvoice(payout.grossCents, `oru payout ${payout.id}`);
    await db
      .update(payouts)
      .set({ clientInvoice: inv.invoice, clientPaymentHash: inv.paymentHash, updatedAt: new Date() })
      .where(and(eq(payouts.id, payout.id), isNull(payouts.clientInvoice)));
    payout = (await payoutFor(db, submissionId))!;
  }
  return { payoutId: payout.id, clientInvoice: payout.clientInvoice! };
}

export async function rejectSubmission(db: Db, submissionId: string): Promise<void> {
  const r = await db
    .update(submissions)
    .set({ status: "rejected" })
    .where(and(eq(submissions.id, submissionId), ne(submissions.status, "approved")))
    .returning({ id: submissions.id });
  if (r.length) return;
  const [s] = await db.select().from(submissions).where(eq(submissions.id, submissionId));
  throw new OruError(s ? "already_approved" : "not_found");
}

async function getPayout(db: Db, payoutId: string) {
  const [p] = await db.select().from(payouts).where(eq(payouts.id, payoutId));
  if (!p) throw new OruError("not_found");
  return p;
}

export async function confirmClientPayment(db: Db, node: AgencyNode, payoutId: string): Promise<PayoutState> {
  const p = await getPayout(db, payoutId);
  const state = p.state as PayoutState;
  if (state !== "approved" || !p.clientPaymentHash) return state;
  if ((await node.invoiceStatus(p.clientPaymentHash)) !== "Paid") return state;
  const funded = next(state, "client_paid", p.attempts);
  // With a worker invoice already attached we stop at `funded`; runPayouts claims it
  // (funded + worker_invoiced -> paying) itself, so nothing sits in `paying` unclaimed.
  const target = p.workerInvoice ? funded : next(funded, "no_worker_invoice", p.attempts);
  const [u] = await db
    .update(payouts)
    .set({ state: target, updatedAt: new Date() })
    .where(and(eq(payouts.id, payoutId), eq(payouts.state, "approved")))
    .returning({ state: payouts.state });
  return (u ?? (await getPayout(db, payoutId))).state as PayoutState;
}

export async function acceptFronted(db: Db, submissionId: string) {
  const { sub, project } = await loadSubmission(db, submissionId);
  if (!project.fronted) throw new OruError("project_not_fronted");
  if (sub.status === "rejected") throw new OruError("not_submitted");
  await markApproved(db, submissionId);
  const split = splitFee(project.priceCents, project.cutBps);
  await db
    .insert(payouts)
    .values({ submissionId, state: next("approved", "fronted", 0), fronted: true, owedCents: split.grossCents, ...split })
    .onConflictDoNothing({ target: payouts.submissionId });
  return { payoutId: (await payoutFor(db, submissionId))!.id };
}

export async function attachWorkerInvoice(db: Db, payoutId: string, invoice: string, expiresAt: Date): Promise<void> {
  const r = await db
    .update(payouts)
    .set({ workerInvoice: invoice, workerInvoiceExpiresAt: expiresAt, updatedAt: new Date() })
    .where(and(eq(payouts.id, payoutId), inArray(payouts.state, ["approved", "funded", "queued"]), isNull(payouts.workerInvoice))) // never overwrite an attached invoice
    .returning({ id: payouts.id });
  if (!r.length) throw new OruError("cannot_attach_invoice");
}

export async function runPayouts(db: Db, node: AgencyNode, now = new Date()) {
  let paid = 0;
  let failed = 0;
  const due = await db
    .select()
    .from(payouts)
    .where(and(inArray(payouts.state, ["funded", "queued"]), isNotNull(payouts.workerInvoice)));

  for (const c of due) {
    if (c.workerInvoiceExpiresAt && c.workerInvoiceExpiresAt <= now) {
      await db
        .update(payouts)
        .set({ workerInvoice: null, workerInvoiceExpiresAt: null, state: "queued", updatedAt: new Date() })
        .where(and(eq(payouts.id, c.id), eq(payouts.state, c.state), eq(payouts.workerInvoice, c.workerInvoice!)));
      continue;
    }

    // Compare-and-set claim: only the caller that gets the row back pays it.
    const [p] = await db
      .update(payouts)
      .set({ state: next(c.state as PayoutState, "worker_invoiced", c.attempts), updatedAt: new Date() })
      .where(
        and(
          eq(payouts.id, c.id),
          eq(payouts.state, c.state),
          isNotNull(payouts.workerInvoice),
          or(isNull(payouts.workerInvoiceExpiresAt), gt(payouts.workerInvoiceExpiresAt, now)),
        ),
      )
      .returning();
    if (!p) continue;
    const paying = and(eq(payouts.id, p.id), eq(payouts.state, "paying"));

    let res: Awaited<ReturnType<AgencyNode["payInvoice"]>>;
    try {
      res = await node.payInvoice(p.workerInvoice!);
    } catch (e) {
      // Node unreachable: back to queued, invoice kept (same payment hash, so a retry can't double-pay).
      await db
        .update(payouts)
        .set({ state: next("paying", "node_down", p.attempts), lastError: String(e), updatedAt: new Date() })
        .where(paying);
      break;
    }

    if (res.ok) {
      await db
        .update(payouts)
        .set({ state: next("paying", "pay_ok", p.attempts), workerPaymentHash: res.paymentHash, lastError: null, updatedAt: new Date() })
        .where(paying);
      paid++;
    } else {
      const attempts = p.attempts + 1;
      await db
        .update(payouts)
        .set({ state: next("paying", "pay_err", attempts), attempts, lastError: res.error ?? "payment failed", updatedAt: new Date() })
        .where(paying);
      failed++;
    }
  }
  return { paid, failed };
}

export async function retryFailed(db: Db, payoutId: string): Promise<void> {
  const r = await db
    .update(payouts)
    .set({ state: next("failed", "retry", 0), attempts: 0, updatedAt: new Date() })
    .where(and(eq(payouts.id, payoutId), eq(payouts.state, "failed")))
    .returning({ id: payouts.id });
  if (!r.length) throw new OruError("not_failed");
}

export async function pendingForWorker(db: Db, workerId: string) {
  return db
    .select({ payoutId: payouts.id, netCents: payouts.netCents })
    .from(payouts)
    .innerJoin(submissions, eq(submissions.id, payouts.submissionId))
    .where(and(eq(submissions.workerId, workerId), inArray(payouts.state, ["funded", "queued"]), isNull(payouts.workerInvoice)));
}
