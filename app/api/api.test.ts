import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { makeTestDb } from "@/db/test-db";
import { participants, payouts, projects, projectWorkers, tasks } from "@/db/schema";
import { FakeAgencyNode } from "@/lib/fake-agency-node";
import { setAgencyNodeForTests } from "@/lib/node";
import { setDbForTests } from "@/lib/session";
import { POST as approve } from "./client/submissions/[id]/approve/route";
import { POST as confirm } from "./client/payouts/[id]/confirm/route";
import { POST as submit } from "./worker/submissions/route";
import { GET as pending } from "./worker/pending/route";
import { POST as invoice } from "./worker/payouts/[id]/invoice/route";
import { GET as balance } from "./worker/balance/route";
import { POST as clientPeer } from "./client/peer/route";
import { POST as workerPeer } from "./worker/peer/route";
import { POST as openChannel } from "./agency/participants/[id]/channel/route";

const fake = new FakeAgencyNode();
const WORKER_PEER = "03" + "cd".repeat(32);
let ids: { c: string; w: string; task: string };

const call = (h: (r: Request, c?: never) => Promise<Response>, code: string, body?: unknown, id?: string) =>
  (h as (r: Request, c: unknown) => Promise<Response>)(
    new Request("http://x/api", { method: body === undefined ? "GET" : "POST", headers: { cookie: `oru_code=${code}` }, body: body === undefined ? undefined : JSON.stringify(body) }),
    { params: Promise.resolve({ id }) },
  );

beforeAll(async () => {
  const db = await makeTestDb();
  setDbForTests(db);
  setAgencyNodeForTests(fake);
  const [c] = await db.insert(participants).values({ role: "client", name: "C", inviteCode: "c1", fiberPeerId: "peer-c" }).returning();
  const [w] = await db.insert(participants).values({ role: "worker", name: "W", inviteCode: "w1" }).returning();
  const [p] = await db.insert(projects).values({ name: "P", clientId: c.id, priceCents: 100, cutBps: 1000 }).returning();
  await db.insert(projectWorkers).values({ projectId: p.id, workerId: w.id });
  const [t] = await db.insert(tasks).values({ projectId: p.id, title: "T", body: "B" }).returning();
  await db.insert(participants).values({ role: "agency", name: "A", inviteCode: "a1" });
  ids = { c: c.id, w: w.id, task: t.id };
  fake.setBudget("peer-c", 150);
});

describe("api routes", () => {
  it("rejects wrong role and unauthenticated", async () => {
    expect((await call(approve, "w1", {}, "x")).status).toBe(403);
    expect((await call(approve, "nope", {}, "x")).status).toBe(401);
  });

  it("happy path ends with 90 cents paid; low budget gives top_up_budget", async () => {
    const s1 = await (await call(submit, "w1", { taskId: ids.task, content: "one" })).json();
    const s2 = await (await call(submit, "w1", { taskId: ids.task, content: "two" })).json();

    const ok = await call(approve, "c1", {}, s1.id);
    expect(ok.status).toBe(200);
    const { payoutId, clientInvoice } = await ok.json();
    // 150 budget - 100 pending < 100
    const low = await call(approve, "c1", {}, s2.id);
    expect(low.status).toBe(400);
    expect(await low.json()).toEqual({ error: "top_up_budget" });

    const db = (await import("@/lib/session")).getDbForRoutes();
    const [row] = await db.select().from(payouts).where(eq(payouts.id, payoutId));
    fake.markPaid(row.clientPaymentHash!);
    expect(clientInvoice).toBe(row.clientInvoice);
    expect((await (await call(confirm, "c1", {}, payoutId)).json()).state).toBe("queued");

    const pend = await (await call(pending, "w1")).json();
    expect(pend).toEqual([{ payoutId, netCents: 90 }]);
    expect((await call(workerPeer, "w1", { pubkey: WORKER_PEER })).status).toBe(200);
    // C1: the invoice must ask for exactly the net amount, in oUSD, payable to the worker's own node
    const wrong = fake.makeInvoice({ cents: 100_000, payee: WORKER_PEER }).invoice;
    const r0 = await call(invoice, "w1", { invoice: wrong }, payoutId);
    expect(r0.status).toBe(400);
    expect(await r0.json()).toEqual({ error: "invalid_invoice" });
    const good = fake.makeInvoice({ cents: 90, payee: WORKER_PEER }).invoice;
    const inv = await call(invoice, "w1", { invoice: good }, payoutId);
    expect(inv.status).toBe(200);

    const bal = await (await call(balance, "w1")).json();
    expect(bal.paidCents).toBe(90);
    expect(bal.payouts[0].paymentHash).toBeTruthy();
    await db.update(participants).set({ fiberPeerId: null }).where(eq(participants.id, ids.w)); // next test starts without a peer
  });

  it("worker peer stores pubkey; agency opens a payout channel to it", async () => {
    expect((await call(workerPeer, "c1", { pubkey: "02abababababababababababababababababababababababababababababababab" })).status).toBe(403);
    expect((await call(workerPeer, "w1", {})).status).toBe(400);
    expect((await call(workerPeer, "w1", { pubkey: "02w" })).status).toBe(400);
    expect((await call(openChannel, "a1", { cents: 2000 }, ids.w)).status).toBe(400); // no fiberPeerId yet
    expect((await call(workerPeer, "w1", { pubkey: "02abababababababababababababababababababababababababababababababab" })).status).toBe(200);
    expect((await call(openChannel, "w1", { cents: 2000 }, ids.w)).status).toBe(403);
    expect((await call(openChannel, "a1", { cents: 2000 }, ids.c)).status).toBe(400); // not a worker
    expect((await call(openChannel, "a1", { cents: 100_001 }, ids.w)).status).toBe(400); // over cap
    expect((await call(openChannel, "a1", { cents: 0 }, ids.w)).status).toBe(400);
    const r = await call(openChannel, "a1", { cents: 2000 }, ids.w);
    expect(await r.json()).toEqual({ ok: true });
    expect(fake.opened).toEqual([{ pubkey: "02abababababababababababababababababababababababababababababababab", cents: 2000 }]);
  });

  it("client peer validates the pubkey", async () => {
    const good = "03" + "ab".repeat(32);
    expect((await call(clientPeer, "w1", { peerId: good })).status).toBe(403);
    expect((await call(clientPeer, "c1", {})).status).toBe(400);
    expect((await call(clientPeer, "c1", { peerId: "03zz" })).status).toBe(400);
    expect((await call(clientPeer, "c1", { peerId: "04" + "ab".repeat(32) })).status).toBe(400);
    expect((await call(clientPeer, "c1", { peerId: good })).status).toBe(200);
  });
});
