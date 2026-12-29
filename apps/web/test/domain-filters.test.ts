import type { DomainListQuery, DomainSummary } from "@domain-dashboard/shared";
import { describe, expect, it } from "vitest";
import {
  CONDITION_PANEL_COLUMN_OVERLAP_NOTE,
  columnConditionOverlapNote,
  countActiveConditionFilters,
  countSelectedColumnFilterValues,
  createDomainFilterSpec,
  DOMAIN_COLUMN_FILTERS,
  domainFilterStateQueryValues,
  domainSelectionFilterQuery,
  hasActiveColumnFilters,
  hasActiveConditionFilters,
  hasOverlappingConditionForColumn,
  matchesDomainClientFilters,
  normalizeOrderedFilterValues,
  readDomainFilterState,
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
  nameserversKnown: true,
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

  it("builds a filter-only selection query without paging or sorting fields", () => {
    const query = domainSelectionFilterQuery(
      filters({
        q: "example",
        status: ["active", "expired"],
        provider: ["spaceship"],
        accountId: ["a-1"],
        accountDisplayStatus: ["auth_failed"],
        expiry: ["7d"],
        attention: "true",
        bucket: "all",
        condition: ["domain:contains:example"],
        match: "any",
        sort: "expiresAt",
        order: "desc",
        page: 3,
        pageSize: 100,
      }),
    );
    expect(query).toEqual({
      q: "example",
      status: ["active", "expired"],
      provider: ["spaceship"],
      accountId: ["a-1"],
      accountDisplayStatus: ["auth_failed"],
      expiry: ["7d"],
      attention: "true",
      bucket: "all",
      condition: ["domain:contains:example"],
      match: "any",
    });
    expect(query).not.toHaveProperty("page");
    expect(query).not.toHaveProperty("pageSize");
    expect(query).not.toHaveProperty("sort");
    expect(query).not.toHaveProperty("order");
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

  it("reads, normalizes and serializes the condition layer alongside Excel column params", () => {
    const parsed = readDomainFilters(
      new URLSearchParams(
        "status=active&provider=spaceship&condition=domain%3Acontains%3Aexample&condition=bogus&condition=expiry%3Aequals%3A7d&match=any",
      ),
      50,
    );
    expect(parsed.status).toEqual(["active"]);
    expect(parsed.provider).toEqual(["spaceship"]);
    expect(parsed.condition).toEqual(["domain:contains:example", "expiry:equals:7d"]);
    expect(parsed.match).toBe("any");

    const state = readDomainFilterState(parsed);
    expect(countActiveConditionFilters(parsed)).toBe(2);
    expect(hasActiveConditionFilters(parsed)).toBe(true);
    expect(domainFilterStateQueryValues(state)).toEqual({
      condition: ["domain:contains:example", "expiry:equals:7d"],
      match: "any",
    });

    const single = readDomainFilters(
      new URLSearchParams("condition=status%3Aequals%3Aactive&match=any"),
      50,
    );
    expect(single.condition).toEqual(["status:equals:active"]);
    expect(single.match).toBeUndefined();
    expect(domainFilterStateQueryValues(readDomainFilterState(single))).toEqual({
      condition: ["status:equals:active"],
      match: undefined,
    });

    const invalid = readDomainFilters(
      new URLSearchParams("condition=bogus&condition=status%3Aequals%3Aactive&match=any"),
      50,
    );
    expect(invalid.condition).toEqual(["status:equals:active"]);
    expect(invalid.match).toBeUndefined();
    expect(readDomainFilters(new URLSearchParams("condition=bogus&match=any"), 50)).toMatchObject({
      condition: undefined,
      match: undefined,
    });
    expect(domainFilterStateQueryValues(readDomainFilterState(filters()))).toEqual({
      condition: undefined,
      match: undefined,
    });
  });

  it("builds dynamic account options and detects overlap with column filter fields", () => {
    const spec = createDomainFilterSpec(
      [
        { id: "a-1", label: "Alpha" },
        { id: "a-1", label: "Duplicate" },
      ],
      ["a-gone", " a-gone ", ""],
    );
    expect(spec.fieldMap.account.options).toEqual([
      { value: "a-1", label: "Alpha" },
      { value: "a-gone", label: "a-gone（不在当前账号列表）" },
    ]);
    expect(spec.fieldMap.status.options.length).toBeGreaterThan(1);
    expect(spec.fieldMap.expiry.options).toContainEqual({ value: "7d", label: "7 天内" });
    expect(spec.fieldMap.account.allowUnlistedValues).toBe(true);

    const withCondition = filters({ condition: ["status:equals:active"] });
    expect(hasOverlappingConditionForColumn(withCondition, "status")).toBe(true);
    expect(hasOverlappingConditionForColumn(withCondition, "provider")).toBe(false);
    expect(hasActiveConditionFilters(withCondition)).toBe(true);
    expect(countActiveConditionFilters(withCondition)).toBe(1);
    expect(CONDITION_PANEL_COLUMN_OVERLAP_NOTE).toContain("同时满足");
    expect(columnConditionOverlapNote("域名状态")).toContain("域名状态");
    expect(columnConditionOverlapNote("域名状态")).toContain("两层");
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

  it("intersects Cloudflare conditions with Excel column filters and matches all condition fields", () => {
    expect(
      matchesDomainClientFilters(
        baseDomain,
        filters({ condition: ["domain:endsWith:EXAMPLE.COM"] }),
        true,
      ),
    ).toBe(true);
    expect(
      matchesDomainClientFilters(
        baseDomain,
        filters({ condition: ["domain:contains:bücher"] }),
        true,
      ),
    ).toBe(false);
    expect(
      matchesDomainClientFilters(
        { ...baseDomain, name: "xn--bcher-kva.example", unicodeName: "bücher.example" },
        filters({ condition: ["domain:startsWith:BÜCHER"] }),
        true,
      ),
    ).toBe(true);
    expect(
      matchesDomainClientFilters(
        baseDomain,
        filters({ condition: ["provider:equals:hostinger"] }),
        true,
      ),
    ).toBe(false);
    expect(
      matchesDomainClientFilters(
        baseDomain,
        filters({
          provider: ["spaceship"],
          condition: ["provider:equals:spaceship", "status:equals:active"],
          match: "all",
        }),
        true,
      ),
    ).toBe(true);
    expect(
      matchesDomainClientFilters(
        baseDomain,
        filters({
          provider: ["spaceship"],
          condition: ["provider:equals:hostinger", "status:equals:active"],
          match: "any",
        }),
        true,
      ),
    ).toBe(true);
    expect(
      matchesDomainClientFilters(
        baseDomain,
        filters({
          condition: ["provider:equals:hostinger", "status:equals:active"],
          match: "all",
        }),
        true,
      ),
    ).toBe(false);
    expect(
      matchesDomainClientFilters(
        { ...baseDomain, accountStatus: "error", accountBlocked: true },
        filters({ bucket: "all", condition: ["accountStatus:equals:auth_failed"] }),
        true,
      ),
    ).toBe(true);
    expect(
      matchesDomainClientFilters(baseDomain, filters({ condition: ["account:equals:a-1"] }), true),
    ).toBe(true);
    expect(
      matchesDomainClientFilters(
        {
          ...baseDomain,
          statusNorm: "expiring",
          expiresAt: new Date(Date.now() + 5 * 86_400_000).toISOString(),
        },
        filters({ condition: ["expiry:equals:7d"] }),
        true,
      ),
    ).toBe(true);
    expect(
      matchesDomainClientFilters(
        baseDomain,
        filters({
          provider: ["hostinger"],
          condition: ["domain:contains:example.com"],
          match: "all",
        }),
        true,
      ),
    ).toBe(false);
  });

  it("normalizes top-level search and domain conditions for selected-only filtering", () => {
    const wwwDomain = { ...baseDomain, name: "www.baidu.com" };
    expect(
      matchesDomainClientFilters(wwwDomain, filters({ q: "https://www.baidu.com/path?x=1" }), true),
    ).toBe(true);
    expect(
      matchesDomainClientFilters(baseDomain, filters({ q: "https://www.baidu.com" }), true),
    ).toBe(false);
    expect(
      matchesDomainClientFilters(
        { ...baseDomain, name: "xn--bcher-kva.example", unicodeName: "bücher.example" },
        filters({ q: "https://例子.测试" }),
        true,
      ),
    ).toBe(false);
    expect(
      matchesDomainClientFilters(
        { ...baseDomain, name: "xn--fsqu00a.xn--0zwm56d", unicodeName: "例子.测试" },
        filters({ q: "https://例子.测试/path" }),
        true,
      ),
    ).toBe(true);
    expect(matchesDomainClientFilters(baseDomain, filters({ q: "https://" }), true)).toBe(false);
    expect(matchesDomainClientFilters(baseDomain, filters({ q: "%" }), true)).toBe(false);
    expect(matchesDomainClientFilters(baseDomain, filters({ q: "   " }), true)).toBe(true);
    expect(
      matchesDomainClientFilters(
        baseDomain,
        filters({ condition: ["domain:equals:https://www.example.com/path"] }),
        true,
      ),
    ).toBe(true);
    expect(
      matchesDomainClientFilters(
        baseDomain,
        filters({ condition: ["domain:contains:https://"] }),
        true,
      ),
    ).toBe(false);
    expect(
      matchesDomainClientFilters(
        baseDomain,
        filters({
          q: "https://www.example.com/path",
          condition: ["domain:equals:https://www.example.com/"],
        }),
        true,
      ),
    ).toBe(true);
  });
});
