import type { DomainListItem, WhoisLookupResult } from "@domain-dashboard/shared";
import { describe, expect, it } from "vitest";
import {
  canUseRegistryNameserverFallback,
  describeCachedRegistryNameserverReference,
  describeDomainListRegistryFallback,
  describeRegistryNameserverReference,
  mergeRegistryNameserverResults,
  needsRegistryNameserverAutoLookup,
  needsRegistryNameserverReference,
  pendingRegistryNameserverDomainIds,
} from "../src/lib/registry-ns.js";

function whoisResult(overrides: Partial<WhoisLookupResult>): WhoisLookupResult {
  return {
    domain: "example.com",
    status: "registered",
    source: "rdap",
    tld: "com",
    unicodeName: null,
    punycodeName: null,
    registry: "Verisign",
    reseller: null,
    registrar: "Example Registrar",
    registrarIanaId: "1234",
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
    fetchedAt: "2026-12-18T10:00:00.000Z",
    durationMs: 100,
    cached: false,
    raw: null,
    ...overrides,
  };
}

function listItem(overrides: Partial<DomainListItem> = {}): DomainListItem {
  return {
    id: "d-1",
    accountId: "a-1",
    accountLabel: "Wix Demo",
    accountKind: "live",
    accountStatus: "connected",
    accountBlocked: false,
    stopped: false,
    provider: "wix",
    name: "example.com",
    unicodeName: null,
    tld: "com",
    statusRaw: "ACTIVE",
    statusNorm: "active",
    lifecycle: null,
    expiresAt: null,
    renewalAt: null,
    autoRenew: true,
    autoRenewKnown: true,
    locked: false,
    privacy: false,
    nameservers: [],
    nameserversKnown: false,
    lastSyncedAt: "2026-12-24T10:00:00.000Z",
    detailSyncedAt: null,
    syncError: null,
    registryNameservers: {
      kind: "available",
      nameservers: ["chuck.ns.cloudflare.com", "cloe.ns.cloudflare.com"],
      source: "rdap",
      fetchedAt: "2026-12-24T09:00:00.000Z",
    },
    ...overrides,
  };
}

describe("domain list registry fallback helpers", () => {
  it("builds a light-fallback view model with source, last query time and full hosts", () => {
    const fallback = describeDomainListRegistryFallback(listItem());
    expect(fallback).toMatchObject({
      hosts: ["chuck.ns.cloudflare.com", "cloe.ns.cloudflare.com"],
      primaryHost: "chuck.ns.cloudflare.com",
      extraCount: 1,
      source: "rdap",
      fetchedAt: "2026-12-24T09:00:00.000Z",
      cardText: "chuck.ns.cloudflare.com, cloe.ns.cloudflare.com（注册局参考）",
    });
    expect(fallback?.title).toContain("注册局参考（非注册商 API 返回）");
    expect(fallback?.title).toContain("RDAP");
    expect(fallback?.title).toContain("可能有延迟");
    expect(fallback?.title).toContain("chuck.ns.cloudflare.com, cloe.ns.cloudflare.com");
    expect(fallback?.title).toContain("上次查询");
    expect(fallback?.srText).toContain("注册局参考（非注册商 API 返回）");
    expect(fallback?.srText).toContain("可能有延迟");
  });

  it("does not render a fallback for API-known, non-empty or non-available cache states", () => {
    expect(describeDomainListRegistryFallback(listItem({ nameserversKnown: true }))).toBeNull();
    expect(
      describeDomainListRegistryFallback(listItem({ nameservers: [{ host: "ns1.api.example" }] })),
    ).toBeNull();
    expect(describeDomainListRegistryFallback(listItem({ registryNameservers: null }))).toBeNull();
    expect(
      describeDomainListRegistryFallback(
        listItem({
          registryNameservers: {
            kind: "empty",
            nameservers: [],
            source: "rdap",
            fetchedAt: "2026-12-24T09:00:00.000Z",
          },
        }),
      ),
    ).toBeNull();
    expect(
      describeDomainListRegistryFallback(
        listItem({
          registryNameservers: {
            kind: "not_registered",
            nameservers: [],
            source: "whois",
            fetchedAt: "2026-12-24T09:00:00.000Z",
          },
        }),
      ),
    ).toBeNull();
    expect(
      describeDomainListRegistryFallback(
        listItem({
          registryNameservers: {
            kind: "available",
            nameservers: [],
            source: "rdap",
            fetchedAt: "2026-12-24T09:00:00.000Z",
          },
        }),
      ),
    ).toBeNull();
  });

  it("requests only NS-unknown list items that have no cache yet", () => {
    const missing = listItem({ id: "d-missing", registryNameservers: null });
    const cachedEmpty = listItem({
      id: "d-empty",
      registryNameservers: {
        kind: "empty",
        nameservers: [],
        source: "rdap",
        fetchedAt: "2026-12-24T09:00:00.000Z",
      },
    });
    const cachedAvailable = listItem({ id: "d-available" });
    const apiKnown = listItem({
      id: "d-known",
      provider: "spaceship",
      nameserversKnown: true,
      nameservers: [{ host: "ns1.spaceship.example" }],
      registryNameservers: null,
    });
    const apiEmptyButKnown = listItem({
      id: "d-known-empty",
      provider: "spaceship",
      nameserversKnown: true,
      registryNameservers: null,
    });
    const items = [missing, cachedEmpty, cachedAvailable, apiKnown, apiEmptyButKnown];
    expect(pendingRegistryNameserverDomainIds(items)).toEqual(["d-missing"]);
    expect(canUseRegistryNameserverFallback(missing)).toBe(true);
    expect(canUseRegistryNameserverFallback(cachedAvailable)).toBe(true);
    expect(canUseRegistryNameserverFallback(apiKnown)).toBe(false);
    expect(canUseRegistryNameserverFallback(apiEmptyButKnown)).toBe(false);
  });

  it("merges batch results into matching list items without touching failed or known entries", () => {
    const pending = listItem({ id: "d-1", registryNameservers: null });
    const failed = listItem({ id: "d-2", registryNameservers: null });
    const known = listItem({
      id: "d-3",
      nameserversKnown: true,
      nameservers: [{ host: "ns1.api.example" }],
      registryNameservers: null,
    });
    const items = [pending, failed, known];
    const resolved = {
      kind: "available" as const,
      nameservers: ["ns1.registry.example"],
      source: "whois" as const,
      fetchedAt: "2026-12-24T09:30:00.000Z",
    };
    const merged = mergeRegistryNameserverResults(items, {
      items: [
        { domainId: "d-1", registryNameservers: resolved, errorCode: null },
        { domainId: "d-2", registryNameservers: null, errorCode: "timeout" },
        { domainId: "d-3", registryNameservers: resolved, errorCode: null },
      ],
    });
    expect(merged).not.toBe(items);
    expect(merged[0]?.registryNameservers).toEqual(resolved);
    expect(merged[1]).toBe(failed);
    expect(merged[2]).toBe(known);

    const unchanged = mergeRegistryNameserverResults(items, {
      items: [{ domainId: "d-2", registryNameservers: null, errorCode: "timeout" }],
    });
    expect(unchanged).toBe(items);
  });
});

describe("cached registry reference detail helpers", () => {
  it("converts long-term cached conclusions for the detail reference block", () => {
    expect(
      describeCachedRegistryNameserverReference({
        kind: "available",
        nameservers: ["ns1.registry.example", "ns1.registry.example", "ns2.registry.example"],
        source: "rdap",
        fetchedAt: "2026-12-24T09:00:00.000Z",
      }),
    ).toEqual({
      kind: "available",
      hosts: ["ns1.registry.example", "ns2.registry.example"],
      source: "rdap",
      fetchedAt: "2026-12-24T09:00:00.000Z",
      cached: true,
    });
    expect(
      describeCachedRegistryNameserverReference({
        kind: "empty",
        nameservers: [],
        source: "whois",
        fetchedAt: "2026-12-24T09:00:00.000Z",
      }),
    ).toMatchObject({ kind: "empty", cached: true, source: "whois" });
    expect(
      describeCachedRegistryNameserverReference({
        kind: "not_registered",
        nameservers: [],
        source: null,
        fetchedAt: "2026-12-24T09:00:00.000Z",
      }),
    ).toMatchObject({ kind: "not_registered", cached: true, source: null });
    expect(describeCachedRegistryNameserverReference(null)).toBeNull();
  });

  it("auto-queries only when nameservers are unknown and no long-term cache exists", () => {
    const cache = {
      kind: "available" as const,
      nameservers: ["ns1.registry.example"],
      source: "rdap" as const,
      fetchedAt: "2026-12-24T09:00:00.000Z",
    };
    expect(needsRegistryNameserverAutoLookup(undefined, null)).toBe(false);
    expect(needsRegistryNameserverAutoLookup({ nameserversKnown: true }, null)).toBe(false);
    expect(needsRegistryNameserverAutoLookup({ nameserversKnown: false }, null)).toBe(true);
    expect(needsRegistryNameserverAutoLookup({ nameserversKnown: false }, cache)).toBe(false);
  });
});

describe("registry nameserver reference helpers", () => {
  it("only requires a reference when registrar nameservers are unknown", () => {
    expect(needsRegistryNameserverReference(undefined)).toBe(false);
    expect(needsRegistryNameserverReference({})).toBe(false);
    expect(needsRegistryNameserverReference({ nameserversKnown: true })).toBe(false);
    expect(needsRegistryNameserverReference({ nameserversKnown: false })).toBe(true);
  });

  it("returns available hosts from nameserver details with source and fetch metadata", () => {
    const reference = describeRegistryNameserverReference(
      whoisResult({
        source: "whois",
        cached: true,
        nameserverDetails: [
          { host: "ns1.example.net", ipv4: [], ipv6: [] },
          { host: "ns2.example.net", ipv4: ["192.0.2.1"], ipv6: [] },
        ],
      }),
      "",
    );
    expect(reference).toEqual({
      kind: "available",
      hosts: ["ns1.example.net", "ns2.example.net"],
      source: "whois",
      fetchedAt: "2026-12-18T10:00:00.000Z",
      cached: true,
    });
  });

  it("falls back to nameserver strings when details are empty", () => {
    const reference = describeRegistryNameserverReference(
      whoisResult({ nameservers: ["ns1.example.net"] }),
      "",
    );
    expect(reference).toMatchObject({
      kind: "available",
      hosts: ["ns1.example.net"],
    });
  });

  it("distinguishes registered-empty, not-registered and terminal failures", () => {
    expect(describeRegistryNameserverReference(whoisResult({}), "")).toMatchObject({
      kind: "empty",
    });
    expect(
      describeRegistryNameserverReference(whoisResult({ status: "not_registered" }), ""),
    ).toMatchObject({ kind: "not_registered" });
    expect(
      describeRegistryNameserverReference(
        whoisResult({
          status: "timeout",
          errorCode: "WHOIS_TIMEOUT",
          errorMessage: "查询超时",
        }),
        "",
      ),
    ).toMatchObject({
      kind: "unavailable",
      message: "查询超时",
      errorCode: "WHOIS_TIMEOUT",
      fetchedAt: "2026-12-18T10:00:00.000Z",
    });
  });

  it("maps terminal failures without a server message and local API errors", () => {
    expect(
      describeRegistryNameserverReference(whoisResult({ status: "timeout" }), ""),
    ).toMatchObject({ kind: "unavailable", message: "注册局查询超时，请稍后重试。" });
    expect(
      describeRegistryNameserverReference(whoisResult({ status: "invalid" }), ""),
    ).toMatchObject({ kind: "unavailable", message: "无法查询该域名的注册局数据。" });
    expect(describeRegistryNameserverReference(null, "请求失败")).toEqual({
      kind: "unavailable",
      source: null,
      fetchedAt: null,
      cached: false,
      message: "请求失败",
      errorCode: null,
    });
    expect(describeRegistryNameserverReference(null, "")).toBeNull();
  });
});
