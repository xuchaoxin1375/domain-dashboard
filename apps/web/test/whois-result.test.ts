import type { WhoisBatchItem } from "@domain-dashboard/shared";
import { describe, expect, it } from "vitest";
import {
  countSelectedWhoisInFilter,
  countWhoisResultSources,
  countWhoisResultStatuses,
  DEFAULT_WHOIS_RESULT_FILTERS,
  filterWhoisResultItems,
  hasWhoisColumnFilters,
  isWhoisResultFiltered,
  paginateWhoisResultItems,
  retryableWhoisSelectedDomains,
  selectedWhoisDomainsInTaskOrder,
} from "../src/lib/whois-result.js";

function item(domain: string, overrides: Partial<WhoisBatchItem> = {}): WhoisBatchItem {
  return {
    domain,
    status: "registered",
    source: "rdap",
    tld: "com",
    unicodeName: null,
    punycodeName: null,
    registry: "Example Registry",
    reseller: null,
    registrar: "Example Registrar",
    registrarIanaId: null,
    registrarUrl: null,
    registrarEmail: null,
    registrarPhone: null,
    registrarAddress: null,
    statuses: [],
    statusDetails: [],
    holdStatuses: [],
    createdAt: null,
    updatedAt: null,
    expiresAt: null,
    deletionDate: null,
    transferLock: null,
    nameservers: [],
    nameserverDetails: [],
    dnssec: null,
    dsRecords: [],
    privacyEnabled: null,
    abuseEmail: null,
    whoisServer: null,
    rdapServers: [],
    attempts: [],
    errorCode: null,
    errorMessage: null,
    warnings: [],
    fetchedAt: null,
    durationMs: 0,
    cached: false,
    startedAt: null,
    ...overrides,
  };
}

const items: WhoisBatchItem[] = [
  item("alpha.com", { registrar: "Alpha Registrar" }),
  item("bravo.io", { status: "not_registered", source: "whois", registrar: null }),
  item("charlie.com", { status: "failed", source: null, registrar: "Gamma Registrar" }),
  item("delta.com", { status: "timeout", source: null, registrar: "Alpha Registrar" }),
  item("echo.com", { status: "queued", source: null, registrar: null }),
  item("foxtrot.com", { status: "running", source: null, registrar: null }),
  item("golf.com", { status: "invalid", source: null, registrar: null }),
];

describe("whois result filters", () => {
  it("filters by domain or registrar case-insensitively and combines fields with AND, values with OR", () => {
    expect(filterWhoisResultItems(items, DEFAULT_WHOIS_RESULT_FILTERS)).toHaveLength(items.length);
    expect(
      filterWhoisResultItems(items, { ...DEFAULT_WHOIS_RESULT_FILTERS, query: " ALPHA " }).map(
        (entry) => entry.domain,
      ),
    ).toEqual(["alpha.com", "delta.com"]);
    expect(
      filterWhoisResultItems(items, { ...DEFAULT_WHOIS_RESULT_FILTERS, query: "BRAVO" }).map(
        (entry) => entry.domain,
      ),
    ).toEqual(["bravo.io"]);
    expect(
      filterWhoisResultItems(items, {
        ...DEFAULT_WHOIS_RESULT_FILTERS,
        query: "alpha",
        statuses: ["timeout"],
      }).map((entry) => entry.domain),
    ).toEqual(["delta.com"]);
    expect(
      filterWhoisResultItems(items, {
        ...DEFAULT_WHOIS_RESULT_FILTERS,
        statuses: ["failed", "timeout"],
      }).map((entry) => entry.domain),
    ).toEqual(["charlie.com", "delta.com"]);
    expect(
      filterWhoisResultItems(items, {
        ...DEFAULT_WHOIS_RESULT_FILTERS,
        statuses: ["failed"],
        sources: ["rdap"],
      }),
    ).toEqual([]);
    expect(
      filterWhoisResultItems(items, {
        ...DEFAULT_WHOIS_RESULT_FILTERS,
        statuses: ["failed", "timeout"],
        sources: ["none"],
      }).map((entry) => entry.domain),
    ).toEqual(["charlie.com", "delta.com"]);
    expect(
      filterWhoisResultItems(items, {
        ...DEFAULT_WHOIS_RESULT_FILTERS,
        sources: ["none"],
      }).map((entry) => entry.domain),
    ).toEqual(["charlie.com", "delta.com", "echo.com", "foxtrot.com", "golf.com"]);
    expect(
      filterWhoisResultItems(items, {
        ...DEFAULT_WHOIS_RESULT_FILTERS,
        sources: ["whois"],
      }).map((entry) => entry.domain),
    ).toEqual(["bravo.io"]);
    expect(
      filterWhoisResultItems(items, {
        ...DEFAULT_WHOIS_RESULT_FILTERS,
        sources: ["whois", "none"],
      }).map((entry) => entry.domain),
    ).toEqual(["bravo.io", "charlie.com", "delta.com", "echo.com", "foxtrot.com", "golf.com"]);
  });

  it("detects active filters and counts all status/source values including queued and running", () => {
    expect(isWhoisResultFiltered(DEFAULT_WHOIS_RESULT_FILTERS)).toBe(false);
    expect(isWhoisResultFiltered({ ...DEFAULT_WHOIS_RESULT_FILTERS, query: "   " })).toBe(false);
    expect(isWhoisResultFiltered({ ...DEFAULT_WHOIS_RESULT_FILTERS, query: "abc" })).toBe(true);
    expect(isWhoisResultFiltered({ ...DEFAULT_WHOIS_RESULT_FILTERS, statuses: ["failed"] })).toBe(
      true,
    );
    expect(isWhoisResultFiltered({ ...DEFAULT_WHOIS_RESULT_FILTERS, sources: ["none"] })).toBe(
      true,
    );
    expect(hasWhoisColumnFilters(DEFAULT_WHOIS_RESULT_FILTERS)).toBe(false);
    expect(hasWhoisColumnFilters({ ...DEFAULT_WHOIS_RESULT_FILTERS, query: "abc" })).toBe(false);
    expect(hasWhoisColumnFilters({ ...DEFAULT_WHOIS_RESULT_FILTERS, statuses: ["failed"] })).toBe(
      true,
    );
    expect(countWhoisResultStatuses(items)).toEqual({
      queued: 1,
      running: 1,
      registered: 1,
      not_registered: 1,
      invalid: 1,
      timeout: 1,
      failed: 1,
    });
    expect(countWhoisResultSources(items)).toEqual({ rdap: 1, whois: 1, none: 5 });
  });
});

describe("whois result pagination", () => {
  it("slices pages, clamps out-of-range pages and reports range bounds", () => {
    const page1 = paginateWhoisResultItems(items, 1, 3);
    expect(page1).toMatchObject({ page: 1, totalPages: 3, start: 1, end: 3 });
    expect(page1.items.map((entry) => entry.domain)).toEqual([
      "alpha.com",
      "bravo.io",
      "charlie.com",
    ]);
    const page3 = paginateWhoisResultItems(items, 99, 3);
    expect(page3).toMatchObject({ page: 3, totalPages: 3, start: 7, end: 7 });
    expect(page3.items.map((entry) => entry.domain)).toEqual(["golf.com"]);
    expect(paginateWhoisResultItems(items, 0, 3).page).toBe(1);
    expect(paginateWhoisResultItems([], 3, 20)).toMatchObject({
      page: 1,
      totalPages: 1,
      start: 0,
      end: 0,
      items: [],
    });
  });
});

describe("whois result selection helpers", () => {
  it("counts selected rows in the filtered view and keeps task order for export", () => {
    const filtered = items.slice(0, 4);
    const selected = new Set(["delta.com", "alpha.com", "outside.com"]);
    expect(countSelectedWhoisInFilter(filtered, selected)).toBe(2);
    expect(selectedWhoisDomainsInTaskOrder(items, selected)).toEqual(["alpha.com", "delta.com"]);
  });

  it("returns only selected failed or timeout domains in task order", () => {
    const selected = new Set(["golf.com", "delta.com", "alpha.com", "charlie.com"]);
    expect(retryableWhoisSelectedDomains(items, selected)).toEqual(["charlie.com", "delta.com"]);
    expect(retryableWhoisSelectedDomains(items, new Set(["alpha.com", "golf.com"]))).toEqual([]);
  });
});
