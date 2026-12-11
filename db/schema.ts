import { sql } from "drizzle-orm";
import { boolean, check, integer, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

const id = () => uuid("id").primaryKey().default(sql`gen_random_uuid()`);
const ts = (name: string) => timestamp(name, { withTimezone: true }).notNull().defaultNow();

export const participants = pgTable(
  "participants",
  {
    id: id(),
    role: text("role").notNull(),
    name: text("name").notNull(),
    inviteCode: text("invite_code").notNull().unique(),
    fiberPeerId: text("fiber_peer_id"),
  },
  (t) => [check("participants_role_check", sql`${t.role} in ('client','agency','worker')`)],
);

export const projects = pgTable(
  "projects",
  {
    id: id(),
    name: text("name").notNull(),
    clientId: uuid("client_id").notNull().references(() => participants.id),
    priceCents: integer("price_cents").notNull(),
    cutBps: integer("cut_bps").notNull().default(1000),
    fronted: boolean("fronted").notNull().default(false),
  },
  (t) => [
    check("projects_price_check", sql`${t.priceCents} >= 1`),
    check("projects_cut_check", sql`${t.cutBps} between 0 and 5000`),
  ],
);

export const projectWorkers = pgTable(
  "project_workers",
  {
    projectId: uuid("project_id").notNull().references(() => projects.id),
    workerId: uuid("worker_id").notNull().references(() => participants.id),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.workerId] })],
);

export const tasks = pgTable("tasks", {
  id: id(),
  projectId: uuid("project_id").notNull().references(() => projects.id),
  title: text("title").notNull(),
  body: text("body").notNull(),
});

export const submissions = pgTable(
  "submissions",
  {
    id: id(),
    taskId: uuid("task_id").notNull().references(() => tasks.id),
    workerId: uuid("worker_id").notNull().references(() => participants.id),
    content: text("content").notNull(),
    status: text("status").notNull().default("submitted"),
    createdAt: ts("created_at"),
  },
  (t) => [check("submissions_status_check", sql`${t.status} in ('submitted','approved','rejected')`)],
);

export const payouts = pgTable("payouts", {
  id: id(),
  submissionId: uuid("submission_id").notNull().unique().references(() => submissions.id),
  state: text("state").notNull(),
  grossCents: integer("gross_cents").notNull(),
  cutCents: integer("cut_cents").notNull(),
  netCents: integer("net_cents").notNull(),
  clientInvoice: text("client_invoice"),
  clientPaymentHash: text("client_payment_hash"),
  workerInvoice: text("worker_invoice"),
  workerInvoiceExpiresAt: timestamp("worker_invoice_expires_at", { withTimezone: true }),
  workerPaymentHash: text("worker_payment_hash"),
  attempts: integer("attempts").notNull().default(0),
  fronted: boolean("fronted").notNull().default(false),
  owedCents: integer("owed_cents").notNull().default(0),
  lastError: text("last_error"),
  updatedAt: ts("updated_at"),
});

// Small runtime settings. "node_host": public host of the agency node gateway (changes when its tunnel restarts).
export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: ts("updated_at"),
});
