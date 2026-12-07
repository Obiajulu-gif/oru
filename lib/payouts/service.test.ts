import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { makeTestDb } from "@/db/test-db";
import type { Db } from "@/db/client";
import { participants, payouts, projects, submissions, tasks } from "@/db/schema";
import { FAKE_UDT, FakeAgencyNode } from "@/lib/fake-agency-node";
import {
  acceptFronted,
  approveSubmission,
  attachWorkerInvoice,
  confirmClientPayment,
  confirmPendingClientPayments,
  pendingForWorker,
  rejectSubmission,
  retryFailed,
  runPayouts,
} from "@/lib/payouts/service";

let db: Db;
let fake: FakeAgencyNode;
const HOUR = 3600_000;
const later = (ms: number) => new Date(Date.now() + ms);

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
  const [w] = await db
    .insert(participants)
    .values({ role: "worker", name: "W", inviteCode: `w-${tag}`, fiberPeerId: "02" + tag.replace(/-/g, "").padEnd(64, "0") })
    .returning();
  workerPeer = w.fiberPeerId!;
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

let workerPeer: string;
/** A valid worker invoice for the payout: net amount, oUSD, payable to the worker. */
async function winv(payoutId: string, o: { cents?: number; payee?: string; expiresAt?: Date; udtScript?: typeof FAKE_UDT } = {}) {
  const p = await getPayout(payoutId);
  return fake.makeInvoice({ cents: p.netCents, payee: workerPeer, ...o }).invoice;
}
async function attach(payoutId: string, o: Parameters<typeof winv>[1] = {}) {
  const invoice = await winv(payoutId, o);
  await attachWorkerInvoice(db, fake, payoutId, invoice);
  return invoice;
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
    const inv = await attach(id);
    expect((await getPayout(id)).workerInvoiceExpiresAt).toEqual((await fake.parseInvoice(inv)).expiresAt) // expiry from the invoice;
    expect(await runPayouts(db, fake)).toEqual({ paid: 1, failed: 0 });
    expect((await getPayout(id)).state).toBe("paid");
    expect(fake.paid).toEqual([inv]);
    expect(await runPayouts(db, fake)).toEqual({ paid: 0, failed: 0 });
    expect(fake.paid).toEqual([inv]);
  });

  it("concurrent runPayouts never pays a payout twice", async () => {
    const { subs } = await seed({ n: 3 });
    const invs = [];
    for (const s of subs) invs.push(await attach(await queuedPayout(s.id)));
    await Promise.all([runPayouts(db, fake), runPayouts(db, fake)]);
    expect([...fake.paid].sort()).toEqual(invs.sort());
  });

  it("expired worker invoice is cleared, not paid, and asked for again", async () => {
    const { subs, worker } = await seed();
    const id = await queuedPayout(subs[0].id);
    await attach(id);
    await runPayouts(db, fake, later(2 * HOUR));
    expect(await getPayout(id)).toMatchObject({ state: "queued", workerInvoice: null, attempts: 0 });
    expect(fake.paid).toEqual([]);
    expect(await pendingForWorker(db, worker.id)).toEqual([{ payoutId: id, netCents: 90 }]);
  });

  it("a second worker invoice never overwrites the first", async () => {
    const { subs } = await seed();
    const id = await queuedPayout(subs[0].id);
    const first = await attach(id);
    await expect(attach(id)).rejects.toMatchObject({ code: "cannot_attach_invoice" });
    expect((await getPayout(id)).workerInvoice).toBe(first);
  });

  it("three pay errors end failed; retryFailed requeues with attempts 0", async () => {
    const { subs } = await seed();
    const id = await queuedPayout(subs[0].id);
    fake.failNextPayments(3);
    await attach(id); // kept across failed attempts
    for (let i = 0; i < 3; i++) await runPayouts(db, fake);
    expect(await getPayout(id)).toMatchObject({ state: "failed", attempts: 3 });
    await retryFailed(db, id);
    expect(await getPayout(id)).toMatchObject({ state: "queued", attempts: 0 });
  });

  it("node down loses nothing: stays queued, then pays when back", async () => {
    const { subs } = await seed();
    const id = await queuedPayout(subs[0].id);
    const inv = await attach(id);
    fake.setDown(true);
    await expect(runPayouts(db, fake)).resolves.toEqual({ paid: 0, failed: 0 });
    expect(await getPayout(id)).toMatchObject({ state: "queued", attempts: 0 });
    fake.setDown(false);
    await runPayouts(db, fake);
    expect((await getPayout(id)).state).toBe("paid");
    expect(fake.paid).toEqual([inv]);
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
    const inv = await attach(payoutId);
    await runPayouts(db, fake);
    expect((await getPayout(payoutId)).state).toBe("paid");
    expect(fake.paid).toEqual([inv]);
  });

  it("client pays after worker invoice is attached: funded, then runPayouts pays", async () => {
    const { subs } = await seed();
    const { payoutId } = await approveSubmission(db, fake, subs[0].id);
    const inv = await attach(payoutId);
    fake.markPaid((await getPayout(payoutId)).clientPaymentHash!);
    expect(await confirmClientPayment(db, fake, payoutId)).toBe("funded");
    await runPayouts(db, fake);
    expect((await getPayout(payoutId)).state).toBe("paid");
    expect(fake.paid).toEqual([inv]);
  });

  // C1
  it("worker invoice must be for the net amount, in oUSD, payable to the worker", async () => {
    const { subs } = await seed();
    const id = await queuedPayout(subs[0].id);
    const otherUdt = { ...FAKE_UDT, hash_type: "data1" as const };
    for (const bad of [
      { cents: 100_000 },
      { cents: 89 },
      { udtScript: otherUdt },
      { udtScript: { ...FAKE_UDT, args: "0x" + "33".repeat(32) } },
      { payee: "02" + "cd".repeat(32) },
      { expiresAt: later(-1000) },
    ]) {
      await expect(attach(id, bad)).rejects.toMatchObject({ code: "invalid_invoice" });
    }
    await expect(attachWorkerInvoice(db, fake, id, "not-an-invoice")).rejects.toMatchObject({ code: "invalid_invoice" });
    expect((await getPayout(id)).workerInvoice).toBeNull();
    const good = await attach(id, { payee: "0x" + workerPeer.toUpperCase() }); // payee compare is case/0x-insensitive
    expect((await getPayout(id)).workerInvoice).toBe(good);
  });

  // I1
  it("a payout stuck in paying for over 2 minutes is requeued and paid once", async () => {
    const { subs } = await seed();
    const id = await queuedPayout(subs[0].id);
    const inv = await attach(id);
    await db.update(payouts).set({ state: "paying", updatedAt: new Date(Date.now() - 60_000) }).where(eq(payouts.id, id));
    expect(await runPayouts(db, fake)).toEqual({ paid: 0, failed: 0 }); // 1 min: may still be in progress
    expect((await getPayout(id)).state).toBe("paying");
    await db.update(payouts).set({ updatedAt: new Date(Date.now() - 3 * 60_000) }).where(eq(payouts.id, id));
    expect(await runPayouts(db, fake)).toEqual({ paid: 1, failed: 0 });
    expect(await getPayout(id)).toMatchObject({ state: "paid", workerInvoice: inv });
    expect(fake.paid).toEqual([inv]);
  });

  // I2
  it("background confirm completes a client payment whose confirm call never landed", async () => {
    const { subs } = await seed({ n: 2 });
    const { payoutId } = await approveSubmission(db, fake, subs[0].id);
    const { payoutId: old } = await approveSubmission(db, fake, subs[1].id);
    await confirmPendingClientPayments(db, fake);
    expect((await getPayout(payoutId)).state).toBe("approved"); // not paid yet
    fake.markPaid((await getPayout(payoutId)).clientPaymentHash!);
    fake.markPaid((await getPayout(old)).clientPaymentHash!);
    await db.update(payouts).set({ updatedAt: new Date(Date.now() - 25 * HOUR) }).where(eq(payouts.id, old));
    await confirmPendingClientPayments(db, fake);
    expect((await getPayout(payoutId)).state).toBe("queued");
    expect((await getPayout(old)).state).toBe("approved"); // outside the 24h window
  });

  it("background confirm skips a row whose invoice lookup throws and still confirms the rest", async () => {
    const { subs } = await seed({ n: 2 });
    const { payoutId: bad } = await approveSubmission(db, fake, subs[0].id);
    const { payoutId: good } = await approveSubmission(db, fake, subs[1].id);
    const badHash = (await getPayout(bad)).clientPaymentHash!;
    fake.markPaid((await getPayout(good)).clientPaymentHash!);
    const node = Object.create(fake);
    node.invoiceStatus = (h: string) => (h === badHash ? Promise.reject(new Error("invoice not found")) : fake.invoiceStatus(h));
    await confirmPendingClientPayments(db, node);
    expect((await getPayout(bad)).state).toBe("approved");
    expect((await getPayout(good)).state).toBe("queued");
  });

  // I3
  it("an expired client invoice is replaced on the next approve; a live one is kept", async () => {
    const { subs } = await seed();
    const a = await approveSubmission(db, fake, subs[0].id);
    expect(await approveSubmission(db, fake, subs[0].id)).toEqual(a);
    fake.setInvoiceStatus((await getPayout(a.payoutId)).clientPaymentHash!, "Expired");
    const [b, c] = await Promise.all([approveSubmission(db, fake, subs[0].id), approveSubmission(db, fake, subs[0].id)]);
    expect(b.clientInvoice).not.toBe(a.clientInvoice);
    const p = await getPayout(a.payoutId);
    expect(p).toMatchObject({ state: "approved", clientInvoice: b.clientInvoice });
    expect(c.clientInvoice).toBe(p.clientInvoice); // racing callers converge on the stored invoice
    expect(fake.invoiceAmount(p.clientInvoice!)).toBe(100);
    fake.markPaid(p.clientPaymentHash!);
    expect(await confirmClientPayment(db, fake, a.payoutId)).toBe("queued");
  });

  // I4
  it.each([
    ["none", { state: "queued", workerInvoice: null }],
    ["Failed", { state: "queued", workerInvoice: null }],
    ["Created", { state: "queued", workerInvoice: "kept" }],
    ["Inflight", { state: "queued", workerInvoice: "kept" }],
    ["Success", { state: "paid", workerInvoice: "kept" }],
  ] as const)("expired worker invoice with payment %s", async (status, want) => {
    const { subs } = await seed();
    const id = await queuedPayout(subs[0].id);
    const inv = await attach(id);
    const { paymentHash } = await fake.parseInvoice(inv);
    if (status !== "none") fake.setPaymentStatus(paymentHash, status);
    await runPayouts(db, fake, later(2 * HOUR));
    const p = await getPayout(id);
    expect(p).toMatchObject({ state: want.state, workerInvoice: want.workerInvoice === "kept" ? inv : null });
    if (status === "Success") expect(p.workerPaymentHash).toBe(paymentHash);
    expect(fake.paid).toEqual([]); // never sent again
  });
});
