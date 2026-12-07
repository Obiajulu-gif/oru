export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && !process.env.DATABASE_URL && process.env.ORU_LOCAL_DB === "1") {
    const { ensureDb } = await import("@/db/client");
    await ensureDb();
  }
}
