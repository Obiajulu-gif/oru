import { afterEach, describe, expect, it } from "vitest";
import { GET } from "./route";

const req = (auth?: string) => new Request("http://x/api/cron/payouts", { headers: auth ? { authorization: auth } : {} });

describe("cron payouts auth", () => {
  afterEach(() => { delete process.env.CRON_SECRET; });
  it("refuses when CRON_SECRET is unset", async () => {
    expect((await GET(req("Bearer "))).status).toBe(401);
  });
  it("refuses a wrong secret", async () => {
    process.env.CRON_SECRET = "s3cret";
    expect((await GET(req("Bearer nope"))).status).toBe(401);
    expect((await GET(req())).status).toBe(401);
  });
});
