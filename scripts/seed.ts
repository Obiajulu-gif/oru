// Usage: ORU_LOCAL_DB=1 npx tsx scripts/seed.ts   (stop the dev server first; PGlite is single-process)
// With DATABASE_URL set it seeds Neon instead. Expects a fresh database.
import { randomBytes } from "node:crypto";
import { ensureDb } from "../db/client";
import { participants, projects, projectWorkers, tasks } from "../db/schema";

async function main() {
  const db = await ensureDb();
  // Each code is its own secret: knowing one code must not reveal another.
  const mk = (role: string, name: string) => ({ role, name, inviteCode: `${role}-${name.toLowerCase()}-${randomBytes(6).toString("hex")}` });

  const [agency] = await db.insert(participants).values(mk("agency", "Agency")).returning();
  const [client] = await db.insert(participants).values(mk("client", "Client")).returning();
  const workers = await db.insert(participants).values([mk("worker", "Ada"), mk("worker", "Bayo"), mk("worker", "Chi")]).returning();

  const [project] = await db.insert(projects).values({ name: "Demo project", clientId: client.id, priceCents: 50, cutBps: 1000 }).returning();
  await db.insert(projectWorkers).values(workers.map((w) => ({ projectId: project.id, workerId: w.id })));
  await db.insert(tasks).values(
    ["Label 10 images", "Transcribe a clip", "Summarise an article", "Check 5 addresses", "Tag a product list"].map((title) => ({
      projectId: project.id,
      title,
      body: `${title}. Send your result when done.`,
    })),
  );

  console.log("Invite codes (log in at /login):");
  for (const p of [agency, client, ...workers]) console.log(`  ${p.role.padEnd(6)} ${p.name.padEnd(7)} ${p.inviteCode}`);
}

main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
