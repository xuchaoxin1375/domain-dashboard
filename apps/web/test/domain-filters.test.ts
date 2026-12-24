import type { DomainListQuery, DomainSummary } from "@domain-dashboard/shared";
import { describe, expect, it } from "vitest";
import {
  countSelectedColumnFilterValues,
  DOMAIN_COLUMN_FILTERS,
  hasActiveColumnFilters,
  matchesDomainClientFilters,
  normalizeOrderedFilterValues,
  readDomainFilters,
  setDomainFilterParam,
  summarizeFilterValues,
  toggleOrderedFilterValue,
} from "../src/lib/domain-filters.js";

const baseDomain: DomainSummary = {
  id: "d-1",
  accountId: "a-1",
  accountLabel: "Alpha",
  accountKind: "live",
  accountStatus: "connected",
  accountBlocked: false,
  stopped: false,
  provider: "spaceship",
  name: "example.com",
  unicodeName: null,
  tld: "com",
  statusRaw: "active",
  statusNorm: "active",
  lifecycle: null,
  expiresAt: new Date(Date.now() + 10 * 86_400_000).toISOString(),
  renewalAt: null,
  autoRenew: true,
  autoRenewKnown: true,
  locked: true,
  privacy: true,
  nameservers: [],
  lastSyncedAt: "2026-12-01T00:00:00.000Z",
  detailSyncedAt: null,
  syncError: null,
};

function filters(overrides: Partial<DomainListQuery> = {}): DomainListQuery {
  return {
    q: "",
    sort: "name",
    order: "asc",
    page: 1,
    pageSize: 50,
    ...overrides,
  };
}

describe("domain filter URL state", () => {
  it("reads repeated values and legacy single values, ignoring invalid and expiry=all", () => {
    const parsed = readDomainFilters(
      new URLSearchParams(
        "status=active&status=expired&status=active&provider=bad&expiry=all&expiry=7d&accountId=a1&accountId=a2",
      ),
      50,
    );
    expect(parsed.status).toEqual(["active", "expired"]);
    expect(parsed.provider).toBeUndefined();
    expect(parsed.expiry).toEqual(["7d"]);
    expect(parsed.accountId).toEqual(["a1", "a2"]);
    expect(readDomainFilters(new URLSearchParams("status=active"), 50).status).toEqual(["active"]);
  });

  it("writes repeated values and removes the parameter when empty", () => {
    const params = new URLSearchParams("status=active&q=example");
    setDomainFilterParam(params, "status", ["active", "expired"]);
    expect(params.getAll("status")).toEqual(["active", "expired"]);
    setDomainFilterParam(params, "status", undefined);
    expect(params.has("status")).toBe(false);
    expect(params.get("q")).toBe("example");
  });

  it("toggles ordered values and treats the last removal as clearing", () => {
    expect(toggleOrderedFilterValue(undefined, "expired", ["active", "expired"])).toEqual([
      "expired",
    ]);
    expect(toggleOrderedFilterValue(["expired"], "active", ["active", "expired"])).toEqual([
      "active",
      "expired",
    ]);
    expect(
      toggleOrderedFilterValue(["active", "expired"], "active", ["active", "expired"]),
    ).toEqual(["expired"]);
    expect(toggleOrderedFilterValue(["active"], "active", ["active", "expired"])).toBeUndefined();
  });

  it("normalizes bulk-selected values by option order and deduplicates", () => {
    expect(
      normalizeOrderedFilterValues(["expired", "active", "expired"], ["active", "expired"]),
    ).toEqual(["active", "expired"]);
    expect(
      normalizeOrderedFilterValues(["unknown", "expired", "active"], ["active", "expired"]),
    ).toEqual(["active", "expired", "unknown"]);
    expect(normalizeOrderedFilterValues([], ["active", "expired"])).toBeUndefined();
    expect(normalizeOrderedFilterValues(undefined, ["active", "expired"])).toBeUndefined();
  });

  it("summarizes chips and counts active values", () => {
    expect(summarizeFilterValues(["正常", "即将到期"])).toEqual({
      text: "正常、即将到期",
      title: "正常、即将到期",
    });
    expect(summarizeFilterValues(["正常", "即将到期", "已过期"])).toEqual({
      text: "正常、即将到期 等 3 项",
      title: "正常、即将到期、已过期",
    });
    expect(hasActiveColumnFilters(filters({ status: ["active"] }))).toBe(true);
    expect(hasActiveColumnFilters(filters())).toBe(false);
    expect(
      countSelectedColumnFilterValues(filters({ status: ["active"], provider: ["spaceship"] })),
    ).toBe(2);
    expect(DOMAIN_COLUMN_FILTERS.map((filter) => filter.key)).toEqual([
      "status",
      "accountStatus",
      "provider",
      "account",
    ]);
    expect(countSelectedColumnFilterValues(filters({ expiry: ["30d"], status: ["active"] }))).toBe(
      1,
    );
  });
});

describe("client-side selected-only filtering", () => {
  it("uses OR within a field and AND across fields", () => {
    expect(
      matchesDomainClientFilters(baseDomain, filters({ status: ["active", "expired"] }), true),
    ).toBe(true);
    expect(matchesDomainClientFilters(baseDomain, filters({ status: ["expired"] }), true)).toBe(
      false,
    );
    expect(
      matchesDomainClientFilters(
        baseDomain,
        filters({ status: ["active"], provider: ["spaceship", "hostinger"] }),
        true,
      ),
    ).toBe(true);
    expect(
      matchesDomainClientFilters(
        baseDomain,
        filters({ status: ["active"], provider: ["hostinger"] }),
        true,
      ),
    ).toBe(false);
  });

  it("matches multi-value expiry windows with the shared expiry semantics", () => {
    expect(
      matchesDomainClientFilters(
        { ...baseDomain, statusNorm: "expiring" },
        filters({ expiry: ["expired", "30d"] }),
        true,
      ),
    ).toBe(true);
    expect(
      matchesDomainClientFilters(
        { ...baseDomain, statusNorm: "expiring" },
        filters({ expiry: ["7d"] }),
        true,
      ),
    ).toBe(false);
    expect(
      matchesDomainClientFilters(
        { ...baseDomain, statusNorm: "expired", expiresAt: null },
        filters({ expiry: ["expired"] }),
        true,
      ),
    ).toBe(true);
  });
});
