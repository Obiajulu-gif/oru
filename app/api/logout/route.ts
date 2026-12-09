export function POST() {
  return Response.json({ ok: true }, { headers: { "set-cookie": "oru_code=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0" } });
}
