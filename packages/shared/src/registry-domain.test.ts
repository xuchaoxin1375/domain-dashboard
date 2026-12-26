import { describe, expect, it } from "vitest";
import {
  isAccountApiUnavailable,
  isRegistryFallbackCandidate,
  registryDomainSnapshotFromLookup,
  registryDomainSummaryFromSnapshot,
} from "./registry-domain.js";
import type { WhoisLookupResult } from "./whois.js";

function whoisResult(overrides: Partial<WhoisLookupResult> = {}): WhoisLookupResult {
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
    registrarIanaId: "376",
    registrarUrl: "https://registrar.example",
    registrarEmail: "support@registrar.example",
    registrarPhone: null,
    registrarAddress: null,
    statuses: ["clientTransferProhibited"],
    statusDetails: [{ status: "clientTransferProhibited", description: "Locked", raw: "raw" }],
    holdStatuses: [],
    createdAt: "2020-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    expiresAt: "2027-01-01T00:00:00.000Z",
    deletionDate: null,
    transferLock: true,
    nameservers: ["ns1.example.com", "ns2.example.com"],
    nameserverDetails: [
      { host: "ns1.example.com", ipv4: ["192.0.2.1"], ipv6: [] },
      { host: "ns2.example.com", ipv4: [], ipv6: [] },
    ],
    dnssec: false,
    dsRecords: [],
    privacyEnabled: false,
    abuseEmail: null,
    whoisServer: null,
    rdapServers: ["https://rdap.verisign.com/com/v1/"],
    attempts: [],
    errorCode: null,
    errorMessage: null,
    warnings: [],
    fetchedAt: "2026-12-26T09:00:00.000Z",
    durationMs: 120,
    cached: true,
    raw: { format: "rdap_json", text: '{"secret":"raw response"}' },
    ...overrides,
  };
}

describe("registry fallback domain eligibility", () => {
  it("treats account error or blocked as API unavailable", () => {
    expect(isAccountApiUnavailable({ accountStatus: "error", accountBlocked: false })).toBe(true);
    expect(isAccountApiUnavailable({ accountStatus: "connected", accountBlocked: true })).toBe(
      true,
    );
    expect(isAccountApiUnavailable({ accountStatus: "connected", accountBlocked: false })).toBe(
      false,
    );
    expect(isAccountApiUnavailable({ accountStatus: "unknown", accountBlocked: false })).toBe(
      false,
    );
  });

  it("matches all fallback conditions and excludes healthy complete domains", () => {
    const healthy = {
      accountStatus: "connected" as const,
      accountBlocked: false,
      expiresAt: "2027-01-01T00:00:00.000Z",
      nameserversKnown: true,
      nameservers: [{ host: "ns1.api.example" }],
      provider: "spaceship" as const,
    };
    expect(isRegistryFallbackCandidate(healthy)).toBe(false);
    expect(isRegistryFallbackCandidate({ ...healthy, accountStatus: "error" })).toBe(true);
    expect(isRegistryFallbackCandidate({ ...healthy, accountBlocked: true })).toBe(true);
    expect(isRegistryFallbackCandidate({ ...healthy, expiresAt: null })).toBe(true);
    expect(isRegistryFallbackCandidate({ ...healthy, nameserversKnown: false })).toBe(true);
    expect(isRegistryFallbackCandidate({ ...healthy, nameservers: [] })).toBe(true);
    expect(isRegistryFallbackCandidate({ ...healthy, provider: "wix" })).toBe(true);
    expect(isRegistryFallbackCandidate({ ...healthy, provider: "ultahost" })).toBe(true);
  });
});

describe("registry domain snapshot projection", () => {
  it("keeps deterministic public fields and strips raw and cached", () => {
    const snapshot = registryDomainSnapshotFromLookup(whoisResult());
    expect(snapshot).not.toBeNull();
    expect(snapshot).toMatchObject({
      domain: "example.com",
      status: "registered",
      source: "rdap",
      fetchedAt: "2026-12-26T09:00:00.000Z",
      partial: false,
      transferLock: true,
      nameservers: ["ns1.example.com", "ns2.example.com"],
      statusDetails: [{ status: "clientTransferProhibited", description: "Locked", raw: "raw" }],
    });
    expect(snapshot).not.toHaveProperty("raw");
    expect(snapshot).not.toHaveProperty("cached");
    expect(JSON.stringify(snapshot)).not.toContain("raw response");
  });

  it("accepts not_registered but returns null for failure statuses", () => {
    expect(
      registryDomainSnapshotFromLookup(whoisResult({ status: "not_registered", raw: null })),
    ).toMatchObject({ status: "not_registered", partial: false });
    for (const status of ["timeout", "failed", "invalid"] as const) {
      expect(registryDomainSnapshotFromLookup(whoisResult({ status }))).toBeNull();
    }
  });

  it("projects the compact list summary without raw or contact payloads", () => {
    const snapshot = registryDomainSnapshotFromLookup(whoisResult());
    expect(snapshot).not.toBeNull();
    if (!snapshot) return;
    const summary = registryDomainSummaryFromSnapshot(snapshot);
    expect(summary).toEqual({
      status: "registered",
      source: "rdap",
      fetchedAt: "2026-12-26T09:00:00.000Z",
      partial: false,
      registrar: "Example Registrar",
      registry: "Verisign",
      expiresAt: "2027-01-01T00:00:00.000Z",
      createdAt: "2020-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      deletionDate: null,
      transferLock: true,
      dnssec: false,
      privacyEnabled: false,
      nameservers: ["ns1.example.com", "ns2.example.com"],
      statuses: ["clientTransferProhibited"],
    });
    expect(summary).not.toHaveProperty("raw");
    expect(summary).not.toHaveProperty("cached");
  });
});
