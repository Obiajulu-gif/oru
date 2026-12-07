import { describe, expect, it } from "vitest";
import { walletSupport } from "./wallet-support";

const CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
const EDGE = CHROME + " Edg/120.0.0.0";
const FIREFOX = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:120.0) Gecko/20100101 Firefox/120.0";
const SAFARI = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15";

describe("walletSupport", () => {
  it("accepts Chrome and Edge when isolated", () => {
    expect(walletSupport(CHROME, true)).toBe("ok");
    expect(walletSupport(EDGE, true)).toBe("ok");
  });
  it("rejects Firefox and Safari", () => {
    expect(walletSupport(FIREFOX, true)).toBe("unsupported");
    expect(walletSupport(SAFARI, true)).toBe("unsupported");
  });
  it("rejects Chrome without isolation", () => {
    expect(walletSupport(CHROME, false)).toBe("unsupported");
  });
});
