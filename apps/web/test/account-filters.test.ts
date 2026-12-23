import type { AccountSummary } from "@domain-dashboard/shared";
import { describe, expect, it } from "vitest";
import {
  EMPTY_ACCOUNT_FILTERS,
  filterAccounts,
  hasAccountFilters,
  parseAccountFilters,
} from "../src/lib/account-filters.js";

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
    capabilities: {
      listDomains: true,
      getDomain: true,
      readNameservers: true,
      updateNameservers: true,
      dnsRecords: false,
      renew: false,
    },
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

describe("account filter helpers", () => {
  it("parses valid URL params and ignores invalid values", () => {
    const params = new URLSearchParams(
      "q=alpha&provider=hostinger&kind=mock&status=auth_failed&sync=fresh&mode=read_only",
    );
    expect(parseAccountFilters(params)).toEqual({
      q: "alpha",
      provider: "hostinger",
      kind: "mock",
      status: "auth_failed",
      sync: "fresh",
    });
    expect(parseAccountFilters(new URLSearchParams("status=attention"))).toEqual({
      ...EMPTY_ACCOUNT_FILTERS,
      status: "attention",
    });
    expect(
      parseAccountFilters(
        new URLSearchParams("provider=nope&kind=x&mode=x&status=bogus&sync=affected"),
      ),
    ).toEqual(EMPTY_ACCOUNT_FILTERS);
    expect(hasAccountFilters(EMPTY_ACCOUNT_FILTERS)).toBe(false);
    expect(hasAccountFilters({ ...EMPTY_ACCOUNT_FILTERS, q: "  " })).toBe(false);
    expect(hasAccountFilters({ ...EMPTY_ACCOUNT_FILTERS, status: "normal" })).toBe(true);
  });

  it("filters by display status, provider, kind, search and sync rules with AND", () => {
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
        domainInventory: [],
      }),
    ];

    const ids = (filters: Partial<typeof EMPTY_ACCOUNT_FILTERS>, threshold = 60) =>
      filterAccounts(rows, { ...EMPTY_ACCOUNT_FILTERS, ...filters }, threshold, NOW).map(
        (item) => item.id,
      );

    expect(ids({})).toEqual(rows.map((item) => item.id));
    expect(ids({ q: "HOSTINGER" })).toEqual(["h-auth"]);
    expect(ids({ q: "o-error" })).toEqual(["o-error"]);
    expect(ids({ provider: "openprovider" })).toEqual(["o-error"]);
    expect(ids({ kind: "mock" })).toEqual(["m-mock"]);
    expect(ids({ status: "normal" })).toEqual(["s-normal", "n-fresh", "m-mock"]);
    expect(ids({ status: "auth_failed" })).toEqual(["h-auth"]);
    expect(ids({ status: "error" })).toEqual(["o-error"]);
    expect(ids({ status: "unknown" })).toEqual(["s-unknown"]);
    expect(ids({ status: "attention" })).toEqual(["h-auth", "o-error"]);
    expect(ids({ sync: "participating" })).toEqual(["s-normal", "s-unknown", "m-mock"]);
    expect(ids({ sync: "paused" })).toEqual(["o-error"]);
    expect(ids({ sync: "auth_blocked" })).toEqual(["h-auth"]);
    expect(ids({ sync: "fresh" })).toEqual(["n-fresh"]);
    expect(ids({ sync: "fresh" }, 0)).toEqual([]);
    expect(ids({ provider: "hostinger", status: "auth_failed", sync: "auth_blocked" })).toEqual([
      "h-auth",
    ]);
    expect(ids({ kind: "live", provider: "namesilo" })).toEqual(["n-fresh"]);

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
        filterAccounts(profiled, { ...EMPTY_ACCOUNT_FILTERS, q }, 60, NOW).map((item) => item.id),
      ).toEqual(["profile-match"]);
    }
  });
});
