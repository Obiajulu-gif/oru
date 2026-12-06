import { retryFailed, runPayouts } from "@/lib/payouts/service";
import { handle } from "@/lib/session";

export const POST = handle("agency", async ({ db, node, id }) => {
  await retryFailed(db, id);
  await runPayouts(db, node);
  return { ok: true };
});
