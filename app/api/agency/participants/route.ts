import { ne } from "drizzle-orm";
import { participants } from "@/db/schema";
import { handle } from "@/lib/session";

/** Clients and workers (no invite codes) for the agency's new-project form. */
export const GET = handle("agency", ({ db }) =>
  db.select({ id: participants.id, role: participants.role, name: participants.name }).from(participants).where(ne(participants.role, "agency")),
);
