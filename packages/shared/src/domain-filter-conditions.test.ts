import { describe, expect, it } from "vitest";
import {
  DOMAIN_FILTER_FIELD_MAP,
  DOMAIN_FILTER_FIELDS,
  type DomainFilterState,
  domainFilterConditionKey,
  domainFilterConditionSummary,
  domainFilterQueryValues,
  domainFilterStateFromQueryInput,
  matchesDomainConditionState,
  normalizeDomainFilterState,
  parseDomainFilterCondition,
  validateDomainFilterCondition,
} from "./domain-filter-conditions.js";
import type { DomainSummary } from "./schemas.js";

const NOW = Date.parse("2026-12-24T12:00:00.000Z");

function domain(overrides: Partial<DomainSummary> = {}): DomainSummary {
  return {
    id: "d-1",
    accountId: "account-1",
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
    expiresAt: new Date(NOW + 10 * 86_400_000).toISOString(),
    renewalAt: null,
    autoRenew: true,
    autoRenewKnown: true,
    locked: true,
    privacy: true,
    nameservers: [],
    nameserversKnown: true,
    lastSyncedAt: "2026-12-24T00:00:00.000Z",
    detailSyncedAt: null,
    syncError: null,
    ...overrides,
  };
}

const domains = [
  domain(),
  domain({
    id: "d-2",
    accountId: "account-2",
    provider: "hostinger",
    name: "xn--bcher-kva.example",
    unicodeName: "bücher.example",
    statusRaw: "expiring",
    statusNorm: "expiring",
    accountStatus: "error",
    expiresAt: new Date(NOW + 20 * 86_400_000).toISOString(),
  }),
  domain({
    id: "d-3",
    accountId: "account-3",
    provider: "namesilo",
    name: "auth.example",
    statusRaw: "expired",
    statusNorm: "expired",
    accountStatus: "error",
    accountBlocked: true,
    expiresAt: null,
  }),
];

function ids(state: DomainFilterState): string[] {
  return domains
    .filter((item) => matchesDomainConditionState(item, state, NOW))
    .map((item) => item.id);
}

function state(
  conditions: DomainFilterState["conditions"],
  match: DomainFilterState["match"] = "all",
): DomainFilterState {
  return { match, conditions };
}

describe("domain filter condition model", () => {
  it("exposes the six stable field configs and parses/validates conditions", () => {
    expect(DOMAIN_FILTER_FIELDS).toEqual([
      "domain",
      "status",
      "accountStatus",
      "provider",
      "account",
      "expiry",
    ]);
    expect(DOMAIN_FILTER_FIELD_MAP.domain.operators).toEqual([
      "contains",
      "equals",
      "startsWith",
      "endsWith",
    ]);
    expect(parseDomainFilterCondition("domain:startsWith:  Example ")).toEqual({
      field: "domain",
      operator: "startsWith",
      value: "Example",
    });
    expect(parseDomainFilterCondition("domain:contains:a:b")).toEqual({
      field: "domain",
      operator: "contains",
      value: "a:b",
    });
    expect(parseDomainFilterCondition("status:equals:expiring")).toEqual({
      field: "status",
      operator: "equals",
      value: "expiring",
    });
    expect(parseDomainFilterCondition("accountStatus:equals:auth_failed")).toEqual({
      field: "accountStatus",
      operator: "equals",
      value: "auth_failed",
    });
    expect(parseDomainFilterCondition("provider:equals:openprovider")).toEqual({
      field: "provider",
      operator: "equals",
      value: "openprovider",
    });
    expect(parseDomainFilterCondition("account:equals:external-account-id")).toEqual({
      field: "account",
      operator: "equals",
      value: "external-account-id",
    });
    expect(parseDomainFilterCondition("expiry:equals:7d")).toEqual({
      field: "expiry",
      operator: "equals",
      value: "7d",
    });

    expect(parseDomainFilterCondition(`domain:contains:${"x".repeat(201)}`)).toBeNull();
    expect(parseDomainFilterCondition(`account:equals:${"x".repeat(81)}`)).toBeNull();
    expect(parseDomainFilterCondition("status:contains:active")).toBeNull();
    expect(parseDomainFilterCondition("expiry:equals:tomorrow")).toBeNull();
    expect(parseDomainFilterCondition("bogus:equals:x")).toBeNull();
    expect(validateDomainFilterCondition("expiry:equals:tomorrow")).toBe(
      "筛选字段 expiry 的值不在允许范围内：tomorrow",
    );
    expect(validateDomainFilterCondition("domain:contains:")).toBe("筛选值不能为空");
    expect(validateDomainFilterCondition("domain:unknown:value")).toBe(
      "筛选字段 domain 不支持操作符：unknown",
    );
  });

  it("normalizes, caps and round-trips URL/query values", () => {
    const normalized = normalizeDomainFilterState({
      match: "any",
      conditions: [
        { field: "domain", operator: "contains", value: "  Example  " },
        { field: "domain", operator: "equals", value: "   " },
        { field: "provider", operator: "equals", value: "unknown-provider" },
        { field: "account", operator: "equals", value: " account-9 " },
        { field: "status", operator: "equals", value: "active" },
        { field: "provider", operator: "equals", value: "wix" },
        { field: "provider", operator: "equals", value: "spaceship" },
        { field: "status", operator: "equals", value: "expired" },
      ],
    });
    expect(normalized).toEqual({
      match: "any",
      conditions: [
        { field: "domain", operator: "contains", value: "Example" },
        { field: "account", operator: "equals", value: "account-9" },
        { field: "status", operator: "equals", value: "active" },
        { field: "provider", operator: "equals", value: "wix" },
        { field: "provider", operator: "equals", value: "spaceship" },
      ],
    });
    expect(domainFilterQueryValues(normalized)).toEqual({
      match: "any",
      condition: [
        "domain:contains:Example",
        "account:equals:account-9",
        "status:equals:active",
        "provider:equals:wix",
        "provider:equals:spaceship",
      ],
    });
    expect(
      domainFilterQueryValues({
        match: "any",
        conditions: [{ field: "status", operator: "equals", value: "active" }],
      }),
    ).toEqual({
      match: undefined,
      condition: ["status:equals:active"],
    });
    expect(
      domainFilterStateFromQueryInput({
        match: "any",
        condition: ["bogus", "provider:equals:hostinger", "status:equals:expired"],
      }),
    ).toEqual({
      match: "any",
      conditions: [
        { field: "provider", operator: "equals", value: "hostinger" },
        { field: "status", operator: "equals", value: "expired" },
      ],
    });
    const first = normalized.conditions[0];
    if (!first) throw new Error("expected at least one normalized condition");
    expect(domainFilterConditionKey(first)).toBe("domain:contains:Example");
    expect(domainFilterConditionSummary(first)).toBe("域名 包含 Example");
    expect(
      domainFilterConditionSummary({
        field: "accountStatus",
        operator: "equals",
        value: "auth_failed",
      }),
    ).toBe("账号状态 等于 认证失败");
    expect(domainFilterConditionSummary({ field: "expiry", operator: "equals", value: "7d" })).toBe(
      "到期时间 等于 7 天内",
    );
    expect(
      domainFilterConditionSummary({
        field: "domain",
        operator: "contains",
        value: "https://www.baidu.com/path",
      }),
    ).toBe("域名 包含 baidu.com（由 https://www.baidu.com/path 规范化）");
  });

  it("matches domain text across name and unicodeName with all four operators", () => {
    expect(ids(state([{ field: "domain", operator: "contains", value: "BÜCHER" }]))).toEqual([
      "d-2",
    ]);
    expect(ids(state([{ field: "domain", operator: "startsWith", value: "EX" }]))).toEqual(["d-1"]);
    expect(ids(state([{ field: "domain", operator: "endsWith", value: "TH.EXAMPLE" }]))).toEqual([
      "d-3",
    ]);
    expect(ids(state([{ field: "domain", operator: "equals", value: "example.com" }]))).toEqual([
      "d-1",
    ]);
  });

  it("normalizes domain condition values for every operator", () => {
    expect(
      ids(
        state([
          {
            field: "domain",
            operator: "equals",
            value: "https://www.Example.com/path?x=1",
          },
        ]),
      ),
    ).toEqual(["d-1"]);
    expect(
      ids(
        state([
          {
            field: "domain",
            operator: "startsWith",
            value: "HTTPS://WWW.EXAMPLE.COM:443/",
          },
        ]),
      ),
    ).toEqual(["d-1"]);
    expect(
      ids(
        state([
          {
            field: "domain",
            operator: "endsWith",
            value: "https://www.example.com/",
          },
        ]),
      ),
    ).toEqual(["d-1"]);
    expect(ids(state([{ field: "domain", operator: "contains", value: "https://" }]))).toEqual([]);
  });

  it("matches enum fields, expiry windows, AND/OR and same-field intersections", () => {
    expect(ids(state([{ field: "status", operator: "equals", value: "expiring" }]))).toEqual([
      "d-2",
    ]);
    expect(ids(state([{ field: "accountStatus", operator: "equals", value: "error" }]))).toEqual([
      "d-2",
    ]);
    expect(
      ids(state([{ field: "accountStatus", operator: "equals", value: "auth_failed" }])),
    ).toEqual(["d-3"]);
    expect(ids(state([{ field: "provider", operator: "equals", value: "spaceship" }]))).toEqual([
      "d-1",
    ]);
    expect(ids(state([{ field: "account", operator: "equals", value: "account-2" }]))).toEqual([
      "d-2",
    ]);
    expect(ids(state([{ field: "expiry", operator: "equals", value: "7d" }]))).toEqual([]);
    expect(ids(state([{ field: "expiry", operator: "equals", value: "14d" }]))).toEqual([]);
    expect(ids(state([{ field: "expiry", operator: "equals", value: "30d" }]))).toEqual(["d-2"]);
    expect(ids(state([{ field: "expiry", operator: "equals", value: "expired" }]))).toEqual([
      "d-3",
    ]);
    expect(
      ids(
        state(
          [
            { field: "provider", operator: "equals", value: "hostinger" },
            { field: "status", operator: "equals", value: "active" },
          ],
          "any",
        ),
      ),
    ).toEqual(["d-1", "d-2"]);
    expect(
      ids(
        state([
          { field: "provider", operator: "equals", value: "hostinger" },
          { field: "status", operator: "equals", value: "expiring" },
        ]),
      ),
    ).toEqual(["d-2"]);
    expect(
      ids(
        state([
          { field: "provider", operator: "equals", value: "spaceship" },
          { field: "provider", operator: "equals", value: "hostinger" },
        ]),
      ),
    ).toEqual([]);
    expect(ids(state([]))).toEqual(["d-1", "d-2", "d-3"]);
  });
});
