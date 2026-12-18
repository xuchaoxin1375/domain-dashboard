import type { WhoisLookupResult } from "@domain-dashboard/shared";
import { describe, expect, it } from "vitest";
import {
  describeRegistryNameserverReference,
  needsRegistryNameserverReference,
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
