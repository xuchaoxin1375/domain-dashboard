import { describe, expect, it } from "vitest";
import {
  type AccountFilterState,
  EMPTY_ACCOUNT_FILTERS,
  filterAccounts,
  sortAccounts,
} from "./accounts.js";
import {
  type AccountSummary,
  accountExportQuerySchema,
  accountProfileSchema,
  accountProfileSourcesSchema,
  accountSummarySchema,
  accountSyncPausedBatchRequestSchema,
  accountSyncPausedBatchResponseSchema,
} from "./schemas.js";
import { SPACESHIP_CAPABILITIES } from "./status.js";

const baseTimestamp = "2026-12-19T00:00:00.000Z";

function accountSummary(overrides: Record<string, unknown> = {}) {
  return {
    id: "account-1",
    provider: "spaceship",
    kind: "live",
    label: "Alpha",
    profile: { loginName: null, email: null, name: null, externalId: null },
    profileSources: { loginName: null, email: null, name: null, externalId: null },
    status: "connected",
    capabilities: SPACESHIP_CAPABILITIES,
    domainCount: 3,
    domainInventory: [],
    syncPaused: false,
    lastErrorCode: null,
    lastErrorMessage: null,
    lastErrorAt: null,
    lastCheckedAt: baseTimestamp,
    lastListSyncAt: baseTimestamp,
    createdAt: baseTimestamp,
    updatedAt: baseTimestamp,
    ...overrides,
  };
}

describe("account sync paused batch contracts", () => {
  it("accepts batch pause and resume requests", () => {
    expect(
      accountSyncPausedBatchRequestSchema.parse({ accountIds: ["a", "b"], paused: true }),
    ).toEqual({ accountIds: ["a", "b"], paused: true });
    expect(accountSyncPausedBatchRequestSchema.parse({ accountIds: ["a"], paused: false })).toEqual(
      { accountIds: ["a"], paused: false },
    );
    expect(
      accountSyncPausedBatchRequestSchema.safeParse({
        accountIds: Array.from({ length: 200 }, (_, index) => `account-${index}`),
        paused: true,
      }).success,
    ).toBe(true);
  });

  it("rejects missing, empty, oversized or non-string account IDs", () => {
    expect(
      accountSyncPausedBatchRequestSchema.safeParse({ accountIds: [], paused: true }).success,
    ).toBe(false);
    expect(
      accountSyncPausedBatchRequestSchema.safeParse({
        accountIds: Array.from({ length: 201 }, (_, index) => `account-${index}`),
        paused: true,
      }).success,
    ).toBe(false);
    expect(
      accountSyncPausedBatchRequestSchema.safeParse({ accountIds: ["ok", ""], paused: true })
        .success,
    ).toBe(false);
    expect(
      accountSyncPausedBatchRequestSchema.safeParse({ accountIds: [42], paused: true }).success,
    ).toBe(false);
    expect(accountSyncPausedBatchRequestSchema.safeParse({ paused: true }).success).toBe(false);
  });

  it("rejects missing or non-boolean paused state", () => {
    expect(accountSyncPausedBatchRequestSchema.safeParse({ accountIds: ["a"] }).success).toBe(
      false,
    );
    expect(
      accountSyncPausedBatchRequestSchema.safeParse({ accountIds: ["a"], paused: "true" }).success,
    ).toBe(false);
    expect(
      accountSyncPausedBatchRequestSchema.safeParse({ accountIds: ["a"], paused: 1 }).success,
    ).toBe(false);
  });

  it("validates updated account summaries in batch responses", () => {
    expect(
      accountSyncPausedBatchResponseSchema.parse({
        updated: [accountSummary({ syncPaused: true })],
      }).updated[0],
    ).toMatchObject({ id: "account-1", syncPaused: true });
    expect(accountSummarySchema.safeParse(accountSummary({ syncPaused: "yes" })).success).toBe(
      false,
    );
    expect(accountSyncPausedBatchResponseSchema.safeParse({ updated: "nope" }).success).toBe(false);
  });
});

describe("account profile and export query contracts", () => {
  it("requires all four nullable profile keys and validates lengths", () => {
    const empty = { loginName: null, email: null, name: null, externalId: null };
    expect(accountProfileSchema.parse(empty)).toEqual(empty);
    expect(
      accountProfileSchema.safeParse({
        loginName: "x".repeat(320),
        email: null,
        name: null,
        externalId: null,
      }).success,
    ).toBe(true);
    expect(
      accountProfileSchema.safeParse({
        loginName: "x".repeat(321),
        email: null,
        name: null,
        externalId: null,
      }).success,
    ).toBe(false);
    expect(
      accountProfileSchema.safeParse({
        loginName: "",
        email: null,
        name: null,
        externalId: null,
      }).success,
    ).toBe(false);
    expect(
      accountProfileSchema.safeParse({
        loginName: null,
        email: null,
        name: null,
      }).success,
    ).toBe(false);
    expect(accountSummarySchema.safeParse(accountSummary()).success).toBe(true);
    const { profile: _profile, ...withoutProfile } = accountSummary();
    expect(accountSummarySchema.safeParse(withoutProfile).success).toBe(false);
    const { profileSources: _profileSources, ...withoutProfileSources } = accountSummary();
    expect(accountSummarySchema.safeParse(withoutProfileSources).success).toBe(false);
    const sources = { loginName: "config", email: "api", name: null, externalId: "api" };
    expect(accountProfileSourcesSchema.parse(sources)).toEqual(sources);
    expect(accountProfileSourcesSchema.safeParse({ ...sources, email: "manual" }).success).toBe(
      false,
    );
    expect(
      accountProfileSourcesSchema.safeParse({ loginName: null, email: null, name: null }).success,
    ).toBe(false);
  });

  it("parses account export query defaults, empty values and rejects invalid enums", () => {
    expect(accountExportQuerySchema.parse({})).toEqual({ sort: "provider", order: "asc" });
    expect(
      accountExportQuerySchema.parse({
        q: "  alpha  ",
        provider: "openprovider",
        kind: "live",
        status: "auth_failed",
        sync: "fresh",
        sort: "email",
        order: "desc",
      }),
    ).toEqual({
      q: "alpha",
      provider: "openprovider",
      kind: "live",
      status: "auth_failed",
      sync: "fresh",
      sort: "email",
      order: "desc",
    });
    expect(
      accountExportQuerySchema.parse({
        provider: "",
        kind: "",
        status: "",
        sync: "",
        sort: "",
        order: "",
      }),
    ).toEqual({
      provider: "",
      kind: "",
      status: "",
      sync: "",
      sort: "",
      order: "",
    });
    for (const invalid of [
      { provider: "unknown" },
      { kind: "other" },
      { status: "bogus" },
      { sync: "affected" },
      { sort: "tld" },
      { order: "up" },
    ]) {
      expect(accountExportQuerySchema.safeParse(invalid).success).toBe(false);
    }
  });
});

describe("account list filtering and sorting", () => {
  const base: AccountSummary = {
    id: "base",
    provider: "spaceship",
    kind: "live",
    label: "Base",
    profile: { loginName: null, email: null, name: null, externalId: null },
    profileSources: { loginName: null, email: null, name: null, externalId: null },
    status: "connected",
    capabilities: SPACESHIP_CAPABILITIES,
    domainCount: 0,
    domainInventory: [],
    syncPaused: false,
    lastErrorCode: null,
    lastErrorMessage: null,
    lastErrorAt: null,
    lastCheckedAt: baseTimestamp,
    lastListSyncAt: baseTimestamp,
    createdAt: baseTimestamp,
    updatedAt: baseTimestamp,
  };

  function row(id: string, overrides: Partial<AccountSummary> = {}): AccountSummary {
    return {
      ...base,
      id,
      label: id,
      ...overrides,
    };
  }

  function filters(overrides: Partial<AccountFilterState> = {}): AccountFilterState {
    return { ...EMPTY_ACCOUNT_FILTERS, ...overrides };
  }

  it("matches search keywords against all profile fields alongside label/id/provider", () => {
    const rows = [
      row("id-1", {
        label: "Alpha Label",
        profile: {
          loginName: "login-alpha",
          email: "alpha@example.com",
          name: "Alpha Studio",
          externalId: "ext-100",
        },
      }),
      row("id-2", {
        label: "Beta",
        profile: {
          loginName: "login-beta",
          email: "beta@example.com",
          name: "Beta LLC",
          externalId: "ext-200",
        },
      }),
    ];
    const ids = (q: string) =>
      filterAccounts(rows, filters({ q }), 0, Date.parse(baseTimestamp)).map((item) => item.id);
    expect(ids("login-beta")).toEqual(["id-2"]);
    expect(ids("ALPHA@EXAMPLE")).toEqual(["id-1"]);
    expect(ids("Beta LLC")).toEqual(["id-2"]);
    expect(ids("ext-100")).toEqual(["id-1"]);
    expect(ids("id-2")).toEqual(["id-2"]);
  });

  it("sorts profile fields with localeCompare and identity as tie-breaker", () => {
    const rows = [
      row("b", {
        label: "Bravo",
        profile: { loginName: "zed", email: "b@example.com", name: null, externalId: "2" },
      }),
      row("a", {
        label: "Alpha",
        profile: { loginName: null, email: "a@example.com", name: "Same", externalId: "10" },
      }),
      row("c", {
        label: "Charlie",
        profile: { loginName: "amy", email: null, name: "Same", externalId: "1" },
      }),
    ];
    expect(sortAccounts(rows, "email", "asc").map((item) => item.id)).toEqual(["c", "a", "b"]);
    expect(sortAccounts(rows, "email", "desc").map((item) => item.id)).toEqual(["b", "a", "c"]);
    expect(sortAccounts(rows, "loginName", "asc").map((item) => item.id)).toEqual(["a", "c", "b"]);
    expect(sortAccounts(rows, "externalId", "asc").map((item) => item.id)).toEqual(["c", "b", "a"]);
    expect(sortAccounts(rows, "name", "asc").map((item) => item.id)).toEqual(["b", "a", "c"]);
    expect(sortAccounts(rows, "name", "desc").map((item) => item.id)).toEqual(["a", "c", "b"]);
  });

  it("applies status and sync filters shared with the accounts page", () => {
    const now = Date.parse("2026-12-19T00:30:00.000Z");
    const rows = [
      row("fresh", { lastListSyncAt: "2026-12-19T00:00:00.000Z" }),
      row("old", { lastListSyncAt: "2026-12-18T00:00:00.000Z" }),
      row("paused", { syncPaused: true }),
      row("auth", { status: "error", lastErrorCode: "PROVIDER_AUTH" }),
    ];
    const ids = (overrides: Partial<AccountFilterState>, skipFreshMinutes = 60) =>
      filterAccounts(rows, filters(overrides), skipFreshMinutes, now).map((item) => item.id);
    expect(ids({ sync: "fresh" })).toEqual(["fresh"]);
    expect(ids({ sync: "paused" })).toEqual(["paused"]);
    expect(ids({ sync: "auth_blocked" })).toEqual(["auth"]);
    expect(ids({ sync: "participating" })).toEqual(["old"]);
    expect(ids({ status: "attention" })).toEqual(["auth"]);
    expect(ids({ sync: "fresh" }, 0)).toEqual([]);
  });
});
