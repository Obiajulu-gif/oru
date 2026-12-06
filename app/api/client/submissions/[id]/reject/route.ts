import { rejectSubmission } from "@/lib/payouts/service";
import { assertClientOwnsSubmission, handle } from "@/lib/session";

export const POST = handle("client", async ({ db, me, id }) => {
  await assertClientOwnsSubmission(db, me, id);
  await rejectSubmission(db, id);
  return { ok: true };
});
