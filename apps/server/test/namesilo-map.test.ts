import { describe, expect, it } from "vitest";
import type {
  NamesiloDomainInfoReply,
  NamesiloDomainListItem,
} from "../src/providers/namesilo/api.js";
import {
  mapNamesiloDomain,
  namesiloNameservers,
  normalizeNamesiloHost,
  normalizeNamesiloStatus,
} from "../src/providers/namesilo/map.js";

const now = new Date("2026-12-17T00:00:00.000Z");

function listItem(overrides: Partial<NamesiloDomainListItem> = {}): NamesiloDomainListItem {
  return {
    domain: "Example.COM",
    created: "2026-12-15",
    expires: "2027-12-16",
    ...overrides,
  };
}

function detail(overrides: Partial<NamesiloDomainInfoReply> = {}): NamesiloDomainInfoReply {
  return {
    code: 300,
    detail: "success",
    created: "2026-12-15",
    expires: "2027-12-16",
    status: "Active",
    locked: "Yes",
    private: "Yes",
    auto_renew: "No",
    traffic_type: "Parked",
    email_verification_required: "No",
    portfolio: "N/A",
    forward_url: "N/A",
    forward_type: "N/A",
    nameservers: { nameserver: ["NS1.DNSOWL.COM", "NS2.DNSOWL.COM"] },
    ...overrides,
  };
}

describe("NameSilo status mapping", () => {
  it("maps active domains by expiry date", () => {
    expect(normalizeNamesiloStatus("Active", "2027-12-16T00:00:00.000Z", now)).toBe("active");
    expect(normalizeNamesiloStatus("Active", "2026-12-30T00:00:00.000Z", now)).toBe("expiring");
    expect(normalizeNamesiloStatus("Active", "2026-12-01T00:00:00.000Z", now)).toBe("expired");
    expect(normalizeNamesiloStatus("Active", null, now)).toBe("unknown");
  });

  it("maps lifecycle and suspension statuses", () => {
    expect(normalizeNamesiloStatus("Expired (grace period)", null, now)).toBe("grace");
    expect(normalizeNamesiloStatus("Expired (restore period)", null, now)).toBe("redemption");
    expect(normalizeNamesiloStatus("Expired (pending delete)", null, now)).toBe("pending_delete");
    expect(normalizeNamesiloStatus("Pending Outbound Transfer", null, now)).toBe("transferring");
    expect(normalizeNamesiloStatus("Suspended (no email verification)", null, now)).toBe(
      "suspended",
    );
    expect(normalizeNamesiloStatus("Suspended (default contact values)", null, now)).toBe(
      "suspended",
    );
    expect(normalizeNamesiloStatus("Inactive", "2026-12-01T00:00:00.000Z", now)).toBe("expired");
    expect(normalizeNamesiloStatus("Inactive", "2027-12-16T00:00:00.000Z", now)).toBe("unknown");
    expect(normalizeNamesiloStatus("External Domain", null, now)).toBe("unknown");
    expect(normalizeNamesiloStatus("something new", null, now)).toBe("unknown");
  });
});

describe("NameSilo domain mapping", () => {
  it("maps detail fields and nameservers", () => {
    const mapped = mapNamesiloDomain(listItem(), detail(), null, now);
    expect(mapped.name).toBe("example.com");
    expect(mapped.tld).toBe("com");
    expect(mapped.statusRaw).toBe("Active");
    expect(mapped.statusNorm).toBe("active");
    expect(mapped.expiresAt).toBe("2027-12-16T00:00:00.000Z");
    expect(mapped.renewalAt).toBeNull();
    expect(mapped.autoRenew).toBe(false);
    expect(mapped.locked).toBe(true);
    expect(mapped.privacy).toBe(true);
    expect(mapped.nameservers).toEqual([
      { host: "ns1.dnsowl.com", provider: "namesilo" },
      { host: "ns2.dnsowl.com", provider: "namesilo" },
    ]);
    expect(mapped.flags.registrationDate).toBe("2026-12-15");
    expect(mapped.flags.autoRenewRaw).toBe("No");
    expect(mapped.flags.detailMissing).toBe(false);
    expect(mapped.detailSyncedAt).toBe(now.toISOString());
    expect(mapped.syncError).toBeNull();
  });

  it("accepts array and single-string nameserver shapes", () => {
    expect(
      namesiloNameservers(
        detail({ nameservers: ["NS1.Example.COM.", { nameserver: "NS2.Example.COM" }] }),
      ),
    ).toEqual([
      { host: "ns1.example.com", provider: "namesilo" },
      { host: "ns2.example.com", provider: "namesilo" },
    ]);
    expect(namesiloNameservers(detail({ nameservers: "NS1.Example.COM." }))).toEqual([
      { host: "ns1.example.com", provider: "namesilo" },
    ]);
    expect(normalizeNamesiloHost("  NS1.Example.COM.  ")).toBe("ns1.example.com");
  });

  it("falls back to list fields when detail is missing", () => {
    const mapped = mapNamesiloDomain(
      listItem({ expires: "2026-12-20" }),
      null,
      "Domain is not active",
      now,
    );
    expect(mapped.statusRaw).toBe("unknown");
    expect(mapped.statusNorm).toBe("expiring");
    expect(mapped.expiresAt).toBe("2026-12-20T00:00:00.000Z");
    expect(mapped.nameservers).toEqual([]);
    expect(mapped.flags.detailMissing).toBe(true);
    expect(mapped.flags.registrationDate).toBe("2026-12-15");
    expect(mapped.detailSyncedAt).toBeNull();
    expect(mapped.syncError).toBe("Domain is not active");
  });

  it("maps auto renew and privacy Yes values", () => {
    const mapped = mapNamesiloDomain(
      listItem(),
      detail({ auto_renew: "Yes", locked: "No", private: "No" }),
      null,
      now,
    );
    expect(mapped.autoRenew).toBe(true);
    expect(mapped.locked).toBe(false);
    expect(mapped.privacy).toBe(false);
  });
});
