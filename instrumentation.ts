export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (!process.env.DATABASE_URL && process.env.ORU_LOCAL_DB === "1") {
    const { ensureDb } = await import("@/db/client");
    await ensureDb();
  }
  // Retry queued payouts every 10s (long-running server only: laptop `next start` / `next dev`).
  // On Vercel the agency server calls /api/cron/payouts instead.
  if (process.env.ORU_PAYOUT_RUNNER !== "0" && !process.env.VERCEL) {
    const [{ startPayoutRunner }, { confirmPendingClientPayments, runPayouts }, { getDbForRoutes }, { getAgencyNode }] = await Promise.all([
      import("@/lib/payouts/runner"),
      import("@/lib/payouts/service"),
      import("@/lib/session"),
      import("@/lib/node"),
    ]);
    startPayoutRunner(async () => {
      const [db, node] = [getDbForRoutes(), getAgencyNode()];
      // Client paid but its confirm call never landed. A failure here must not stop worker payouts.
      await confirmPendingClientPayments(db, node).catch((e) => console.error("confirm sweep", e));
      await runPayouts(db, node);
    }, 10_000);
  }
}
