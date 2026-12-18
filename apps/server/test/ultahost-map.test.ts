import { describe, expect, it } from "vitest";
import type {
  UltahostDomainDetail,
  UltahostDomainListItem,
} from "../src/providers/ultahost/api.js";
import {
  mapUltahostDomain,
  normalizeUltahostHost,
  normalizeUltahostStatus,
  parseUltahostDate,
} from "../src/providers/ultahost/map.js";

const NOW = new Date("2026-12-18T00:00:00.000Z");

function listItem(overrides: Partial<UltahostDomainListItem> = {}): UltahostDomainListItem {
  return {
    id: 117404,
    domain: "Example.COM",
    firstpaymentamount: "11.99",
    recurringamount: "16.99",
    registrationperiod: 1,
    registrationdate: "2026-12-18",
    nextduedate: "2027-12-18",
    status: "Active",
    registrar: "gransy",
    ...overrides,
  };
}

function detail(overrides: Partial<UltahostDomainDetail> = {}): UltahostDomainDetail {
  return {
    id: 117404,
    userid: 305767,
    orderid: 365485,
    type: "Register",
    domain: "Example.COM",
    firstpaymentamount: "11.99",
    recurringamount: "16.99",
    registrationperiod: 1,
    registrationdate: "2026-12-18",
    expirydate: "2027-12-18",
    nextduedate: "2027-12-18",
    nextinvoicedate: "2027-12-18",
    status: "Active",
    registrar: "gransy",
    subscriptionid: "sub-secret",
    promoid: 0,
    additionalnotes: "private note",
    paymentmethod: "banktransfer",
    dnsmanagement: 0,
    emailforwarding: 0,
    idprotection: 1,
    is_premium: 1,
    donotrenew: 0,
    reminders: "secret reminder",
    synced: 0,
    created_at: "0000-00-00 00:00:00",
    updated_at: "0000-00-00 00:00:00",
    ...overrides,
  };
}

describe("Ultahost status and date mapping", () => {
  it("maps documented status values without inventing active", () => {
    expect(normalizeUltahostStatus("Active", "2027-12-18T00:00:00.000Z", NOW)).toBe("active");
    expect(normalizeUltahostStatus("Active", "2026-12-01T00:00:00.000Z", NOW)).toBe("expired");
    expect(normalizeUltahostStatus("Active", "2027-01-10T00:00:00.000Z", NOW)).toBe("expiring");
    expect(normalizeUltahostStatus("Active", null, NOW)).toBe("unknown");
    expect(normalizeUltahostStatus("Pending", "2027-12-18T00:00:00.000Z", NOW)).toBe(
      "pending_verification",
    );
    expect(normalizeUltahostStatus("Pending Registration", null, NOW)).toBe("pending_verification");
    expect(normalizeUltahostStatus("Pending Transfer", null, NOW)).toBe("transferring");
    expect(normalizeUltahostStatus("Grace", null, NOW)).toBe("grace");
    expect(normalizeUltahostStatus("Redemption", null, NOW)).toBe("redemption");
    expect(normalizeUltahostStatus("Expired", null, NOW)).toBe("expired");
    expect(normalizeUltahostStatus("Fraud", null, NOW)).toBe("suspended");
    expect(normalizeUltahostStatus("Cancelled", null, NOW)).toBe("unknown");
    expect(normalizeUltahostStatus("Transferred Away", null, NOW)).toBe("unknown");
    expect(normalizeUltahostStatus("Something New", null, NOW)).toBe("unknown");
  });

  it("parses date-only, datetime, zero and invalid dates", () => {
    expect(parseUltahostDate("2027-12-18")).toBe("2027-12-18T00:00:00.000Z");
    expect(parseUltahostDate("0000-00-00")).toBeNull();
    expect(parseUltahostDate("")).toBeNull();
    expect(parseUltahostDate("not-a-date")).toBeNull();
    expect(normalizeUltahostHost("  NS1.Example.COM. ")).toBe("ns1.example.com");
  });
});

describe("Ultahost domain mapping", () => {
  it("maps known detail fields and keeps NS/lock unknown", () => {
    const mapped = mapUltahostDomain(listItem(), detail(), null, NOW);
    expect(mapped).toMatchObject({
      name: "example.com",
      tld: "com",
      statusRaw: "Active",
      statusNorm: "active",
      lifecycle: "Active",
      expiresAt: "2027-12-18T00:00:00.000Z",
      renewalAt: "2027-12-18T00:00:00.000Z",
      autoRenew: true,
      locked: false,
      privacy: true,
      nameservers: [],
      detailSyncedAt: NOW.toISOString(),
      syncError: null,
    });
    expect(mapped.flags).toMatchObject({
      ultahostDomainId: 117404,
      registrationDate: "2026-12-18T00:00:00.000Z",
      registrationPeriod: 1,
      registrarName: "gransy",
      ultahostType: "Register",
      autoRenewRaw: 0,
      idProtection: 1,
      dnsManagement: 0,
      emailForwarding: 0,
      isPremium: 1,
      nameserversKnown: false,
      lockKnown: false,
      detailMissing: false,
    });
  });

  it("maps donotrenew and privacy flags and keeps sensitive fields out of raw", () => {
    const mapped = mapUltahostDomain(
      listItem(),
      detail({ donotrenew: 1, idprotection: 0, is_premium: 0 }),
      null,
      NOW,
    );
    expect(mapped.autoRenew).toBe(false);
    expect(mapped.privacy).toBe(false);
    expect(mapped.flags.isPremium).toBe(0);
    const serialized = JSON.stringify({ raw: mapped.raw, flags: mapped.flags });
    expect(serialized).not.toContain("sub-secret");
    expect(serialized).not.toContain("private note");
    expect(serialized).not.toContain("secret reminder");
    expect(serialized).not.toContain("banktransfer");
    expect(serialized).not.toContain("305767");
    expect(serialized).not.toContain("365485");
    expect(mapped.raw).toMatchObject({
      id: 117404,
      domain: "example.com",
      status: "Active",
      registrationdate: "2026-12-18",
      expirydate: "2027-12-18",
      nextduedate: "2027-12-18",
      donotrenew: 1,
      idprotection: 0,
      is_premium: 0,
    });
  });

  it("falls back to nextduedate when expirydate is a zero date", () => {
    const mapped = mapUltahostDomain(
      listItem(),
      detail({ expirydate: "0000-00-00", status: "Pending", donotrenew: 0 }),
      null,
      NOW,
    );
    expect(mapped.statusNorm).toBe("pending_verification");
    expect(mapped.expiresAt).toBe("2027-12-18T00:00:00.000Z");
  });

  it("builds a list-only placeholder for detail failures and strips forbidden fields", () => {
    const mapped = mapUltahostDomain(
      listItem({ domain: "Second.COM." }),
      null,
      "域名不存在或不属于该 Ultahost 账号。",
      NOW,
    );
    expect(mapped.name).toBe("second.com");
    expect(mapped.tld).toBe("com");
    expect(mapped.statusNorm).toBe("active");
    expect(mapped.expiresAt).toBe("2027-12-18T00:00:00.000Z");
    expect(mapped.autoRenew).toBe(false);
    expect(mapped.privacy).toBe(false);
    expect(mapped.locked).toBe(false);
    expect(mapped.nameservers).toEqual([]);
    expect(mapped.flags).toMatchObject({
      ultahostDomainId: 117404,
      detailMissing: true,
      nameserversKnown: false,
      lockKnown: false,
    });
    expect(mapped.detailSyncedAt).toBeNull();
    expect(mapped.syncError).toContain("不属于");
    const serialized = JSON.stringify(mapped.raw);
    expect(serialized).not.toContain("305767");
    expect(serialized).not.toContain("firstpaymentamount");
    expect(serialized).not.toContain("recurringamount");
  });
});
