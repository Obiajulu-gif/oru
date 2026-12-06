import { describe, it, expect } from "vitest";
import { makeTestDb } from "@/db/test-db";
import { participants, projects, tasks, submissions, payouts } from "@/db/schema";

async function seed(db: Awaited<ReturnType<typeof makeTestDb>>) {
  const [c] = await db.insert(participants).values({ role: "client", name: "C", inviteCode: "c1" }).returning();
  const [w] = await db.insert(participants).values({ role: "worker", name: "W", inviteCode: "w1" }).returning();
  const [p] = await db.insert(projects).values({ name: "P", clientId: c.id, priceCents: 100 }).returning();
  const [t] = await db.insert(tasks).values({ projectId: p.id, title: "T", body: "B" }).returning();
  const [s] = await db.insert(submissions).values({ taskId: t.id, workerId: w.id, content: "x" }).returning();
  return { c, p, s };
}

describe("schema", () => {
  it("rejects two payouts for the same submission", async () => {
    const db = await makeTestDb();
    const { s } = await seed(db);
    const row = { submissionId: s.id, state: "pending", grossCents: 100, cutCents: 10, netCents: 90 };
    await db.insert(payouts).values(row);
    await expect(db.insert(payouts).values(row)).rejects.toThrow();
  });

  it("rejects price_cents = 0", async () => {
    const db = await makeTestDb();
    const { c } = await seed(db);
    await expect(
      db.insert(projects).values({ name: "Z", clientId: c.id, priceCents: 0 }),
    ).rejects.toThrow();
  });
});
