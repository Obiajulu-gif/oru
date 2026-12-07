import { afterEach, describe, expect, it, vi } from "vitest";
import { startPayoutRunner } from "@/lib/payouts/runner";

afterEach(() => vi.useRealTimers());

describe("payout runner", () => {
  it("never overlaps ticks and keeps going after an error", async () => {
    vi.useFakeTimers();
    let calls = 0;
    let release!: () => void;
    const errors: unknown[] = [];
    const stop = startPayoutRunner(
      () => {
        calls++;
        if (calls === 1) return new Promise<void>((r) => (release = r)); // slow first tick
        if (calls === 2) return Promise.reject(new Error("node down"));
        return Promise.resolve();
      },
      100,
      (e) => errors.push(e),
    );
    await vi.advanceTimersByTimeAsync(350); // 3 intervals while tick 1 is still running
    expect(calls).toBe(1);
    release();
    await vi.advanceTimersByTimeAsync(100);
    expect(calls).toBe(2);
    await vi.advanceTimersByTimeAsync(100);
    expect(calls).toBe(3);
    expect(errors).toHaveLength(1);
    stop();
    await vi.advanceTimersByTimeAsync(500);
    expect(calls).toBe(3);
  });
});
