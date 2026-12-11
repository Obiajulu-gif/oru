import { hasCronSecret } from "@/lib/cron-auth";
import { setNodeHost } from "@/lib/node-host";
import { getDbForRoutes } from "@/lib/session";

// Called by the agency machine's gateway whenever its tunnel host changes.
export async function POST(req: Request) {
  if (!hasCronSecret(req)) return Response.json({ error: "unauthenticated" }, { status: 401 });
  const { host } = (await req.json().catch(() => ({}))) as { host?: unknown };
  if (typeof host !== "string" || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host)) return Response.json({ error: "invalid_input" }, { status: 400 });
  await setNodeHost(getDbForRoutes(), host);
  return Response.json({ ok: true });
}
