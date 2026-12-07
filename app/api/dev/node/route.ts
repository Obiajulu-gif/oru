import { FakeAgencyNode } from "@/lib/fake-agency-node";
import { getAgencyNode } from "@/lib/node";
import { runPayouts } from "@/lib/payouts/service";
import { getDbForRoutes } from "@/lib/session";

// DEV ONLY: exists only when ORU_FAKE_NODE=1. Forces fake-node payment failures for local verification.
// POST {failNext?: number, runPayouts?: number} -> arms failures, then runs the payout loop N times.
export async function POST(req: Request) {
  if (process.env.ORU_FAKE_NODE !== "1") return Response.json({ error: "not_found" }, { status: 404 });
  const node = getAgencyNode();
  if (!(node instanceof FakeAgencyNode)) return Response.json({ error: "not_found" }, { status: 404 });
  const b = (await req.json().catch(() => ({}))) ?? {};
  if (Number.isInteger(b.failNext)) node.failNextPayments(b.failNext);
  const results = [];
  for (let i = 0; i < (Number.isInteger(b.runPayouts) ? b.runPayouts : 0); i++) results.push(await runPayouts(getDbForRoutes(), node));
  return Response.json({ ok: true, results });
}
