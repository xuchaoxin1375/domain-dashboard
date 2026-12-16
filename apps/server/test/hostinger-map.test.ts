import { describe, expect, it } from "vitest";
import type {
  HostingerDomainDetail,
  HostingerDomainListItem,
} from "../src/providers/hostinger/api.js";
import { mapHostingerDomain, normalizeHostingerStatus } from "../src/providers/hostinger/map.js";

const now = new Date("2026-12-14T00:00:00.000Z");

function listItem(overrides: Partial<HostingerDomainListItem> = {}): HostingerDomainListItem {
  return {
    id: 1,
    domain: "example.com",
    type: "domain",
    status: "active",
    created_at: "2020-01-01T00:00:00Z",
    expires_at: "2027-12-14T00:00:00Z",
    verification: null,
    folders: [],
    ...overrides,
  };
}

function detail(overrides: Partial<HostingerDomainDetail> = {}): HostingerDomainDetail {
  return {
    domain: "example.com",
    status: "active",
    message: null,
    is_privacy_protection_allowed: true,
    is_privacy_protected: true,
    is_lockable: true,
    is_locked: true,
    name_servers: {
      ns1: "NS1.Example.com",
      ns2: "ns2.example.com",
      ns3: "ns3.example.com",
      ns4: "",
    },
    child_name_servers: null,
    domain_contacts: {},
    created_at: "2020-01-01T00:00:00Z",
    updated_at: "2026-12-14T00:00:00Z",
    expires_at: "2027-12-14T00:00:00Z",
    registered_at: "2020-01-01T00:00:00Z",
    contact_verification: null,
    "60_days_lock_expires_at": null,
    ...overrides,
  };
}

describe("Hostinger status mapping", () => {
  it("maps active domains by expiry", () => {
    expect(normalizeHostingerStatus("active", "2027-12-14T00:00:00Z", now)).toBe("active");
    expect(normalizeHostingerStatus("active", "2026-12-30T00:00:00Z", now)).toBe("expiring");
    expect(normalizeHostingerStatus("active", "2026-12-01T00:00:00Z", now)).toBe("expired");
    expect(normalizeHostingerStatus("active", null, now)).toBe("unknown");
  });

  it("maps pending, suspended, delete, restore and transfer states", () => {
    expect(normalizeHostingerStatus("pending_verification", null, now)).toBe(
      "pending_verification",
    );
    expect(normalizeHostingerStatus("pending_setup", null, now)).toBe("pending_verification");
    expect(normalizeHostingerStatus("suspended", null, now)).toBe("suspended");
    expect(normalizeHostingerStatus("pending_delete", null, now)).toBe("pending_delete");
    expect(normalizeHostingerStatus("restoring", null, now)).toBe("grace");
    expect(normalizeHostingerStatus("transferring", null, now)).toBe("transferring");
  });
});

describe("Hostinger domain mapping", () => {
  it("maps detail fields, lock, privacy and nameservers", () => {
    const mapped = mapHostingerDomain(listItem(), detail(), null, now);
    expect(mapped.name).toBe("example.com");
    expect(mapped.statusNorm).toBe("active");
    expect(mapped.locked).toBe(true);
    expect(mapped.privacy).toBe(true);
    expect(mapped.autoRenew).toBe(false);
    expect(mapped.nameservers).toEqual([
      { host: "ns1.example.com", provider: "hostinger" },
      { host: "ns2.example.com", provider: "hostinger" },
      { host: "ns3.example.com", provider: "hostinger" },
    ]);
    expect(mapped.flags.autoRenewKnown).toBe(false);
    expect(mapped.flags.registeredAt).toBe("2020-01-01T00:00:00Z");
    expect(mapped.flags.detailMissing).toBe(false);
    expect(mapped.detailSyncedAt).toBe(now.toISOString());
  });

  it("keeps list-only domains with a sync error", () => {
    const mapped = mapHostingerDomain(
      listItem({ status: "pending_verification", expires_at: null }),
      null,
      "detail unavailable",
      now,
    );
    expect(mapped.statusNorm).toBe("pending_verification");
    expect(mapped.nameservers).toEqual([]);
    expect(mapped.detailSyncedAt).toBeNull();
    expect(mapped.syncError).toBe("detail unavailable");
    expect(mapped.flags.registeredAt).toBeNull();
    expect(mapped.flags.detailMissing).toBe(true);
  });
});
