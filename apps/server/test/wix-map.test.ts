import { describe, expect, it } from "vitest";
import type { WixPremiumAsset, WixRegisteredDomain } from "../src/providers/wix/api.js";
import {
  mapWixPlaceholder,
  mapWixPremiumAsset,
  mapWixRegisteredDomain,
  mapWixStatus,
  normalizeWixHost,
  normalizeWixPremiumAsset,
  parseWixTimestamp,
  selectWixPremiumAsset,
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

const premiumNow = new Date("2026-12-24T00:00:00.000Z");

function premiumAsset(overrides: Partial<WixPremiumAsset> = {}): WixPremiumAsset {
  return {
    id: "asset-secret-id",
    status: "ACTIVE",
    renewalType: "AUTO_RENEW_ON",
    billingCycle: { cycleType: "RECURRING", cycleDuration: { unit: "YEAR", count: 1 } },
    createdDate: "2026-12-17T09:19:18.497Z",
    updatedDate: "2026-12-18T08:41:52.228Z",
    wixBillingDetails: { lastInvoiceDetails: { amount: "999.99", cardLast4: "4242" } },
    billingReference: { providerName: "secret-billing" },
    accountOwnerId: "owner-secret",
    premiumId: "premium-secret",
    domainsData: {
      domain: "Example.COM",
      primary: false,
      privacy: "NOT_PURCHASED",
      expirationDate: "2027-12-17T09:19:16.000Z",
      validExtendPeriod: {
        startTime: "2026-12-17T09:19:16.000Z",
        endTime: "2028-01-26T09:19:16.000Z",
      },
      validInRegistrar: true,
      redemptionPeriod: {
        startTime: "2028-01-26T09:19:16.000Z",
        endTime: "2028-02-25T09:19:16.000Z",
      },
      dnssecSupported: false,
      insuranceSupported: false,
      insuranceActivated: false,
    },
    ...overrides,
  };
}

describe("Wix premium asset mapping", () => {
  it("maps a discovered domain with expiry, auto-renew, privacy and whitelist-only raw", () => {
    const mapped = mapWixPremiumAsset("example.com", premiumAsset(), premiumNow);
    expect(mapped).toMatchObject({
      name: "example.com",
      tld: "com",
      statusRaw: "ACTIVE",
      statusNorm: "active",
      lifecycle: null,
      expiresAt: "2027-12-17T09:19:16.000Z",
      renewalAt: null,
      autoRenew: true,
      locked: false,
      privacy: false,
      nameservers: [],
      syncError: null,
    });
    expect(mapped.flags).toMatchObject({
      assetStatus: "ACTIVE",
      renewalTypeRaw: "AUTO_RENEW_ON",
      autoRenewKnown: true,
      privacyRaw: "NOT_PURCHASED",
      privacyEnabled: false,
      validInRegistrar: true,
      dnssecPurchased: false,
      insuranceSupported: false,
      insuranceActivated: false,
      nameserversKnown: false,
      billingCycle: { cycleType: "RECURRING", cycleDuration: { unit: "YEAR", count: 1 } },
      assetCreatedDate: "2026-12-17T09:19:18.497Z",
      assetUpdatedDate: "2026-12-18T08:41:52.228Z",
      redemptionPeriod: {
        startTime: "2028-01-26T09:19:16.000Z",
        endTime: "2028-02-25T09:19:16.000Z",
      },
    });
    const serialized = JSON.stringify({ raw: mapped.raw, flags: mapped.flags });
    for (const forbidden of [
      "asset-secret-id",
      "owner-secret",
      "premium-secret",
      "secret-billing",
      "4242",
      "wixBillingDetails",
      "billingReference",
      "accountOwnerId",
      "premiumId",
      "registrantContact",
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
    expect(Object.keys(mapped.raw).sort()).toEqual(
      [
        "assetCreatedDate",
        "assetStatus",
        "assetUpdatedDate",
        "billingCycle",
        "dnssecSupported",
        "expirationDate",
        "insuranceActivated",
        "insuranceSupported",
        "privacy",
        "redemptionPeriod",
        "renewalType",
        "validExtendPeriod",
        "validInRegistrar",
        "domain",
      ].sort(),
    );
  });

  it("maps renewal and privacy enums without guessing unknown values", () => {
    const cases: Array<[string | undefined, boolean, boolean]> = [
      ["AUTO_RENEW_ON", true, true],
      ["AUTO_RENEW_OFF", false, true],
      ["MANUAL", false, true],
      ["UNKNOWN_RENEWAL_TYPE", false, false],
      [undefined, false, false],
    ];
    for (const [renewalType, autoRenew, known] of cases) {
      const mapped = mapWixPremiumAsset("example.com", premiumAsset({ renewalType }), premiumNow);
      expect(mapped.autoRenew).toBe(autoRenew);
      expect(mapped.flags.autoRenewKnown).toBe(known);
    }

    const privacyCases: Array<[string | undefined, boolean]> = [
      ["PRIVACY_TURNED_ON", true],
      ["PRIVACY_TURNED_OFF", false],
      ["NOT_PURCHASED", false],
      ["UNKNOWN_PRIVACY", false],
      [undefined, false],
    ];
    for (const [privacy, expected] of privacyCases) {
      const mapped = mapWixPremiumAsset(
        "example.com",
        premiumAsset({ domainsData: { domain: "example.com", privacy } }),
        premiumNow,
      );
      expect(mapped.privacy).toBe(expected);
      expect(mapped.flags.privacyRaw).toBe(privacy && privacy !== "" ? privacy : null);
    }
  });

  it("derives status only from asset state, registrar validity and 30-day expiry window", () => {
    const expiring = mapWixPremiumAsset(
      "example.com",
      premiumAsset({
        domainsData: {
          domain: "example.com",
          validInRegistrar: true,
          expirationDate: "2027-01-10T00:00:00.000Z",
        },
      }),
      premiumNow,
    );
    expect(expiring.statusNorm).toBe("expiring");
    expect(expiring.statusRaw).toBe("ACTIVE");

    const expired = mapWixPremiumAsset(
      "example.com",
      premiumAsset({
        domainsData: {
          domain: "example.com",
          validInRegistrar: false,
          expirationDate: "2026-12-01T00:00:00.000Z",
        },
      }),
      premiumNow,
    );
    expect(expired.statusNorm).toBe("expired");
    expect(expired.statusRaw).toBe("ACTIVE");

    const inactive = mapWixPremiumAsset(
      "example.com",
      premiumAsset({
        status: "NOT_ACTIVE",
        domainsData: {
          domain: "example.com",
          validInRegistrar: true,
          expirationDate: "2027-12-17T09:19:16.000Z",
        },
      }),
      premiumNow,
    );
    expect(inactive.statusNorm).toBe("unknown");

    const invalidRegistrar = mapWixPremiumAsset(
      "example.com",
      premiumAsset({
        domainsData: {
          domain: "example.com",
          validInRegistrar: false,
          expirationDate: "2027-12-17T09:19:16.000Z",
        },
      }),
      premiumNow,
    );
    expect(invalidRegistrar.statusNorm).toBe("unknown");
  });

  it("normalizes only domain-bearing assets and selects duplicates deterministically", () => {
    expect(normalizeWixPremiumAsset({ status: "ACTIVE" })).toBeNull();
    expect(normalizeWixPremiumAsset({ domainsData: { domain: "bad_domain" } })).toBeNull();
    expect(
      normalizeWixPremiumAsset(premiumAsset({ domainsData: { domain: "Example.COM." } })),
    ).toMatchObject({
      domain: "example.com",
    });

    const inactiveNew = premiumAsset({
      status: "NOT_ACTIVE",
      updatedDate: "2026-12-25T00:00:00.000Z",
    });
    const activeOld = premiumAsset({
      status: "ACTIVE",
      updatedDate: "2026-12-18T00:00:00.000Z",
    });
    expect(selectWixPremiumAsset(inactiveNew, activeOld)).toBe(activeOld);

    const newer = premiumAsset({ updatedDate: "2026-12-20T00:00:00.000Z" });
    const older = premiumAsset({ updatedDate: "2026-12-19T00:00:00.000Z" });
    expect(selectWixPremiumAsset(older, newer)).toBe(newer);
    expect(selectWixPremiumAsset(newer, older)).toBe(newer);
  });
});
