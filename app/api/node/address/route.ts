import { getNodeHost, peerIdFromPubkey } from "@/lib/node-host";
import { getDbForRoutes } from "@/lib/session";

// Public: the browser wallet's dial address for the agency node.
export async function GET() {
  const pubkey = process.env.NEXT_PUBLIC_AGENCY_PUBKEY ?? "";
  const host = await getNodeHost(getDbForRoutes());
  if (!host || !pubkey) return Response.json({ error: "node_offline" }, { status: 503 });
  return Response.json({ wss: `/dns4/${host}/tcp/443/wss/p2p/${peerIdFromPubkey(pubkey)}` }, { headers: { "cache-control": "no-store" } });
}
