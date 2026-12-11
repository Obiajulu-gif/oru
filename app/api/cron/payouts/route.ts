import { timingSafeEqual } from "node:crypto";
import { confirmPendingClientPayments, runPayouts } from "@/lib/payouts/service";
import { getDbForRoutes } from "@/lib/session";
import { getAgencyNode } from "@/lib/node";

// One payout sweep. Serverless hosts (Vercel) have no background loop, so the agency
// server calls this every few seconds with `Authorization: Bearer $CRON_SECRET`.
export const maxDuration = 60;

function authorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

export async function GET(req: Request) {
  if (!authorized(req)) return Response.json({ error: "unauthenticated" }, { status: 401 });
  const [db, node] = [getDbForRoutes(), getAgencyNode()];
  // Client paid but its confirm call never landed. A failure here must not stop worker payouts.
  await confirmPendingClientPayments(db, node).catch((e) => console.error("confirm sweep", e));
  await runPayouts(db, node);
  return Response.json({ ok: true });
}
