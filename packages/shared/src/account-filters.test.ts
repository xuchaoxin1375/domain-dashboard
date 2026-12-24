import { describe, expect, it } from "vitest";
import {
  type AccountColumnFilterState,
  type AccountFilterState,
  accountColumnConditionOverlapNote,
  accountColumnFilterFacets,
  accountColumnFilterParamUpdates,
  accountColumnFilterQueryValues,
  accountColumnFilterStateFromQueryInput,
  accountColumnFilterValues,
  accountFilterStateFromQueryInput,
  accountFilterStateTouchesColumn,
  accountMatchesColumnFilterState,
  countSelectedAccountColumnFilterValues,
  filterAccounts,
  hasAccountColumnFilters,
  hasAccountFilters,
  normalizeAccountColumnFilterState,
  normalizeAccountFilterState,
  parseAccountColumnFilterParams,
  parseAccountFilterParams,
} from "./account-filters.js";
import type { AccountSummary } from "./schemas.js";
import { SPACESHIP_CAPABILITIES } from "./status.js";

const BASE_TIME = "2026-12-16T00:00:00.000Z";
const RECENT_TIME = "2026-12-16T11:30:00.000Z";
const OLD_TIME = "2026-12-16T09:00:00.000Z";
const NOW = Date.parse("2026-12-16T12:00:00.000Z");

function account(
  overrides: Partial<AccountSummary> & Pick<AccountSummary, "id" | "provider" | "label">,
): AccountSummary {
  const { id, provider, label, ...rest } = overrides;
  return {
    id,
    provider,
    label,
    kind: "live",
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
    lastCheckedAt: BASE_TIME,
    lastListSyncAt: OLD_TIME,
    createdAt: BASE_TIME,
    updatedAt: BASE_TIME,
    ...rest,
  };
}

const rows: AccountSummary[] = [
  account({ id: "s-normal", provider: "spaceship", label: "Space Normal" }),
  account({
    id: "h-auth",
    provider: "hostinger",
    label: "Host Auth",
    status: "error",
    lastErrorCode: "PROVIDER_AUTH",
  }),
  account({
    id: "o-error",
    provider: "openprovider",
    label: "Open Error",
    status: "error",
    lastErrorCode: "PROVIDER_DOWN",
    syncPaused: true,
  }),
  account({
    id: "s-unknown",
    provider: "spaceship",
    label: "Space Unknown",
    status: "unknown",
  }),
  account({
    id: "n-fresh",
    provider: "namesilo",
    label: "Name Fresh",
    lastListSyncAt: RECENT_TIME,
  }),
  account({
    id: "m-mock",
    provider: "spaceship",
    label: "Mock Space",
    kind: "mock",
  }),
];

function state(
  conditions: AccountFilterState["conditions"],
  match: AccountFilterState["match"] = "all",
): AccountFilterState {
  return { match, conditions };
}

function ids(
  filter: AccountFilterState,
  options: { q?: string; skipFreshMinutes?: number } = {},
): string[] {
  return filterAccounts(
    rows,
    { q: options.q ?? "", filter },
    options.skipFreshMinutes ?? 60,
    NOW,
  ).map((item) => item.id);
}

describe("account condition filtering", () => {
  it("matches account text with equals, contains, startsWith and endsWith against label or id", () => {
    expect(ids(state([{ field: "account", operator: "contains", value: "SPACE" }]))).toEqual([
      "s-normal",
      "s-unknown",
      "m-mock",
    ]);
    expect(ids(state([{ field: "account", operator: "contains", value: "space" }]))).toEqual([
      "s-normal",
      "s-unknown",
      "m-mock",
    ]);
    expect(ids(state([{ field: "account", operator: "equals", value: "SPACE NORMAL" }]))).toEqual([
      "s-normal",
    ]);
    expect(ids(state([{ field: "account", operator: "equals", value: "n-fresh" }]))).toEqual([
      "n-fresh",
    ]);
    expect(ids(state([{ field: "account", operator: "startsWith", value: "space" }]))).toEqual([
      "s-normal",
      "s-unknown",
    ]);
    expect(ids(state([{ field: "account", operator: "endsWith", value: "auth" }]))).toEqual([
      "h-auth",
    ]);
    // 值内部冒号与空白保留，首尾空白去除。
    expect(ids(state([{ field: "account", operator: "contains", value: "  a:b  " }]))).toEqual([]);
  });

  it("matches provider, status (including attention), sync and AND/OR combinations", () => {
    expect(ids(state([{ field: "provider", operator: "equals", value: "openprovider" }]))).toEqual([
      "o-error",
    ]);
    expect(ids(state([{ field: "status", operator: "equals", value: "normal" }]))).toEqual([
      "s-normal",
      "n-fresh",
      "m-mock",
    ]);
    expect(ids(state([{ field: "status", operator: "equals", value: "auth_failed" }]))).toEqual([
      "h-auth",
    ]);
    expect(ids(state([{ field: "status", operator: "equals", value: "error" }]))).toEqual([
      "o-error",
    ]);
    expect(ids(state([{ field: "status", operator: "equals", value: "unknown" }]))).toEqual([
      "s-unknown",
    ]);
    expect(ids(state([{ field: "status", operator: "equals", value: "attention" }]))).toEqual([
      "h-auth",
      "o-error",
    ]);
    expect(ids(state([{ field: "sync", operator: "equals", value: "participating" }]))).toEqual([
      "s-normal",
      "s-unknown",
      "m-mock",
    ]);
    expect(ids(state([{ field: "sync", operator: "equals", value: "paused" }]))).toEqual([
      "o-error",
    ]);
    expect(ids(state([{ field: "sync", operator: "equals", value: "auth_blocked" }]))).toEqual([
      "h-auth",
    ]);
    expect(ids(state([{ field: "sync", operator: "equals", value: "fresh" }]))).toEqual([
      "n-fresh",
    ]);
    expect(
      ids(state([{ field: "sync", operator: "equals", value: "fresh" }]), {
        skipFreshMinutes: 0,
      }),
    ).toEqual([]);
    expect(
      ids(
        state([
          { field: "provider", operator: "equals", value: "hostinger" },
          { field: "status", operator: "equals", value: "auth_failed" },
          { field: "sync", operator: "equals", value: "auth_blocked" },
        ]),
      ),
    ).toEqual(["h-auth"]);
    expect(
      ids(
        state(
          [
            { field: "provider", operator: "equals", value: "hostinger" },
            { field: "provider", operator: "equals", value: "namesilo" },
          ],
          "any",
        ),
      ),
    ).toEqual(["h-auth", "n-fresh"]);
    expect(
      ids(
        state(
          [
            { field: "provider", operator: "equals", value: "hostinger" },
            { field: "provider", operator: "equals", value: "namesilo" },
          ],
          "all",
        ),
      ),
    ).toEqual([]);
    expect(
      ids(state([{ field: "provider", operator: "equals", value: "spaceship" }], "any")),
    ).toEqual(["s-normal", "s-unknown", "m-mock"]);
  });

  it("keeps top search independent and combines it with conditions using AND", () => {
    expect(ids(state([]), { q: "HOSTINGER" })).toEqual(["h-auth"]);
    expect(ids(state([]), { q: "o-error" })).toEqual(["o-error"]);
    expect(
      ids(state([{ field: "status", operator: "equals", value: "attention" }]), {
        q: "host",
      }),
    ).toEqual(["h-auth"]);
    const profiled = [
      account({
        id: "profile-match",
        provider: "spaceship",
        label: "Profile Row",
        profile: {
          loginName: "de-zhe",
          email: "owner@example.com",
          name: "Example Studio",
          externalId: "ext-42",
        },
      }),
    ];
    for (const q of ["de-zhe", "owner@example.com", "example studio", "ext-42"]) {
      expect(
        filterAccounts(profiled, { q, filter: state([]) }, 60, NOW).map((item) => item.id),
      ).toEqual(["profile-match"]);
    }
    expect(hasAccountFilters({ q: "  ", filter: state([]) })).toBe(false);
    expect(
      hasAccountFilters({
        filter: state([{ field: "status", operator: "equals", value: "normal" }]),
      }),
    ).toBe(true);
  });

  it("normalizes invalid, empty, oversized and excess conditions and match", () => {
    const normalized = normalizeAccountFilterState({
      match: "any",
      conditions: [
        { field: "account", operator: "contains", value: "  alpha  " },
        { field: "account", operator: "contains", value: "   " },
        { field: "provider", operator: "contains", value: "spaceship" },
        { field: "provider", operator: "equals", value: "bogus" },
        { field: "status", operator: "equals", value: "attention" },
        { field: "account", operator: "endsWith", value: "x".repeat(201) },
        { field: "provider", operator: "equals", value: "hostinger" },
        { field: "sync", operator: "equals", value: "fresh" },
        { field: "account", operator: "contains", value: "overflow" },
        { field: "account", operator: "contains", value: "sixth" },
      ],
    });
    expect(normalized).toEqual({
      match: "any",
      conditions: [
        { field: "account", operator: "contains", value: "alpha" },
        { field: "status", operator: "equals", value: "attention" },
        { field: "provider", operator: "equals", value: "hostinger" },
        { field: "sync", operator: "equals", value: "fresh" },
        { field: "account", operator: "contains", value: "overflow" },
      ],
    });
    expect(
      normalizeAccountFilterState({
        match: "any",
        conditions: [{ field: "account", operator: "contains", value: "alpha" }],
      }),
    ).toEqual({
      match: "all",
      conditions: [{ field: "account", operator: "contains", value: "alpha" }],
    });
  });

  it("builds condition state from query input without reading column-layer params", () => {
    expect(
      accountFilterStateFromQueryInput({
        match: "any",
        condition: ["provider:equals:spaceship", "account:startsWith:alpha"],
      }),
    ).toEqual({
      match: "any",
      conditions: [
        { field: "provider", operator: "equals", value: "spaceship" },
        { field: "account", operator: "startsWith", value: "alpha" },
      ],
    });
    expect(
      accountFilterStateFromQueryInput({
        match: "any",
        condition: ["provider:equals:hostinger"],
      }),
    ).toEqual({
      match: "all",
      conditions: [{ field: "provider", operator: "equals", value: "hostinger" }],
    });
    expect(accountFilterStateFromQueryInput({})).toEqual({ match: "all", conditions: [] });
  });
});

function columnState(state: AccountColumnFilterState): AccountColumnFilterState {
  return normalizeAccountColumnFilterState(state);
}

function columnIds(
  columnFilters: AccountColumnFilterState,
  options: {
    q?: string;
    filter?: AccountFilterState;
    skipFreshMinutes?: number;
  } = {},
): string[] {
  return filterAccounts(
    rows,
    { q: options.q ?? "", filter: options.filter ?? state([]), columnFilters },
    options.skipFreshMinutes ?? 60,
    NOW,
  ).map((item) => item.id);
}

function queryParams(entries: Record<string, string | string[]>) {
  return {
    get(name: string): string | null {
      const value = entries[name];
      if (value === undefined) return null;
      return Array.isArray(value) ? (value[0] ?? null) : value;
    },
    getAll(name: string): string[] {
      const value = entries[name];
      if (value === undefined) return [];
      return Array.isArray(value) ? [...value] : [value];
    },
  };
}

describe("account column filtering", () => {
  it("parses repeated and single URL params with canonical order and ignores invalid values", () => {
    const params = queryParams({
      provider: ["openprovider", "spaceship", "bogus", "spaceship"],
      status: ["attention", "unknown", "bogus"],
      sync: ["paused", "fresh", "bad"],
      accountId: [" a1 ", "a1", ""],
      kind: "mock",
    });
    expect(parseAccountColumnFilterParams(params)).toEqual({
      accountId: ["a1"],
      provider: ["spaceship", "openprovider"],
      status: ["unknown", "attention"],
      sync: ["paused", "fresh"],
    });
    expect(parseAccountColumnFilterParams(queryParams({ provider: "", kind: "mock" }))).toEqual({});
    expect(parseAccountColumnFilterParams(queryParams({ accountId: "x".repeat(81) }))).toEqual({});
    expect(parseAccountFilterParams(params)).toEqual({ match: "all", conditions: [] });
  });

  it("normalizes column state, query values, URL updates and value helpers", () => {
    const input = columnState({
      accountId: [" b2 ", "a1", "a1", ""],
      provider: ["openprovider", "spaceship", "spaceship", "bogus" as never],
      status: ["attention", "normal", "bogus" as never],
      sync: ["fresh", "paused"],
    });
    expect(input).toEqual({
      accountId: ["b2", "a1"],
      provider: ["spaceship", "openprovider"],
      status: ["normal", "attention"],
      sync: ["paused", "fresh"],
    });
    expect(accountColumnFilterQueryValues(input)).toEqual({
      accountId: ["b2", "a1"],
      provider: ["spaceship", "openprovider"],
      status: ["normal", "attention"],
      sync: ["paused", "fresh"],
    });
    expect(accountColumnFilterParamUpdates(input)).toEqual({
      accountId: ["b2", "a1"],
      provider: ["spaceship", "openprovider"],
      status: ["normal", "attention"],
      sync: ["paused", "fresh"],
    });
    expect(accountColumnFilterParamUpdates({})).toEqual({
      accountId: undefined,
      provider: undefined,
      status: undefined,
      sync: undefined,
    });
    expect(accountColumnFilterQueryValues({})).toEqual({});
    expect(accountColumnFilterValues(input, "account")).toEqual(["b2", "a1"]);
    expect(accountColumnFilterValues(input, "skipSync")).toEqual(["paused", "fresh"]);
    expect(hasAccountColumnFilters(input)).toBe(true);
    expect(hasAccountColumnFilters({})).toBe(false);
    expect(countSelectedAccountColumnFilterValues(input)).toBe(8);
    expect(
      accountColumnFilterStateFromQueryInput({
        provider: "openprovider",
        status: ["attention", "bogus"],
        accountId: "a1",
        sync: "",
      }),
    ).toEqual({
      accountId: ["a1"],
      provider: ["openprovider"],
      status: ["attention"],
    });
  });

  it("matches field-level OR, cross-field AND, attention aggregation and fresh threshold", () => {
    expect(columnIds({ provider: ["spaceship", "namesilo"] })).toEqual([
      "s-normal",
      "s-unknown",
      "n-fresh",
      "m-mock",
    ]);
    expect(columnIds({ provider: ["spaceship"], status: ["attention"] })).toEqual([]);
    expect(columnIds({ status: ["attention"] })).toEqual(["h-auth", "o-error"]);
    expect(columnIds({ status: ["normal", "unknown"] })).toEqual([
      "s-normal",
      "s-unknown",
      "n-fresh",
      "m-mock",
    ]);
    expect(columnIds({ sync: ["paused", "auth_blocked"] })).toEqual(["h-auth", "o-error"]);
    expect(columnIds({ sync: ["fresh"] })).toEqual(["n-fresh"]);
    expect(columnIds({ sync: ["fresh"] }, { skipFreshMinutes: 0 })).toEqual([]);
    expect(columnIds({ accountId: ["o-error", "n-fresh"] })).toEqual(["o-error", "n-fresh"]);
    expect(columnIds({ accountId: ["missing-id"] })).toEqual([]);
    expect(
      accountMatchesColumnFilterState(
        rows[0] as (typeof rows)[number],
        { provider: ["openprovider", "spaceship"] },
        60,
        NOW,
      ),
    ).toBe(true);
  });

  it("combines q, column layer and condition layer with AND and reports active filters", () => {
    const filter = state([{ field: "status", operator: "equals", value: "normal" }]);
    expect(columnIds({ provider: ["spaceship"] }, { filter })).toEqual(["s-normal", "m-mock"]);
    expect(columnIds({ provider: ["spaceship"] }, { filter, q: "unknown" })).toEqual([]);
    expect(
      columnIds(
        { provider: ["spaceship"] },
        {
          filter: state(
            [
              { field: "provider", operator: "equals", value: "spaceship" },
              { field: "provider", operator: "equals", value: "namesilo" },
            ],
            "any",
          ),
        },
      ),
    ).toEqual(["s-normal", "s-unknown", "m-mock"]);
    expect(
      columnIds(
        { provider: ["namesilo"] },
        { filter: state([{ field: "provider", operator: "equals", value: "spaceship" }]) },
      ),
    ).toEqual([]);
    expect(hasAccountFilters({ q: " ", filter: state([]), columnFilters: {} })).toBe(false);
    expect(hasAccountFilters({ filter: state([]), columnFilters: { sync: ["paused"] } })).toBe(
      true,
    );
  });

  it("counts facets excluding only the current column while keeping q, conditions and other columns", () => {
    const facets = accountColumnFilterFacets(
      rows,
      {
        q: "",
        filter: state([]),
        columnFilters: { provider: ["spaceship"] },
      },
      60,
      NOW,
    );
    expect(facets.account).toEqual({
      "s-normal": 1,
      "h-auth": 0,
      "o-error": 0,
      "s-unknown": 1,
      "n-fresh": 0,
      "m-mock": 1,
    });
    expect(facets.provider).toMatchObject({
      spaceship: 3,
      hostinger: 1,
      openprovider: 1,
      namesilo: 1,
      wix: 0,
      ultahost: 0,
    });
    expect(facets.status).toMatchObject({
      normal: 2,
      auth_failed: 0,
      error: 0,
      unknown: 1,
      attention: 0,
    });
    expect(facets.skipSync).toMatchObject({
      participating: 3,
      paused: 0,
      auth_blocked: 0,
      fresh: 0,
    });
    const withCondition = accountColumnFilterFacets(
      rows,
      {
        q: "",
        filter: state([{ field: "status", operator: "equals", value: "attention" }]),
        columnFilters: { sync: ["auth_blocked"] },
      },
      60,
      NOW,
    );
    expect(withCondition.provider).toMatchObject({
      spaceship: 0,
      hostinger: 1,
      openprovider: 0,
      namesilo: 0,
    });
    expect(withCondition.skipSync).toMatchObject({
      auth_blocked: 1,
      paused: 1,
      fresh: 0,
      participating: 0,
    });
  });

  it("detects overlapping condition fields and builds overlap notes", () => {
    const filter = state([
      { field: "account", operator: "contains", value: "space" },
      { field: "sync", operator: "equals", value: "fresh" },
    ]);
    expect(accountFilterStateTouchesColumn(filter, "account")).toBe(true);
    expect(accountFilterStateTouchesColumn(filter, "skipSync")).toBe(true);
    expect(accountFilterStateTouchesColumn(filter, "provider")).toBe(false);
    expect(accountColumnConditionOverlapNote("跳过全量")).toBe(
      "条件筛选也在约束“跳过全量”字段，结果需同时满足两层条件。",
    );
  });
});
