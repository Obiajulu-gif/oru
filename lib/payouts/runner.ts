/**
 * Calls `tick` every `ms` milliseconds, never two at once. Errors are logged and the
 * next tick runs as normal. Returns a stop function.
 *
 * Used to retry queued payouts in the background: a payout whose first attempt failed
 * (for example right after the worker's wallet reconnected) keeps its invoice, so no
 * request from the worker will trigger it again.
 */
export function startPayoutRunner(tick: () => Promise<unknown>, ms: number, log: (e: unknown) => void = console.error): () => void {
  let running = false;
  const t = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await tick();
    } catch (e) {
      log(e);
    } finally {
      running = false;
    }
  }, ms);
  return () => clearInterval(t);
}
