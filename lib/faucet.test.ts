import { afterEach, describe, expect, it } from "vitest";
import { makeTestDb } from "@/db/test-db";
import { settings } from "@/db/schema";
import { claimTestFunds } from "@/lib/faucet";

const addr = "ckt1qzda0cr08m85hc8jlnfp3zer7xulejywt49kt2rr0vthywaa50xwsqgmwz42r8uvmuvexft59rlhwdcm5n9rfuscd6xse";

describe("faucet guards", () => {
  afterEach(() => { delete process.env.ORU_FAUCET_KEY; });

  it("is off without a key", async () => {
    await expect(claimTestFunds(await makeTestDb(), "p1", addr, 1000, 0)).rejects.toThrow("faucet_unavailable");
  });

  it("refuses a bad address and a second claim", async () => {
    process.env.ORU_FAUCET_KEY = "0x" + "11".repeat(32);
    const db = await makeTestDb();
    await expect(claimTestFunds(db, "p1", "not-an-address", 1000, 0)).rejects.toThrow("invalid_input");
    await db.insert(settings).values({ key: "faucet:p1", value: addr });
    await expect(claimTestFunds(db, "p1", addr, 1000, 0)).rejects.toThrow("faucet_used");
  });
});
