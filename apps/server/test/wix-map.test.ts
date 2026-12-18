import { describe, expect, it } from "vitest";
import type { WixRegisteredDomain } from "../src/providers/wix/api.js";
import {
  mapWixPlaceholder,
  mapWixRegisteredDomain,
  mapWixStatus,
  normalizeWixHost,
  parseWixTimestamp,
} from "../src/providers/wix/map.js";

const now = new Date("2026-12-18T00:00:00.000Z");

function registeredDomain(overrides: Partial<WixRegisteredDomain> = {}): WixRegisteredDomain {
  return {
    id: "Example.COM",
    domain: "Example.COM",
    createdDate: "2026-12-15T10:20:30.000Z",
    updatedDate: "2026-12-16T11:22:33.000Z",
    nameServers: ["NS1.WIXDNS.NET.", "ns2.wixdns.net"],
    icannVerification: {
      status: "PENDING",
      pending: {
        deactivationDate: "2026-12-25T00:00:00.000Z",
        pendingEmails: ["owner@example.com"],
      },
    },
    addons: {
      privacy: { enabled: true },
      dnssec: { enabled: false },
      insurance: { enabled: true, activated: false },
    },
    tldData: { tldType: "CA", caOptions: { legalType: { value: "CCT" } } },
    subscriptionId: "11111111-2222-3333-4444-555555555555",
    registrantContact: {
      firstName: "Jane",
      lastName: "Doe",
      email: "secret@example.com",
      phone: "+1.2125551234",
    },
    adminContact: { email: "admin@example.com" },
    techContact: { email: "tech@example.com" },
    ...overrides,
  };
}

describe("Wix status and timestamp mapping", () => {
  it("maps ICANN verification status without inferring active", () => {
    expect(mapWixStatus("PENDING")).toEqual({
      statusRaw: "PENDING",
      statusNorm: "pending_verification",
    });
    expect(mapWixStatus("deactivated")).toEqual({
      statusRaw: "DEACTIVATED",
      statusNorm: "suspended",
    });
    expect(mapWixStatus("VERIFIED")).toEqual({ statusRaw: "VERIFIED", statusNorm: "unknown" });
    expect(mapWixStatus(null)).toEqual({ statusRaw: "UNKNOWN", statusNorm: "unknown" });
  });

  it("parses string and protobuf-style timestamps", () => {
    expect(parseWixTimestamp("2026-12-15T10:20:30.000Z")).toBe("2026-12-15T10:20:30.000Z");
    expect(parseWixTimestamp({ seconds: "1797501760", nanos: 0 })).toBe("2026-12-17T10:02:40.000Z");
    expect(parseWixTimestamp("not a date")).toBeNull();
    expect(parseWixTimestamp(null)).toBeNull();
    expect(normalizeWixHost("  NS1.Example.COM. ")).toBe("ns1.example.com");
  });
});

describe("Wix registered domain mapping", () => {
  it("maps known fields and keeps unknown lifecycle fields empty", () => {
    const mapped = mapWixRegisteredDomain("example.com", registeredDomain(), now);
    expect(mapped.name).toBe("example.com");
    expect(mapped.tld).toBe("com");
    expect(mapped.statusRaw).toBe("PENDING");
    expect(mapped.statusNorm).toBe("pending_verification");
    expect(mapped.lifecycle).toBeNull();
    expect(mapped.expiresAt).toBeNull();
    expect(mapped.renewalAt).toBeNull();
    expect(mapped.autoRenew).toBe(false);
    expect(mapped.locked).toBe(false);
    expect(mapped.privacy).toBe(true);
    expect(mapped.nameservers).toEqual([
      { host: "ns1.wixdns.net", provider: "wix" },
      { host: "ns2.wixdns.net", provider: "wix" },
    ]);
    expect(mapped.flags).toMatchObject({
      icannVerificationStatus: "PENDING",
      registrationDate: "2026-12-15T10:20:30.000Z",
      updatedDate: "2026-12-16T11:22:33.000Z",
      privacyEnabled: true,
      dnssecEnabled: false,
      insuranceEnabled: true,
      insuranceActivated: false,
      tldType: "CA",
      detailMissing: false,
    });
    expect(mapped.detailSyncedAt).toBe(now.toISOString());
    expect(mapped.syncError).toBeNull();
  });

  it("strips contacts, tld data, pending emails and subscription id from raw", () => {
    const mapped = mapWixRegisteredDomain("example.com", registeredDomain(), now);
    const serialized = JSON.stringify({ raw: mapped.raw, flags: mapped.flags });
    expect(serialized).not.toContain("secret@example.com");
    expect(serialized).not.toContain("admin@example.com");
    expect(serialized).not.toContain("tech@example.com");
    expect(serialized).not.toContain("owner@example.com");
    expect(serialized).not.toContain("11111111-2222-3333-4444-555555555555");
    expect(serialized).not.toContain("registrantContact");
    expect(serialized).not.toContain("tldData");
    expect(serialized).not.toContain("caOptions");
    expect(serialized).not.toContain("+1.2125551234");
    expect(mapped.raw).toMatchObject({
      domain: "example.com",
      nameServers: ["ns1.wixdns.net", "ns2.wixdns.net"],
      icannVerification: { status: "PENDING" },
      addons: {
        privacy: { enabled: true },
        dnssec: { enabled: false },
        insurance: { enabled: true, activated: false },
      },
    });
  });

  it("maps deactivated and verified statuses", () => {
    const deactivated = mapWixRegisteredDomain(
      "example.com",
      registeredDomain({ icannVerification: { status: "DEACTIVATED" } }),
      now,
    );
    expect(deactivated.statusNorm).toBe("suspended");
    expect(deactivated.statusRaw).toBe("DEACTIVATED");

    const verified = mapWixRegisteredDomain(
      "example.com",
      registeredDomain({ icannVerification: { status: "VERIFIED" }, addons: undefined }),
      now,
    );
    expect(verified.statusNorm).toBe("unknown");
    expect(verified.statusRaw).toBe("VERIFIED");
    expect(verified.privacy).toBe(false);
    expect(verified.flags.privacyEnabled).toBeNull();
  });

  it("builds a placeholder for domain-level detail failures", () => {
    const mapped = mapWixPlaceholder("Second.COM.", "域名不存在或不属于该 Wix 账号。", now);
    expect(mapped.name).toBe("second.com");
    expect(mapped.tld).toBe("com");
    expect(mapped.statusNorm).toBe("unknown");
    expect(mapped.nameservers).toEqual([]);
    expect(mapped.flags.detailMissing).toBe(true);
    expect(mapped.detailSyncedAt).toBeNull();
    expect(mapped.syncError).toContain("不属于");
    expect(mapped.raw).toEqual({ domain: "second.com" });
  });
});
