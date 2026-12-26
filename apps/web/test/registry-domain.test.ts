import type {
  DomainDetail,
  DomainListItem,
  RegistryDomainSnapshot,
  RegistryDomainSummary,
  WhoisLookupResult,
} from "@domain-dashboard/shared";
import { describe, expect, it } from "vitest";
import {
  compareRegistryDomain,
  describeDomainListRegistryFallback,
  describeRegistryNameserverReference,
  mergeRegistrySnapshotResults,
  needsRegistryDomainAutoLookup,
  needsRegistryReferenceBlock,
  pendingRegistrySnapshotDomainIds,
  REGISTRY_COMPARISON_FIELD_ORDER,
  REGISTRY_COMPARISON_STATUS_LABELS,
  registryFailureFromLookup,
} from "../src/lib/registry-domain.js";

const FETCHED_AT = "2026-12-26T09:00:00.000Z";

function summary(overrides: Partial<RegistryDomainSummary> = {}): RegistryDomainSummary {
  return {
    status: "registered",
    source: "rdap",
    fetchedAt: FETCHED_AT,
    partial: false,
    registrar: "Example Registrar",
    registry: "Verisign",
    expiresAt: "2027-01-01T00:00:00.000Z",
    createdAt: "2020-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    deletionDate: null,
    transferLock: true,
    dnssec: true,
    privacyEnabled: false,
    nameservers: ["ns1.registry.example", "ns2.registry.example"],
    statuses: ["clientTransferProhibited"],
    ...overrides,
  };
}

function listItem(overrides: Partial<DomainListItem> = {}): DomainListItem {
  return {
    id: "d-1",
    accountId: "a-1",
    accountLabel: "Spaceship Demo",
    accountKind: "live",
    accountStatus: "connected",
    accountBlocked: false,
    stopped: false,
    provider: "spaceship",
    name: "example.com",
    unicodeName: null,
    tld: "com",
    statusRaw: "ACTIVE",
    statusNorm: "active",
    lifecycle: null,
    expiresAt: "2027-01-01T00:00:00.000Z",
    renewalAt: null,
    autoRenew: true,
    autoRenewKnown: true,
    locked: true,
    privacy: false,
    nameservers: [{ host: "ns1.api.example" }, { host: "ns2.api.example" }],
    nameserversKnown: true,
    lastSyncedAt: "2026-12-25T10:00:00.000Z",
    detailSyncedAt: null,
    syncError: null,
    registryDomain: summary(),
    ...overrides,
  };
}

function detail(overrides: Partial<DomainDetail> = {}): DomainDetail {
  const item = listItem();
  return {
    id: item.id,
    accountId: item.accountId,
    accountLabel: item.accountLabel,
    accountKind: item.accountKind,
    accountStatus: item.accountStatus,
    accountBlocked: item.accountBlocked,
    stopped: item.stopped,
    provider: "openprovider",
    name: item.name,
    unicodeName: null,
    tld: item.tld,
    statusRaw: item.statusRaw,
    statusNorm: item.statusNorm,
    lifecycle: null,
    expiresAt: "2027-01-01T00:00:00.000Z",
    renewalAt: null,
    autoRenew: true,
    autoRenewKnown: true,
    locked: true,
    privacy: false,
    nameservers: [{ host: "ns1.api.example" }, { host: "ns2.api.example" }],
    nameserversKnown: true,
    lastSyncedAt: item.lastSyncedAt,
    detailSyncedAt: null,
    syncError: null,
    flags: {},
    rawStatus: "ACTIVE",
    recentOperations: [],
    dnssec: { status: "enabled", supported: true, canDisable: true },
    registryDomain: snapshot(),
    ...overrides,
  };
}

function snapshot(overrides: Partial<RegistryDomainSnapshot> = {}): RegistryDomainSnapshot {
  return {
    domain: "example.com",
    source: "rdap",
    tld: "com",
    unicodeName: null,
    punycodeName: null,
    registry: "Verisign",
    reseller: null,
    registrar: "Example Registrar",
    registrarIanaId: "376",
    registrarUrl: "https://registrar.example",
    registrarEmail: "support@registrar.example",
    registrarPhone: null,
    registrarAddress: null,
    statuses: ["clientTransferProhibited"],
    statusDetails: [],
    holdStatuses: [],
    createdAt: "2020-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    expiresAt: "2027-01-01T00:00:00.000Z",
    deletionDate: null,
    transferLock: true,
    nameservers: ["ns2.registry.example", "NS1.REGISTRY.EXAMPLE."],
    nameserverDetails: [],
    dnssec: true,
    dsRecords: [],
    privacyEnabled: false,
    abuseEmail: null,
    whoisServer: null,
    rdapServers: ["https://rdap.verisign.com/com/v1/"],
    attempts: [],
    errorCode: null,
    errorMessage: null,
    warnings: [],
    fetchedAt: FETCHED_AT,
    durationMs: 120,
    status: "registered",
    partial: false,
    ...overrides,
  };
}

function whoisResult(overrides: Partial<WhoisLookupResult> = {}): WhoisLookupResult {
  return {
    ...snapshot(),
    status: "registered",
    cached: false,
    fetchedAt: FETCHED_AT,
    raw: null,
    ...overrides,
  };
}

describe("domain list registry fallback models", () => {
  it("uses light fallback only for missing, unknown or account-unavailable fields", () => {
    const expiryMissing = listItem({
      expiresAt: null,
      registryDomain: summary({ expiresAt: "2028-02-03T00:00:00.000Z" }),
    });
    expect(describeDomainListRegistryFallback(expiryMissing, "expiry")).toMatchObject({
      field: "expiry",
      expiresAt: "2028-02-03T00:00:00.000Z",
      cardText: "2028-02-03（注册局参考）",
    });
    expect(describeDomainListRegistryFallback(listItem(), "expiry")).toBeNull();
    expect(
      describeDomainListRegistryFallback(
        listItem({ accountStatus: "error", registryDomain: summary() }),
        "expiry",
      )?.cardText,
    ).toContain("2027-01-01");
    expect(
      describeDomainListRegistryFallback(
        listItem({ expiresAt: null, registryDomain: summary({ expiresAt: null }) }),
        "expiry",
      ),
    ).toBeNull();

    const nsUnknown = listItem({
      provider: "wix",
      nameserversKnown: false,
      nameservers: [],
    });
    const nsFallback = describeDomainListRegistryFallback(nsUnknown, "nameservers");
    expect(nsFallback).toMatchObject({
      primaryHost: "ns1.registry.example",
      extraCount: 1,
      cardText: "ns1.registry.example, ns2.registry.example（注册局参考）",
    });
    expect(nsFallback?.title).toContain("注册局参考（非注册商 API 返回）");
    expect(nsFallback?.title).toContain("RDAP");
    expect(nsFallback?.title).toContain("可能有延迟");
    expect(nsFallback?.srText).toContain("上次查询");
    expect(describeDomainListRegistryFallback(listItem(), "nameservers")).toBeNull();
    expect(
      describeDomainListRegistryFallback(
        listItem({ nameserversKnown: false, nameservers: [], registryDomain: null }),
        "nameservers",
      ),
    ).toBeNull();
    expect(
      describeDomainListRegistryFallback(
        listItem({
          provider: "wix",
          nameserversKnown: false,
          nameservers: [],
          registryDomain: summary({ status: "not_registered" }),
        }),
        "nameservers",
      ),
    ).toBeNull();
    expect(
      describeDomainListRegistryFallback(
        listItem({
          provider: "wix",
          nameserversKnown: false,
          nameservers: [],
          registryDomain: summary({ nameservers: [] }),
        }),
        "nameservers",
      ),
    ).toBeNull();

    const lockUnknown = listItem({ provider: "ultahost" });
    expect(describeDomainListRegistryFallback(lockUnknown, "locked")).toMatchObject({
      locked: true,
      cardText: "已锁（注册局参考）",
    });
    expect(describeDomainListRegistryFallback(listItem(), "locked")).toBeNull();
    expect(
      describeDomainListRegistryFallback(
        listItem({ provider: "ultahost", registryDomain: summary({ transferLock: null }) }),
        "locked",
      ),
    ).toBeNull();
  });

  it("requests only fallback candidates without any snapshot, capped to the batch limit", () => {
    const missing = listItem({ id: "d-missing", expiresAt: null, registryDomain: null });
    const cached = listItem({ id: "d-cached" });
    const healthy = listItem({
      id: "d-healthy",
      registryDomain: null,
    });
    const accountError = listItem({
      id: "d-account-error",
      accountStatus: "error",
      registryDomain: null,
    });
    const lockUnknown = listItem({ id: "d-lock", provider: "wix", registryDomain: null });
    expect(
      pendingRegistrySnapshotDomainIds([healthy, cached, missing, accountError, lockUnknown]),
    ).toEqual(["d-missing", "d-account-error", "d-lock"]);
  });

  it("merges batch results only into matching items without an existing snapshot", () => {
    const pending = listItem({ id: "d-1", registryDomain: null });
    const failed = listItem({ id: "d-2", registryDomain: null });
    const existing = listItem({ id: "d-3", registryDomain: summary({ source: "whois" }) });
    const items = [pending, failed, existing];
    const resolved = summary({ source: "whois", fetchedAt: "2026-12-26T10:00:00.000Z" });
    const merged = mergeRegistrySnapshotResults(items, {
      items: [
        { domainId: "d-1", registryDomain: resolved, errorCode: null },
        { domainId: "d-2", registryDomain: null, errorCode: "timeout" },
        { domainId: "d-3", registryDomain: resolved, errorCode: null },
      ],
    });
    expect(merged).not.toBe(items);
    expect(merged[0]?.registryDomain).toEqual(resolved);
    expect(merged[1]).toBe(failed);
    expect(merged[2]).toBe(existing);
    expect(
      mergeRegistrySnapshotResults(items, {
        items: [{ domainId: "d-2", registryDomain: null, errorCode: "timeout" }],
      }),
    ).toBe(items);
  });
});

describe("registry auto lookup and detail reference helpers", () => {
  it("auto-queries only fallback candidates without an existing snapshot", () => {
    expect(needsRegistryDomainAutoLookup(listItem({ registryDomain: null }))).toBe(false);
    expect(needsRegistryDomainAutoLookup(listItem({ registryDomain: null, expiresAt: null }))).toBe(
      true,
    );
    expect(
      needsRegistryDomainAutoLookup(
        listItem({ registryDomain: summary({ partial: true }), expiresAt: null }),
      ),
    ).toBe(false);
    expect(
      needsRegistryDomainAutoLookup(listItem({ registryDomain: null, nameserversKnown: false })),
    ).toBe(true);
    expect(needsRegistryDomainAutoLookup(listItem({ registryDomain: null, provider: "wix" }))).toBe(
      true,
    );
  });

  it("shows the compact nameserver reference for unknown, empty or account-unavailable NS", () => {
    expect(needsRegistryReferenceBlock(listItem())).toBe(false);
    expect(needsRegistryReferenceBlock(listItem({ nameserversKnown: false }))).toBe(true);
    expect(needsRegistryReferenceBlock(listItem({ nameservers: [] }))).toBe(true);
    expect(needsRegistryReferenceBlock(listItem({ accountStatus: "error" }))).toBe(true);
    expect(needsRegistryReferenceBlock(listItem({ accountBlocked: true }))).toBe(true);
  });

  it("maps snapshot and failure states for the nameserver reference block", () => {
    expect(
      describeRegistryNameserverReference(
        snapshot({
          nameservers: ["ns1.registry.example", "ns1.registry.example", "ns2.registry.example"],
        }),
        "",
      ),
    ).toEqual({
      kind: "available",
      hosts: ["ns1.registry.example", "ns2.registry.example"],
      source: "rdap",
      fetchedAt: FETCHED_AT,
      partial: false,
    });
    expect(describeRegistryNameserverReference(snapshot({ nameservers: [] }), "")).toMatchObject({
      kind: "empty",
    });
    expect(
      describeRegistryNameserverReference(snapshot({ status: "not_registered" }), ""),
    ).toMatchObject({ kind: "not_registered" });
    expect(describeRegistryNameserverReference(snapshot({ partial: true }), "")).toMatchObject({
      partial: true,
    });
    expect(describeRegistryNameserverReference(null, "请求失败", "HTTP_ERROR")).toEqual({
      kind: "unavailable",
      hosts: [],
      source: null,
      fetchedAt: null,
      partial: false,
      message: "请求失败",
      errorCode: "HTTP_ERROR",
    });
    expect(describeRegistryNameserverReference(null, "")).toBeNull();
  });

  it("maps terminal lookup failures and leaves deterministic results to snapshots", () => {
    expect(registryFailureFromLookup(whoisResult())).toBeNull();
    expect(registryFailureFromLookup(whoisResult({ status: "not_registered" }))).toBeNull();
    expect(
      registryFailureFromLookup({
        status: "timeout",
        errorCode: "WHOIS_TIMEOUT",
        errorMessage: "查询超时",
      }),
    ).toEqual({ message: "查询超时", errorCode: "WHOIS_TIMEOUT" });
    expect(
      registryFailureFromLookup({
        status: "invalid",
        errorCode: "INVALID_DOMAIN",
        errorMessage: null,
      }),
    ).toEqual({ message: "无法查询该域名的注册局数据。", errorCode: "INVALID_DOMAIN" });
    expect(
      registryFailureFromLookup({ status: "failed", errorCode: null, errorMessage: null }),
    ).toEqual({ message: "注册局查询失败，请稍后重试。", errorCode: null });
  });
});

describe("registry comparison model", () => {
  it("compares normalized fields and reports consistent summary counts", () => {
    const result = compareRegistryDomain(
      detail({
        expiresAt: "2027-01-01T15:00:00.000Z",
        nameservers: [{ host: "NS2.API.EXAMPLE." }, { host: "ns1.api.example" }],
        locked: true,
        dnssec: { status: "enabled", supported: true, canDisable: true },
        privacy: false,
      }),
      snapshot({
        expiresAt: "2027-01-01T00:00:00.000Z",
        nameservers: ["ns1.api.example", "ns2.api.example"],
        transferLock: true,
        dnssec: true,
        privacyEnabled: false,
      }),
    );
    expect(result.items.map((item) => item.key)).toEqual([...REGISTRY_COMPARISON_FIELD_ORDER]);
    expect(result.items.map((item) => item.status)).toEqual([
      "match",
      "match",
      "match",
      "match",
      "match",
    ]);
    expect(result.counts).toEqual({
      match: 5,
      diff: 0,
      registry_only: 0,
      api_only: 0,
      not_comparable: 0,
    });
    expect(result.items[0]?.statusLabel).toBe(REGISTRY_COMPARISON_STATUS_LABELS.match);
  });

  it("marks differences and one-sided or non-comparable fields", () => {
    const result = compareRegistryDomain(
      detail({
        expiresAt: "2027-01-01T00:00:00.000Z",
        nameservers: [{ host: "ns1.api.example" }],
        locked: false,
        dnssec: { status: "unknown", supported: true, canDisable: false },
        privacy: true,
      }),
      snapshot({
        expiresAt: "2027-02-01T00:00:00.000Z",
        nameservers: ["ns1.api.example", "ns2.registry.example"],
        transferLock: true,
        dnssec: true,
        privacyEnabled: null,
      }),
    );
    const byKey = Object.fromEntries(result.items.map((item) => [item.key, item]));
    expect(byKey.expiry?.status).toBe("diff");
    expect(byKey.nameservers?.status).toBe("diff");
    expect(byKey.transferLock?.status).toBe("diff");
    expect(byKey.dnssec?.status).toBe("registry_only");
    expect(byKey.privacy?.status).toBe("not_comparable");
    expect(result.counts.diff).toBe(3);
    expect(result.counts.registry_only).toBe(1);
    expect(result.counts.not_comparable).toBe(1);
  });

  it("treats unsupported lock/dnssec and missing registry privacy as non-comparable", () => {
    const result = compareRegistryDomain(
      detail({
        provider: "wix",
        expiresAt: null,
        nameservers: [],
        nameserversKnown: false,
        locked: true,
        privacy: false,
        registryDomain: snapshot({
          transferLock: null,
          dnssec: null,
          privacyEnabled: null,
          expiresAt: null,
          nameservers: [],
        }),
      }),
      snapshot({
        transferLock: null,
        dnssec: null,
        privacyEnabled: null,
        expiresAt: null,
        nameservers: [],
      }),
    );
    for (const item of result.items) {
      expect(item.status).toBe("not_comparable");
    }
    expect(result.counts.not_comparable).toBe(5);
  });
});
