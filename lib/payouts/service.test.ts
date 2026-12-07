import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { makeTestDb } from "@/db/test-db";
import type { Db } from "@/db/client";
import { participants, payouts, projects, submissions, tasks } from "@/db/schema";
import { FakeAgencyNode } from "@/lib/fake-agency-node";
import {
  acceptFronted,
  approveSubmission,
  attachWorkerInvoice,
  confirmClientPayment,
  pendingForWorker,
  rejectSubmission,
  retryFailed,
  runPayouts,
} from "@/lib/payouts/service";

let db: Db;
let fake: FakeAgencyNode;
const future = () => new Date(Date.now() + 3600_000);

beforeAll(async () => {
  db = await makeTestDb();
});
beforeEach(async () => {
  fake = new FakeAgencyNode();
  await db.delete(payouts); // one shared db; payouts is a leaf table, so this isolates runPayouts
});

/** Fresh client/worker/project per test; `n` submissions on one task. */
async function seed(opts: { budget?: number; n?: number; fronted?: boolean } = {}) {
  const tag = crypto.randomUUID();
  const [c] = await db
    .insert(participants)
    .values({ role: "client", name: "C", inviteCode: `c-${tag}`, fiberPeerId: `peer-${tag}` })
    .returning();
  const [w] = await db.insert(participants).values({ role: "worker", name: "W", inviteCode: `w-${tag}` }).returning();
  const [p] = await db
    .insert(projects)
    .values({ name: "P", clientId: c.id, priceCents: 100, cutBps: 1000, fronted: opts.fronted ?? false })
    .returning();
  const [t] = await db.insert(tasks).values({ projectId: p.id, title: "T", body: "B" }).returning();
  const subs = [];
  for (let i = 0; i < (opts.n ?? 1); i++) {
    const [s] = await db.insert(submissions).values({ taskId: t.id, workerId: w.id, content: `x${i}` }).returning();
    subs.push(s);
  }
  fake.setBudget(c.fiberPeerId!, opts.budget ?? 1000);
  return { client: c, worker: w, subs };
}

const getPayout = async (id: string) => (await db.select().from(payouts).where(eq(payouts.id, id)))[0];

/** approve -> client pays -> queued */
async function queuedPayout(submissionId: string) {
  const { payoutId } = await approveSubmission(db, fake, submissionId);
  const p = await getPayout(payoutId);
  fake.markPaid(p.clientPaymentHash!);
  expect(await confirmClientPayment(db, fake, payoutId)).toBe("queued");
  return payoutId;
}

describe("payout service", () => {
  it("approve creates an approved payout with fee split and a client invoice for gross", async () => {
    const { subs } = await seed();
    const { payoutId, clientInvoice } = await approveSubmission(db, fake, subs[0].id);
    const p = await getPayout(payoutId);
    expect(p).toMatchObject({ state: "approved", grossCents: 100, cutCents: 10, netCents: 90, clientInvoice });
    expect(fake.invoiceAmount(clientInvoice)).toBe(100);
  });

  it("approve twice returns the same payout and invoice; one row", async () => {
    const { subs } = await seed();
    const [a, b] = await Promise.all([approveSubmission(db, fake, subs[0].id), approveSubmission(db, fake, subs[0].id)]);
    const c = await approveSubmission(db, fake, subs[0].id);
    expect(b).toEqual(a);
    expect(c).toEqual(a);
    expect(await db.select().from(payouts).where(eq(payouts.submissionId, subs[0].id))).toHaveLength(1);
  });

  it("approve with budget below price throws top_up_budget and writes no payout", async () => {
    const { subs } = await seed({ budget: 50 });
    await expect(approveSubmission(db, fake, subs[0].id)).rejects.toMatchObject({ code: "top_up_budget" });
    expect(await db.select().from(payouts).where(eq(payouts.submissionId, subs[0].id))).toHaveLength(0);
  });

  it("pending approved gross counts against the budget", async () => {
    const { subs } = await seed({ budget: 150, n: 2 });
    await approveSubmission(db, fake, subs[0].id);
    await expect(approveSubmission(db, fake, subs[1].id)).rejects.toMatchObject({ code: "top_up_budget" });
  });

  it("approve rejected throws not_submitted; reject approved throws already_approved", async () => {
    const { subs } = await seed({ n: 2 });
    await rejectSubmission(db, subs[0].id);
    await expect(approveSubmission(db, fake, subs[0].id)).rejects.toMatchObject({ code: "not_submitted" });
    await approveSubmission(db, fake, subs[1].id);
    await expect(rejectSubmission(db, subs[1].id)).rejects.toMatchObject({ code: "already_approved" });
  });

  it("client pays, worker invoice attached, runPayouts pays it once", async () => {
    const { subs } = await seed();
    const id = await queuedPayout(subs[0].id);
    await attachWorkerInvoice(db, id, "winv-1", future());
    expect(await runPayouts(db, fake)).toEqual({ paid: 1, failed: 0 });
    expect((await getPayout(id)).state).toBe("paid");
    expect(fake.paid).toEqual(["winv-1"]);
    expect(await runPayouts(db, fake)).toEqual({ paid: 0, failed: 0 });
    expect(fake.paid).toEqual(["winv-1"]);
  });

  it("concurrent runPayouts never pays a payout twice", async () => {
    const { subs } = await seed({ n: 3 });
    for (const [i, s] of subs.entries()) await attachWorkerInvoice(db, await queuedPayout(s.id), `cc-${i}`, future());
    await Promise.all([runPayouts(db, fake), runPayouts(db, fake)]);
    expect([...fake.paid].sort()).toEqual(["cc-0", "cc-1", "cc-2"]);
  });

  it("expired worker invoice is cleared, not paid, and asked for again", async () => {
    const { subs, worker } = await seed();
    const id = await queuedPayout(subs[0].id);
    const now = new Date();
    await attachWorkerInvoice(db, id, "old", new Date(now.getTime() - 1000));
    await runPayouts(db, fake, now);
    expect(await getPayout(id)).toMatchObject({ state: "queued", workerInvoice: null, attempts: 0 });
    expect(fake.paid).toEqual([]);
    expect(await pendingForWorker(db, worker.id)).toEqual([{ payoutId: id, netCents: 90 }]);
  });

  it("a second worker invoice never overwrites the first", async () => {
    const { subs } = await seed();
    const id = await queuedPayout(subs[0].id);
    await attachWorkerInvoice(db, id, "first", future());
    await expect(attachWorkerInvoice(db, id, "second", future())).rejects.toMatchObject({ code: "cannot_attach_invoice" });
    expect((await getPayout(id)).workerInvoice).toBe("first");
  });

  it("three pay errors end failed; retryFailed requeues with attempts 0", async () => {
    const { subs } = await seed();
    const id = await queuedPayout(subs[0].id);
    fake.failNextPayments(3);
    await attachWorkerInvoice(db, id, "f-0", future()); // kept across failed attempts
    for (let i = 0; i < 3; i++) await runPayouts(db, fake);
    expect(await getPayout(id)).toMatchObject({ state: "failed", attempts: 3 });
    await retryFailed(db, id);
    expect(await getPayout(id)).toMatchObject({ state: "queued", attempts: 0 });
  });

  it("node down loses nothing: stays queued, then pays when back", async () => {
    const { subs } = await seed();
    const id = await queuedPayout(subs[0].id);
    await attachWorkerInvoice(db, id, "down-1", future());
    fake.setDown(true);
    await expect(runPayouts(db, fake)).resolves.toEqual({ paid: 0, failed: 0 });
    expect(await getPayout(id)).toMatchObject({ state: "queued", attempts: 0 });
    fake.setDown(false);
    await runPayouts(db, fake);
    expect((await getPayout(id)).state).toBe("paid");
    expect(fake.paid).toEqual(["down-1"]);
  });

  it("fronted: acceptFronted funds with owed gross; approveSubmission refuses", async () => {
    const { subs } = await seed({ fronted: true, n: 2 });
    const { payoutId } = await acceptFronted(db, subs[0].id);
    expect(await getPayout(payoutId)).toMatchObject({ state: "funded", owedCents: 100, clientInvoice: null, fronted: true });
    await expect(approveSubmission(db, fake, subs[1].id)).rejects.toMatchObject({ code: "project_is_fronted" });
  });

  it("fronted payout reaches the worker and gets paid", async () => {
    const { subs, worker } = await seed({ fronted: true });
    const { payoutId } = await acceptFronted(db, subs[0].id);
    expect(await pendingForWorker(db, worker.id)).toEqual([{ payoutId, netCents: 90 }]);
    await attachWorkerInvoice(db, payoutId, "fr-1", future());
    await runPayouts(db, fake);
    expect((await getPayout(payoutId)).state).toBe("paid");
    expect(fake.paid).toEqual(["fr-1"]);
  });

  it("client pays after worker invoice is attached: funded, then runPayouts pays", async () => {
    const { subs } = await seed();
    const { payoutId } = await approveSubmission(db, fake, subs[0].id);
    await attachWorkerInvoice(db, payoutId, "early-1", future());
    fake.markPaid((await getPayout(payoutId)).clientPaymentHash!);
    expect(await confirmClientPayment(db, fake, payoutId)).toBe("funded");
    await runPayouts(db, fake);
    expect((await getPayout(payoutId)).state).toBe("paid");
    expect(fake.paid).toEqual(["early-1"]);
  });
});
