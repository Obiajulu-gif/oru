import { describe, expect, it } from "vitest";
import { next } from "@/lib/payouts/machine";

describe("payout state machine", () => {
  it.each([
    ["approved", "client_paid", "funded"],
    ["approved", "fronted", "funded"],
    ["funded", "no_worker_invoice", "queued"],
    ["funded", "worker_invoiced", "paying"],
    ["queued", "worker_invoiced", "paying"],
    ["paying", "pay_ok", "paid"],
    ["paying", "invoice_expired", "queued"],
    ["paying", "node_down", "queued"],
    ["failed", "retry", "queued"],
  ] as const)("%s + %s -> %s", (from, event, to) => {
    expect(next(from, event, 0)).toBe(to);
  });

  it("pay_err retries while attempts < 3", () => {
    expect(next("paying", "pay_err", 1)).toBe("queued");
    expect(next("paying", "pay_err", 2)).toBe("queued");
  });

  it("pay_err fails at 3 attempts", () => {
    expect(next("paying", "pay_err", 3)).toBe("failed");
    expect(next("paying", "pay_err", 4)).toBe("failed");
  });

  it("node_down leaves attempts alone (no failure count)", () => {
    expect(next("paying", "node_down", 3)).toBe("queued");
  });

  it("throws on pairs not in the table", () => {
    expect(() => next("paid", "pay_ok", 0)).toThrow("bad transition paid+pay_ok");
    expect(() => next("approved", "pay_ok", 0)).toThrow("bad transition approved+pay_ok");
    expect(() => next("failed", "pay_ok", 0)).toThrow(Error);
    expect(() => next("paid", "retry", 0)).toThrow(Error);
  });
});
