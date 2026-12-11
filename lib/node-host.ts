import { createHash } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { settings } from "@/db/schema";

// The agency node runs behind a tunnel whose public host can change. The node machine
// registers its current host here (POST /api/node/register); the app reads it at runtime.
let cache: { host: string; at: number } | undefined;

export async function getNodeHost(db: Db): Promise<string | undefined> {
  if (cache && Date.now() - cache.at < 10_000) return cache.host;
  const [row] = await db.select().from(settings).where(eq(settings.key, "node_host"));
  if (row) cache = { host: row.value, at: Date.now() };
  return row?.value;
}

export async function setNodeHost(db: Db, host: string) {
  await db
    .insert(settings)
    .values({ key: "node_host", value: host })
    .onConflictDoUpdate({ target: settings.key, set: { value: host, updatedAt: sql`now()` } });
  cache = { host, at: Date.now() };
}

/** libp2p/tentacle peer id: base58(0x1220 || sha256(compressed pubkey)). */
export function peerIdFromPubkey(pubkey: string): string {
  const h = createHash("sha256").update(Buffer.from(pubkey.replace(/^0x/, ""), "hex")).digest();
  const A = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let n = BigInt("0x1220" + h.toString("hex"));
  let s = "";
  while (n > BigInt(0)) {
    s = A[Number(n % BigInt(58))] + s;
    n /= BigInt(58);
  }
  return s;
}
