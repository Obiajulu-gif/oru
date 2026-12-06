import { eq } from "drizzle-orm";
import { participants } from "@/db/schema";
import { getDbForRoutes } from "@/lib/session";

export async function POST(req: Request) {
  const { code } = await req.json();
  const [p] = typeof code === "string" ? await getDbForRoutes().select().from(participants).where(eq(participants.inviteCode, code)) : [];
  if (!p) return Response.json({ error: "unauthenticated" }, { status: 401 });
  return Response.json(
    { id: p.id, role: p.role, name: p.name },
    { headers: { "set-cookie": `oru_code=${encodeURIComponent(code)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000` } },
  );
}
