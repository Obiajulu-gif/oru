import { tasks } from "@/db/schema";
import { OruError } from "@/lib/payouts/service";
import { handle } from "@/lib/session";

export const POST = handle("agency", async ({ req, db }) => {
  const { projectId, title, body } = (await req.json()) ?? {};
  if (typeof projectId !== "string" || typeof title !== "string" || typeof body !== "string") throw new OruError("invalid_input");
  const [t] = await db.insert(tasks).values({ projectId, title, body }).returning();
  return t;
});
