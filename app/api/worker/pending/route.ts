import { pendingForWorker } from "@/lib/payouts/service";
import { handle } from "@/lib/session";

export const GET = handle("worker", ({ db, me }) => pendingForWorker(db, me.id));
