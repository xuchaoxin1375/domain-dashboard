import { describe, expect, it } from "vitest";
import { settingsSchema, settingsUpdateSchema } from "./settings.js";
import { syncRunCreateRequestSchema } from "./sync-runs.js";

describe("shared settings contract", () => {
  it("validates settings and updates within bounds", () => {
    expect(
      settingsSchema.parse({
        sync: { skipFreshMinutes: 0 },
        accounts: { directory: "/data/accounts" },
      }),
    ).toEqual({
      sync: { skipFreshMinutes: 0 },
      accounts: { directory: "/data/accounts" },
    });
    expect(
      settingsSchema.parse({
        sync: { skipFreshMinutes: 1440 },
        accounts: { directory: "~/deploy_configs/domain_accounts" },
      }),
    ).toEqual({
      sync: { skipFreshMinutes: 1440 },
      accounts: { directory: "~/deploy_configs/domain_accounts" },
    });
    expect(settingsUpdateSchema.parse({ sync: { skipFreshMinutes: 60 } })).toEqual({
      sync: { skipFreshMinutes: 60 },
    });
    expect(
      settingsUpdateSchema.parse({
        sync: { skipFreshMinutes: 60 },
        accounts: { directory: "/data/accounts" },
      }),
    ).toEqual({
      sync: { skipFreshMinutes: 60 },
      accounts: { directory: "/data/accounts" },
    });
    for (const payload of [
      { sync: { skipFreshMinutes: -1 } },
      { sync: { skipFreshMinutes: 1441 } },
      { sync: { skipFreshMinutes: 1.5 } },
      { sync: { skipFreshMinutes: "60" } },
      { sync: {} },
      { accounts: {} },
      { accounts: { directory: "" } },
      { accounts: { directory: "x".repeat(4097) } },
      { accounts: { directory: 123 } },
      {},
      { sync: { skipFreshMinutes: 60, unknown: true } },
      { accounts: { directory: "/data/accounts", unknown: true } },
      { sync: { skipFreshMinutes: 60 }, unknown: {} },
    ]) {
      expect(settingsUpdateSchema.safeParse(payload).success).toBe(false);
    }
  });

  it("keeps omitted sync run skip threshold undefined for server defaults", () => {
    expect(syncRunCreateRequestSchema.parse({})).toEqual({});
    expect(syncRunCreateRequestSchema.parse(undefined)).toEqual({});
    expect(syncRunCreateRequestSchema.parse({ skipFreshMinutes: 0 })).toEqual({
      skipFreshMinutes: 0,
    });
    expect(syncRunCreateRequestSchema.safeParse({ skipFreshMinutes: 1441 }).success).toBe(false);
  });
});
