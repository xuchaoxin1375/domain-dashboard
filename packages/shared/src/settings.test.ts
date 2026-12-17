import { describe, expect, it } from "vitest";
import { settingsSchema, settingsUpdateSchema } from "./settings.js";
import { PROVIDERS } from "./status.js";
import { syncRunCreateRequestSchema, syncRunSchema } from "./sync-runs.js";

describe("shared settings contract", () => {
  it("validates settings and updates within bounds", () => {
    expect(
      settingsSchema.parse({
        sync: { skipFreshMinutes: 0 },
        domains: { ignoreAuthFailedAccounts: true },
        accounts: { directory: "/data/accounts" },
      }),
    ).toEqual({
      sync: { skipFreshMinutes: 0 },
      domains: { ignoreAuthFailedAccounts: true },
      accounts: { directory: "/data/accounts" },
    });
    expect(
      settingsSchema.parse({
        sync: { skipFreshMinutes: 1440 },
        domains: { ignoreAuthFailedAccounts: false },
        accounts: { directory: "~/deploy_configs/domain_accounts" },
      }),
    ).toEqual({
      sync: { skipFreshMinutes: 1440 },
      domains: { ignoreAuthFailedAccounts: false },
      accounts: { directory: "~/deploy_configs/domain_accounts" },
    });
    expect(settingsUpdateSchema.parse({ sync: { skipFreshMinutes: 60 } })).toEqual({
      sync: { skipFreshMinutes: 60 },
    });
    expect(settingsUpdateSchema.parse({ domains: { ignoreAuthFailedAccounts: false } })).toEqual({
      domains: { ignoreAuthFailedAccounts: false },
    });
    expect(
      settingsUpdateSchema.parse({
        sync: { skipFreshMinutes: 60 },
        domains: { ignoreAuthFailedAccounts: true },
        accounts: { directory: "/data/accounts" },
      }),
    ).toEqual({
      sync: { skipFreshMinutes: 60 },
      domains: { ignoreAuthFailedAccounts: true },
      accounts: { directory: "/data/accounts" },
    });
    for (const payload of [
      { sync: { skipFreshMinutes: -1 } },
      { sync: { skipFreshMinutes: 1441 } },
      { sync: { skipFreshMinutes: 1.5 } },
      { sync: { skipFreshMinutes: "60" } },
      { sync: {} },
      { domains: {} },
      { domains: { ignoreAuthFailedAccounts: "true" } },
      { domains: { ignoreAuthFailedAccounts: 1 } },
      { accounts: {} },
      { accounts: { directory: "" } },
      { accounts: { directory: "x".repeat(4097) } },
      { accounts: { directory: 123 } },
      {},
      { sync: { skipFreshMinutes: 60, unknown: true } },
      { domains: { ignoreAuthFailedAccounts: true, unknown: true } },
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

  it("validates scoped sync run requests and exposes force on the run snapshot", () => {
    expect(
      syncRunCreateRequestSchema.parse({
        providerIds: ["spaceship", "hostinger"],
        accountIds: ["account-1"],
        force: false,
        skipFreshMinutes: 30,
      }),
    ).toEqual({
      providerIds: ["spaceship", "hostinger"],
      accountIds: ["account-1"],
      force: false,
      skipFreshMinutes: 30,
    });
    for (const payload of [
      { providerIds: [] },
      { providerIds: ["unknown-provider"] },
      {
        providerIds: Array.from({ length: PROVIDERS.length + 1 }, () => "spaceship"),
      },
      { providerIds: "spaceship" },
      { accountIds: [] },
      { force: "true" },
    ]) {
      expect(syncRunCreateRequestSchema.safeParse(payload).success).toBe(false);
    }

    const baseRun = {
      id: "run-1",
      status: "completed",
      createdAt: "2026-12-16T00:00:00.000Z",
      startedAt: "2026-12-16T00:00:00.000Z",
      finishedAt: "2026-12-16T00:00:01.000Z",
      cancelRequested: false,
      skipFreshMinutes: 0,
      summary: {
        total: 0,
        queued: 0,
        running: 0,
        succeeded: 0,
        failed: 0,
        cancelled: 0,
        skipped: 0,
      },
      lanes: [],
      items: [],
    };
    expect(syncRunSchema.safeParse(baseRun).success).toBe(false);
    expect(syncRunSchema.parse({ ...baseRun, force: true })).toMatchObject({ force: true });
  });
});
