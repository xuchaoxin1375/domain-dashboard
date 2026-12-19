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
    origin: "config",
    mode: "read_write",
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
      "q=alpha&provider=hostinger&kind=mock&mode=read_only&status=auth_failed&sync=fresh",
    );
    expect(parseAccountFilters(params)).toEqual({
      q: "alpha",
      provider: "hostinger",
      kind: "mock",
      mode: "read_only",
      status: "auth_failed",
      sync: "fresh",
    });
    expect(
      parseAccountFilters(
        new URLSearchParams("provider=nope&kind=x&mode=x&status=attention&sync=affected"),
      ),
    ).toEqual(EMPTY_ACCOUNT_FILTERS);
    expect(hasAccountFilters(EMPTY_ACCOUNT_FILTERS)).toBe(false);
    expect(hasAccountFilters({ ...EMPTY_ACCOUNT_FILTERS, q: "  " })).toBe(false);
    expect(hasAccountFilters({ ...EMPTY_ACCOUNT_FILTERS, status: "normal" })).toBe(true);
  });

  it("filters by display status, provider, kind, mode, search and sync rules with AND", () => {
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
        mode: "read_only",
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
        mode: "read_only",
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
    expect(ids({ mode: "read_only" })).toEqual(["o-error", "m-mock"]);
    expect(ids({ status: "normal" })).toEqual(["s-normal", "n-fresh", "m-mock"]);
    expect(ids({ status: "auth_failed" })).toEqual(["h-auth"]);
    expect(ids({ status: "error" })).toEqual(["o-error"]);
    expect(ids({ status: "unknown" })).toEqual(["s-unknown"]);
    expect(ids({ sync: "participating" })).toEqual(["s-normal", "s-unknown", "m-mock"]);
    expect(ids({ sync: "paused" })).toEqual(["o-error"]);
    expect(ids({ sync: "auth_blocked" })).toEqual(["h-auth"]);
    expect(ids({ sync: "fresh" })).toEqual(["n-fresh"]);
    expect(ids({ sync: "fresh" }, 0)).toEqual([]);
    expect(ids({ provider: "hostinger", status: "auth_failed", sync: "auth_blocked" })).toEqual([
      "h-auth",
    ]);
    expect(ids({ kind: "live", mode: "read_write", provider: "namesilo" })).toEqual(["n-fresh"]);
  });
});
