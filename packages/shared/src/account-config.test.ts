import { describe, expect, it } from "vitest";
import {
  accountImportListSchema,
  accountRemovalCandidateSchema,
  accountRemoveRequestSchema,
  accountRemoveResultSchema,
} from "./schemas.js";
import { ACCOUNT_ORIGINS } from "./status.js";

describe("account config sync contracts", () => {
  it("exposes config and manual account origins", () => {
    expect(ACCOUNT_ORIGINS).toEqual(["config", "manual"]);
  });

  it("defaults account removal requests to local-only removal", () => {
    expect(accountRemoveRequestSchema.parse({})).toEqual({});
    expect(accountRemoveRequestSchema.parse({ removeConfigRow: true })).toEqual({
      removeConfigRow: true,
    });
    expect(accountRemoveRequestSchema.safeParse({ removeConfigRow: "true" }).success).toBe(false);
  });

  it("validates removal results and import list additions", () => {
    expect(
      accountRemoveResultSchema.parse({
        accountId: "account-1",
        label: "Alpha",
        provider: "spaceship",
        origin: "config",
        domainCount: 3,
        configRow: { removed: true, file: "spaceship.csv", row: 2 },
      }),
    ).toMatchObject({ origin: "config", configRow: { removed: true, row: 2 } });

    const list = accountImportListSchema.parse({
      directory: "/data/accounts",
      files: [],
      removedAccounts: [
        {
          accountId: "account-2",
          provider: "hostinger",
          label: "Beta",
          mode: "read_only",
          status: "error",
          accountBlocked: true,
          domainCount: 12,
          lastListSyncAt: null,
        },
      ],
      removalBlockedReason: null,
    });
    expect(list.removedAccounts).toHaveLength(1);
    expect(list.removalBlockedReason).toBeNull();
    expect(
      accountRemovalCandidateSchema.safeParse({
        accountId: "account-2",
        provider: "hostinger",
        label: "Beta",
        mode: "read_only",
        status: "error",
        accountBlocked: false,
        domainCount: -1,
        lastListSyncAt: null,
      }).success,
    ).toBe(false);
  });
});
