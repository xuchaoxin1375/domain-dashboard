import { describe, expect, it } from "vitest";
import type { DynadotDomainRecord } from "../src/providers/dynadot/api.js";
import {
  mapDynadotDomain,
  mapDynadotProfile,
  normalizeDynadotHost,
  normalizeDynadotStatus,
  parseDynadotAutoRenew,
  parseDynadotPrivacy,
  parseDynadotTimestamp,
} from "../src/providers/dynadot/map.js";

const NOW = new Date("2026-12-25T00:00:00.000Z");
const FUTURE_MS = Date.parse("2027-12-25T00:00:00.000Z");

function record(overrides: Partial<DynadotDomainRecord> = {}): DynadotDomainRecord {
  return {
    domain_name: "Example.COM",
    expiration_date: FUTURE_MS,
    registration_date: Date.parse("2026-12-25T00:00:00.000Z"),
    glue_info: {
      glue_type: "name_servers",
      nameserver_list: [
        { server_name: "NS1.Example.NET.", ip_list: ["192.0.2.1"] },
        { server_name: "ns2.example.net" },
      ],
    },
    locked: true,
    disabled: false,
    hold: false,
    udrp_locked: false,
    registrant_unverified: false,
    privacy: "full",
    renew_option: "auto",
    status: "active",
    transfer_lock_end_date: Date.parse("2027-01-01T00:00:00.000Z"),
    note: "private note",
    folder_name: "secret folder",
    registrant_contact_id: 98765,
    account_balance: "123.45",
    dns_main_list: [{ record_type: "a", record_value1: "192.0.2.55" }],
    ...overrides,
  };
}

describe("Dynadot status, date and option mapping", () => {
  it("maps documented status values and active expiry windows", () => {
    expect(normalizeDynadotStatus("active", "2027-12-25T00:00:00.000Z", NOW)).toBe("active");
    expect(normalizeDynadotStatus("active", "2027-01-10T00:00:00.000Z", NOW)).toBe("expiring");
    expect(normalizeDynadotStatus("active", "2026-12-01T00:00:00.000Z", NOW)).toBe("expired");
    expect(normalizeDynadotStatus("active", null, NOW)).toBe("unknown");
    expect(
      normalizeDynadotStatus("active", "2027-12-25T00:00:00.000Z", NOW, { disabled: true }),
    ).toBe("suspended");
    expect(normalizeDynadotStatus("active", "2027-12-25T00:00:00.000Z", NOW, { hold: true })).toBe(
      "suspended",
    );
    expect(normalizeDynadotStatus("deleted grace", null, NOW)).toBe("grace");
    expect(normalizeDynadotStatus("expired", null, NOW)).toBe("expired");
    expect(normalizeDynadotStatus("expired (pull)", null, NOW)).toBe("expired");
    expect(normalizeDynadotStatus("expired (auction)", null, NOW)).toBe("expired");
    expect(normalizeDynadotStatus("transferaway", null, NOW)).toBe("transferring");
    expect(normalizeDynadotStatus("transferaway (listing)", null, NOW)).toBe("transferring");
    expect(normalizeDynadotStatus("deleted by registry", null, NOW)).toBe("unknown");
    expect(normalizeDynadotStatus("moved (sold)", null, NOW)).toBe("unknown");
    expect(normalizeDynadotStatus("something new", null, NOW)).toBe("unknown");
  });

  it("parses millisecond timestamps, second timestamps, ISO strings and invalid values", () => {
    expect(parseDynadotTimestamp(FUTURE_MS)).toEqual({
      iso: "2027-12-25T00:00:00.000Z",
      unit: "ms",
    });
    expect(parseDynadotTimestamp(Math.floor(FUTURE_MS / 1000))).toEqual({
      iso: "2027-12-25T00:00:00.000Z",
      unit: "s",
    });
    expect(parseDynadotTimestamp(String(FUTURE_MS))).toEqual({
      iso: "2027-12-25T00:00:00.000Z",
      unit: "ms",
    });
    expect(parseDynadotTimestamp("2027-12-25T00:00:00.000Z")).toEqual({
      iso: "2027-12-25T00:00:00.000Z",
      unit: "iso",
    });
    expect(parseDynadotTimestamp(null)).toEqual({ iso: null, unit: null });
    expect(parseDynadotTimestamp("not-a-date")).toEqual({ iso: null, unit: null });
    expect(parseDynadotTimestamp(0)).toEqual({ iso: null, unit: "s" });
  });

  it("parses privacy and auto-renew words from both write and display vocabularies", () => {
    expect(parseDynadotPrivacy("full")).toBe(true);
    expect(parseDynadotPrivacy("Full Privacy")).toBe(true);
    expect(parseDynadotPrivacy("partial")).toBe(true);
    expect(parseDynadotPrivacy("enabled")).toBe(true);
    expect(parseDynadotPrivacy("off")).toBe(false);
    expect(parseDynadotPrivacy("Privacy Off")).toBe(false);
    expect(parseDynadotPrivacy("none")).toBe(false);
    expect(parseDynadotPrivacy(undefined)).toBe(false);

    expect(parseDynadotAutoRenew("auto")).toEqual({ value: true, known: true });
    expect(parseDynadotAutoRenew("auto-renew")).toEqual({ value: true, known: true });
    expect(parseDynadotAutoRenew("donot")).toEqual({ value: false, known: true });
    expect(parseDynadotAutoRenew("do not renew")).toEqual({ value: false, known: true });
    expect(parseDynadotAutoRenew("reset")).toEqual({ value: false, known: true });
    expect(parseDynadotAutoRenew("manual renewal")).toEqual({ value: false, known: true });
    expect(parseDynadotAutoRenew(null)).toEqual({ value: false, known: false });
    expect(parseDynadotAutoRenew("something else")).toEqual({ value: false, known: false });
    expect(normalizeDynadotHost("  NS1.Example.COM. ")).toBe("ns1.example.com");
  });
});

describe("Dynadot domain mapping", () => {
  it("maps official snake_case fields and keeps sensitive fields out of raw/flags", () => {
    const mapped = mapDynadotDomain(record(), NOW);
    expect(mapped).not.toBeNull();
    if (!mapped) throw new Error("Expected mapped domain.");
    expect(mapped).toMatchObject({
      name: "example.com",
      tld: "com",
      statusRaw: "active",
      statusNorm: "active",
      lifecycle: "active",
      expiresAt: "2027-12-25T00:00:00.000Z",
      renewalAt: null,
      autoRenew: true,
      locked: true,
      privacy: true,
      nameservers: [
        { host: "ns1.example.net", provider: "dynadot" },
        { host: "ns2.example.net", provider: "dynadot" },
      ],
      detailSyncedAt: NOW.toISOString(),
      syncError: null,
    });
    expect(mapped.flags).toMatchObject({
      status: "active",
      registrationDate: "2026-12-25T00:00:00.000Z",
      expirationDateUnit: "ms",
      registrationDateUnit: "ms",
      autoRenewRaw: "auto",
      autoRenewKnown: true,
      lockedRaw: true,
      privacyRaw: "full",
      disabled: false,
      hold: false,
      glueType: "name_servers",
      nameserversKnown: true,
      detailMissing: false,
    });
    const serialized = JSON.stringify({ raw: mapped.raw, flags: mapped.flags });
    expect(serialized).not.toContain("private note");
    expect(serialized).not.toContain("secret folder");
    expect(serialized).not.toContain("98765");
    expect(serialized).not.toContain("123.45");
    expect(serialized).not.toContain("192.0.2.55");
    expect(mapped.raw).toMatchObject({
      domain_name: "example.com",
      status: "active",
      locked: true,
      privacy: "full",
      renew_option: "auto",
      glue_info: {
        glue_type: "name_servers",
        nameserver_list: [{ server_name: "ns1.example.net" }, { server_name: "ns2.example.net" }],
      },
    });
  });

  it("records unknown nameservers and auto-renew when fields are missing", () => {
    const mapped = mapDynadotDomain(
      record({
        glue_info: undefined,
        renew_option: undefined,
        privacy: "off",
        locked: "No",
        status: "disabled grace",
      }),
      NOW,
    );
    expect(mapped).not.toBeNull();
    if (!mapped) throw new Error("Expected mapped domain.");
    expect(mapped.nameservers).toEqual([]);
    expect(mapped.privacy).toBe(false);
    expect(mapped.locked).toBe(false);
    expect(mapped.autoRenew).toBe(false);
    expect(mapped.statusNorm).toBe("unknown");
    expect(mapped.flags).toMatchObject({
      nameserversKnown: false,
      autoRenewKnown: false,
      privacyRaw: "off",
    });
  });

  it("returns null for records without a usable domain name", () => {
    expect(mapDynadotDomain({ domain_name: "" }, NOW)).toBeNull();
    expect(mapDynadotDomain({}, NOW)).toBeNull();
  });

  it("maps only email and name for account profile refresh", () => {
    expect(
      mapDynadotProfile({
        username: "dynauser",
        email: "owner@example.com",
        name: "Domain Owner",
      }),
    ).toEqual({ email: "owner@example.com", name: "Domain Owner" });
    expect(mapDynadotProfile(null)).toEqual({ email: null, name: null });
  });
});
