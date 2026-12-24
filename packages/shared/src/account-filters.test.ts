import { describe, expect, it } from "vitest";
import {
  type AccountFilterState,
  accountFilterStateFromQueryInput,
  filterAccounts,
  hasAccountFilters,
  normalizeAccountFilterState,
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

  it("builds filter state from export query input with new conditions and legacy single values", () => {
    expect(
      accountFilterStateFromQueryInput({
        match: "any",
        condition: ["provider:equals:spaceship", "account:startsWith:alpha"],
        provider: "hostinger",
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
        provider: "spaceship",
        status: "attention",
        sync: "",
      }),
    ).toEqual({
      match: "all",
      conditions: [
        { field: "provider", operator: "equals", value: "spaceship" },
        { field: "status", operator: "equals", value: "attention" },
      ],
    });
    expect(accountFilterStateFromQueryInput({})).toEqual({ match: "all", conditions: [] });
  });
});
