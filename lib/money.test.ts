import { describe, expect, it } from "vitest";
import { formatCents, splitFee } from "@/lib/money";

describe("splitFee", () => {
  it("splits gross into cut and net", () => {
    expect(splitFee(100, 1000)).toEqual({ grossCents: 100, cutCents: 10, netCents: 90 });
    expect(splitFee(35, 1000)).toEqual({ grossCents: 35, cutCents: 3, netCents: 32 }); // cut floors
    expect(splitFee(1, 0)).toEqual({ grossCents: 1, cutCents: 0, netCents: 1 });
  });
  it("rejects bad input", () => {
    expect(() => splitFee(0, 1000)).toThrow(RangeError);
    expect(() => splitFee(1.5, 1000)).toThrow(RangeError);
    expect(() => splitFee(100, 5001)).toThrow(RangeError);
  });
});

describe("formatCents", () => {
  it("formats dollars", () => {
    expect(formatCents(125)).toBe("$1.25");
  });
});
