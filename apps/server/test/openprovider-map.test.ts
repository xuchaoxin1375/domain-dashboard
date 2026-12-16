import { describe, expect, it } from "vitest";
import type { OpenProviderDomainItem } from "../src/providers/openprovider/api.js";
import {
  mapOpenProviderDomain,
  normalizeOpenProviderStatus,
} from "../src/providers/openprovider/map.js";

const now = new Date("2026-12-14T00:00:00.000Z");

function item(overrides: Partial<OpenProviderDomainItem> = {}): OpenProviderDomainItem {
  return {
    id: 30789983,
    domain: { name: "example", extension: "com" },
    status: "ACT",
    type: "NEW",
    autorenew: "off",
    expiration_date: "2027-12-14 00:00:00",
    renewal_date: "2027-12-14 00:00:00",
    name_servers: [
      { seq_nr: 2, name: "NS2.Example.com" },
      { seq_nr: 1, name: "NS1.Example.com" },
    ],
    is_locked: true,
    is_private_whois_enabled: false,
    auth_code: "SECRET-AUTH-CODE",
    internal_auth_code: "SECRET-INTERNAL-CODE",
    ...overrides,
  };
}

describe("OpenProvider status mapping", () => {
  it("maps active domains by renewal date", () => {
    expect(normalizeOpenProviderStatus(item(), now)).toBe("active");
    expect(normalizeOpenProviderStatus(item({ renewal_date: "2026-12-30 00:00:00" }), now)).toBe(
      "expiring",
    );
    expect(normalizeOpenProviderStatus(item({ renewal_date: "2026-12-01 00:00:00" }), now)).toBe(
      "expired",
    );
    expect(
      normalizeOpenProviderStatus(item({ renewal_date: null, expiration_date: null }), now),
    ).toBe("unknown");
  });

  it("maps transfer, hold, quarantine and delete states", () => {
    expect(normalizeOpenProviderStatus(item({ status: "REQ", type: "TRANSFER" }), now)).toBe(
      "transferring",
    );
    expect(normalizeOpenProviderStatus(item({ status: "REQ", type: "NEW" }), now)).toBe(
      "pending_verification",
    );
    expect(normalizeOpenProviderStatus(item({ is_client_hold_enabled: true }), now)).toBe(
      "suspended",
    );
    expect(
      normalizeOpenProviderStatus(
        item({ soft_quarantine_expiry_date: "2027-01-01 00:00:00" }),
        now,
      ),
    ).toBe("grace");
    expect(
      normalizeOpenProviderStatus(
        item({ hard_quarantine_expiry_date: "2027-01-01 00:00:00" }),
        now,
      ),
    ).toBe("redemption");
    expect(
      normalizeOpenProviderStatus(item({ restorable_until: "2027-01-01 00:00:00" }), now),
    ).toBe("redemption");
    expect(normalizeOpenProviderStatus(item({ status: "DEL" }), now)).toBe("pending_delete");
    expect(normalizeOpenProviderStatus(item({ status: "SCH" }), now)).toBe("transferring");
    expect(normalizeOpenProviderStatus(item({ status: "PRE" }), now)).toBe("pending_verification");
    expect(normalizeOpenProviderStatus(item({ status: "FAI" }), now)).toBe("unknown");
  });
});

describe("OpenProvider domain mapping", () => {
  it("maps fields, nameserver order and renewal date", () => {
    const mapped = mapOpenProviderDomain(item(), now);
    expect(mapped.name).toBe("example.com");
    expect(mapped.tld).toBe("com");
    expect(mapped.statusRaw).toBe("ACT");
    expect(mapped.statusNorm).toBe("active");
    expect(mapped.expiresAt).toBe("2027-12-14T00:00:00.000Z");
    expect(mapped.renewalAt).toBe("2027-12-14T00:00:00.000Z");
    expect(mapped.autoRenew).toBe(false);
    expect(mapped.locked).toBe(true);
    expect(mapped.privacy).toBe(false);
    expect(mapped.nameservers).toEqual([{ host: "ns1.example.com" }, { host: "ns2.example.com" }]);
    expect(mapped.flags.autoRenewRaw).toBe("off");
    expect(mapped.flags.providerId).toBe(30789983);
    expect(mapped.flags.creationDate).toBeNull();
  });

  it("keeps creation date in flags for export", () => {
    const mapped = mapOpenProviderDomain(item({ creation_date: "2020-01-01 00:00:00" }), now);
    expect(mapped.flags.creationDate).toBe("2020-01-01 00:00:00");
  });

  it("maps autorenew on and default", () => {
    expect(mapOpenProviderDomain(item({ autorenew: "on" }), now).autoRenew).toBe(true);
    const fallback = mapOpenProviderDomain(item({ autorenew: "default" }), now);
    expect(fallback.autoRenew).toBe(false);
    expect(fallback.flags.autoRenewRaw).toBe("default");
  });

  it("removes auth codes from stored raw fields and flags", () => {
    const mapped = mapOpenProviderDomain(item(), now);
    expect(mapped.raw).not.toHaveProperty("auth_code");
    expect(mapped.raw).not.toHaveProperty("internal_auth_code");
    expect(JSON.stringify(mapped.raw)).not.toContain("SECRET-AUTH-CODE");
    expect(JSON.stringify(mapped.raw)).not.toContain("SECRET-INTERNAL-CODE");
    expect(JSON.stringify(mapped.flags)).not.toContain("SECRET");
  });

  it("keeps transfer requests as transferring", () => {
    const mapped = mapOpenProviderDomain(
      item({
        status: "REQ",
        type: "TRANSFER",
        autorenew: "off",
        is_locked: false,
      }),
      now,
    );
    expect(mapped.statusNorm).toBe("transferring");
    expect(mapped.flags.type).toBe("TRANSFER");
  });
});
