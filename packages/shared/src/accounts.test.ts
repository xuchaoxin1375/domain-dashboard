import { describe, expect, it } from "vitest";
import {
  ACCOUNT_FILTER_FIELD_CONFIGS,
  ACCOUNT_FILTER_FIELD_MAP,
  type AccountFilterState,
  accountFilterConditionSummary,
  MAX_ACCOUNT_FILTER_CONDITIONS,
  parseAccountFilterCondition,
  parseAccountFilterParams,
  serializeAccountFilterParams,
  validateAccountFilterCondition,
} from "./account-filters.js";
import { sortAccounts } from "./accounts.js";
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

function queryParams(search: string) {
  const entries = new Map<string, string[]>();
  for (const part of search.replace(/^\?/, "").split("&")) {
    if (!part) continue;
    const [rawKey = "", ...rest] = part.split("=");
    const key = decodeURIComponent(rawKey.replace(/\+/g, " "));
    const value = decodeURIComponent(rest.join("=").replace(/\+/g, " "));
    const list = entries.get(key) ?? [];
    list.push(value);
    entries.set(key, list);
  }
  return {
    get: (name: string) => entries.get(name)?.[0] ?? null,
    getAll: (name: string) => entries.get(name) ?? [],
  };
}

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

  it("parses account export query defaults, condition filters and repeatable column values", () => {
    expect(accountExportQuerySchema.parse({})).toEqual({ sort: "provider", order: "asc" });
    expect(
      accountExportQuerySchema.parse({
        q: "  alpha  ",
        match: "any",
        condition: ["provider:equals:spaceship", "account:contains:Alpha", "account:contains:a:b"],
        sort: "email",
        order: "desc",
      }),
    ).toEqual({
      q: "alpha",
      match: "any",
      condition: ["provider:equals:spaceship", "account:contains:Alpha", "account:contains:a:b"],
      sort: "email",
      order: "desc",
    });
    expect(
      accountExportQuerySchema.parse({
        condition: "provider:equals:hostinger",
        kind: "mock",
      }),
    ).toEqual({
      condition: ["provider:equals:hostinger"],
      sort: "provider",
      order: "asc",
    });
    expect(
      accountExportQuerySchema.parse({
        provider: "spaceship",
        status: "attention",
        sync: "fresh",
      }),
    ).toEqual({
      provider: ["spaceship"],
      status: ["attention"],
      sync: ["fresh"],
      sort: "provider",
      order: "asc",
    });
    expect(
      accountExportQuerySchema.parse({
        accountId: ["a1", "a2"],
        provider: ["spaceship", "openprovider"],
        status: ["attention", "unknown"],
        sync: ["fresh", "paused"],
      }),
    ).toEqual({
      accountId: ["a1", "a2"],
      provider: ["spaceship", "openprovider"],
      status: ["attention", "unknown"],
      sync: ["fresh", "paused"],
      sort: "provider",
      order: "asc",
    });
    expect(
      accountExportQuerySchema.parse({
        provider: "",
        status: "",
        sync: "",
        accountId: "",
        sort: "",
        order: "",
      }),
    ).toEqual({
      sort: "",
      order: "",
    });
    for (const invalid of [
      { provider: "unknown" },
      { provider: ["spaceship", "unknown"] },
      { accountId: "x".repeat(81) },
      { accountId: ["a1", "x".repeat(81)] },
      { status: "bogus" },
      { sync: "affected" },
      { match: "all maybe" },
      { condition: "" },
      { condition: "provider:equals:spaceship:extra" },
      { condition: "provider:equals:spaceship", match: "bogus" },
      { condition: ["account:contains:"] },
      { condition: ["account:contains"] },
      { condition: ["account:bogus:alpha"] },
      { condition: ["provider:contains:spaceship"] },
      { condition: ["provider:equals:bogus"] },
      { condition: [`account:contains:${"x".repeat(201)}`] },
      {
        condition: Array.from(
          { length: MAX_ACCOUNT_FILTER_CONDITIONS + 1 },
          () => "account:contains:alpha",
        ),
      },
      { sort: "tld" },
      { order: "up" },
    ]) {
      expect(accountExportQuerySchema.safeParse(invalid).success, JSON.stringify(invalid)).toBe(
        false,
      );
    }
  });
});

describe("account sorting", () => {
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

  it("sorts account status by displayed status and keeps identity tie-breaking", () => {
    const rows = [
      row("unknown-z", { label: "Zulu", status: "unknown" }),
      row("blocked", { label: "Bravo", status: "error", lastErrorCode: "PROVIDER_AUTH" }),
      row("error", { label: "Charlie", status: "error" }),
      row("normal-b", { label: "Beta", status: "connected" }),
      row("normal-a", { label: "Alpha", status: "connected" }),
      row("unknown-a", { label: "Delta", status: "unknown" }),
    ];
    expect(sortAccounts(rows, "status", "asc").map((item) => item.id)).toEqual([
      "normal-a",
      "normal-b",
      "blocked",
      "error",
      "unknown-a",
      "unknown-z",
    ]);
    expect(sortAccounts(rows, "status", "desc").map((item) => item.id)).toEqual([
      "unknown-a",
      "unknown-z",
      "error",
      "blocked",
      "normal-a",
      "normal-b",
    ]);
  });
});

describe("account filter condition model", () => {
  it("exposes the four fields with operators and enum options", () => {
    expect(ACCOUNT_FILTER_FIELD_CONFIGS.map((config) => config.field)).toEqual([
      "account",
      "provider",
      "status",
      "sync",
    ]);
    expect(ACCOUNT_FILTER_FIELD_MAP.account.operators).toEqual([
      "contains",
      "equals",
      "startsWith",
      "endsWith",
    ]);
    expect(ACCOUNT_FILTER_FIELD_MAP.account.defaultOperator).toBe("contains");
    expect(ACCOUNT_FILTER_FIELD_MAP.provider.operators).toEqual(["equals"]);
    expect(ACCOUNT_FILTER_FIELD_MAP.status.options.map((option) => option.value)).toEqual([
      "normal",
      "auth_failed",
      "error",
      "unknown",
      "attention",
    ]);
    expect(ACCOUNT_FILTER_FIELD_MAP.sync.options.map((option) => option.value)).toEqual([
      "participating",
      "paused",
      "auth_blocked",
      "fresh",
    ]);
    expect(ACCOUNT_FILTER_FIELD_MAP).not.toHaveProperty("kind");
  });

  it("parses condition strings with colons in values and validates strictly", () => {
    expect(parseAccountFilterCondition("account:contains: a:b ")).toEqual({
      field: "account",
      operator: "contains",
      value: "a:b",
    });
    expect(parseAccountFilterCondition("provider:equals:spaceship")).toEqual({
      field: "provider",
      operator: "equals",
      value: "spaceship",
    });
    expect(parseAccountFilterCondition("status:equals:attention")).toEqual({
      field: "status",
      operator: "equals",
      value: "attention",
    });
    for (const invalid of [
      "provider",
      "provider:equals",
      ":equals:x",
      "provider:equals",
      "kind:equals:live",
      "account:equals:",
      "account:equals:   ",
      `account:contains:${"x".repeat(201)}`,
      "provider:contains:spaceship",
      "status:equals:bogus",
      "sync:equals:affected",
    ]) {
      expect(parseAccountFilterCondition(invalid), invalid).toBeNull();
      expect(validateAccountFilterCondition(invalid), invalid).not.toBeNull();
    }
    expect(validateAccountFilterCondition("account:startsWith:alpha")).toBeNull();
  });

  it("parses condition URL params, normalizes match and leaves column-layer params to the column layer", () => {
    const parsed = parseAccountFilterParams(
      queryParams(
        "condition=provider%3Aequals%3Aspaceship&condition=account%3Acontains%3Aa%3Ab&condition=bogus&match=any",
      ),
    );
    expect(parsed).toEqual({
      match: "any",
      conditions: [
        { field: "provider", operator: "equals", value: "spaceship" },
        { field: "account", operator: "contains", value: "a:b" },
      ],
    });
    expect(
      parseAccountFilterParams(queryParams("condition=provider:equals:spaceship&match=wat")),
    ).toEqual({
      match: "all",
      conditions: [{ field: "provider", operator: "equals", value: "spaceship" }],
    });
    // 旧单值 provider/status/sync 现由列头层解析，条件层只读 condition/match。
    expect(parseAccountFilterParams(queryParams("status=attention&kind=mock"))).toEqual({
      match: "all",
      conditions: [],
    });
    expect(
      parseAccountFilterParams(
        queryParams("provider=hostinger&status=auth_failed&sync=fresh&kind=mock"),
      ),
    ).toEqual({
      match: "all",
      conditions: [],
    });
    expect(
      parseAccountFilterParams(
        queryParams("provider=bogus&status=unknown&sync=affected&kind=live"),
      ),
    ).toEqual({
      match: "all",
      conditions: [],
    });
    expect(parseAccountFilterParams(queryParams("condition=bogus&provider=spaceship"))).toEqual({
      match: "all",
      conditions: [],
    });
    expect(
      parseAccountFilterParams(
        queryParams(
          Array.from({ length: 7 }, (_, index) => `condition=account:contains:row${index}`).join(
            "&",
          ),
        ),
      ),
    ).toEqual({
      match: "all",
      conditions: Array.from({ length: 5 }, (_, index) => ({
        field: "account",
        operator: "contains",
        value: `row${index}`,
      })),
    });
  });

  it("round-trips serialize and parse without emitting match=all or match for one condition", () => {
    const anyState: AccountFilterState = {
      match: "any",
      conditions: [
        { field: "account", operator: "startsWith", value: "alpha" },
        { field: "sync", operator: "equals", value: "fresh" },
      ],
    };
    const params = serializeAccountFilterParams(anyState);
    expect(params).toEqual({
      match: "any",
      condition: ["account:startsWith:alpha", "sync:equals:fresh"],
    });
    expect(
      parseAccountFilterParams({
        get: (name) => (name === "match" ? (params.match ?? null) : null),
        getAll: (name) => (name === "condition" ? params.condition : []),
      }),
    ).toEqual(anyState);

    const single = serializeAccountFilterParams({
      match: "any",
      conditions: [{ field: "provider", operator: "equals", value: "spaceship" }],
    });
    expect(single).toEqual({
      match: undefined,
      condition: ["provider:equals:spaceship"],
    });
    expect(
      parseAccountFilterParams({
        get: (name) => (name === "match" ? (single.match ?? null) : null),
        getAll: (name) => (name === "condition" ? single.condition : []),
      }),
    ).toEqual({
      match: "all",
      conditions: [{ field: "provider", operator: "equals", value: "spaceship" }],
    });
    expect(serializeAccountFilterParams({ match: "all", conditions: [] })).toEqual({
      match: undefined,
      condition: [],
    });
  });

  it("summarizes conditions with field labels, operators and enum labels", () => {
    expect(
      accountFilterConditionSummary({
        field: "provider",
        operator: "equals",
        value: "spaceship",
      }),
    ).toBe("注册商 等于 Spaceship");
    expect(
      accountFilterConditionSummary({
        field: "status",
        operator: "equals",
        value: "attention",
      }),
    ).toBe("连接状态 等于 异常（认证失败/需要处理）");
    expect(
      accountFilterConditionSummary({
        field: "account",
        operator: "endsWith",
        value: "prod",
      }),
    ).toBe("账号 结尾是 prod");
  });
});
