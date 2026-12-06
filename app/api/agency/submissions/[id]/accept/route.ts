import { acceptFronted, runPayouts } from "@/lib/payouts/service";
import { handle } from "@/lib/session";

export const POST = handle("agency", async ({ db, node, id }) => {
  const r = await acceptFronted(db, id);
  await runPayouts(db, node);
  return r;
});
