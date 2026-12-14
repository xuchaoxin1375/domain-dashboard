import { describe, expect, it } from "vitest";
import type { SpaceshipDomainItem } from "../src/providers/spaceship/api.js";
import { mapSpaceshipDomain, normalizeSpaceshipStatus } from "../src/providers/spaceship/map.js";

const now = new Date("2026-12-14T00:00:00.000Z");

function item(overrides: Partial<SpaceshipDomainItem> = {}): SpaceshipDomainItem {
  return {
    name: "example.com",
    unicodeName: null,
    isPremium: false,
    autoRenew: true,
    registrationDate: "2020-01-01T00:00:00.000Z",
    expirationDate: "2027-12-14T00:00:00.000Z",
    lifecycleStatus: "registered",
    verificationStatus: "success",
    eppStatuses: [],
    suspensions: [],
    privacyProtection: { level: "high", contactForm: true },
    nameservers: { provider: "custom", hosts: ["NS1.Example.com", "ns2.example.com"] },
    ...overrides,
  };
}

describe("Spaceship status mapping", () => {
  it("maps registered domains by expiry window", () => {
    expect(normalizeSpaceshipStatus(item(), now)).toBe("active");
    expect(
      normalizeSpaceshipStatus(item({ expirationDate: "2026-12-30T00:00:00.000Z" }), now),
    ).toBe("expiring");
    expect(
      normalizeSpaceshipStatus(item({ expirationDate: "2026-12-01T00:00:00.000Z" }), now),
    ).toBe("expired");
  });

  it("prioritizes suspension, delete, transfer and grace states", () => {
    expect(
      normalizeSpaceshipStatus(item({ suspensions: [{ reasonCode: "raaVerification" }] }), now),
    ).toBe("suspended");
    expect(normalizeSpaceshipStatus(item({ eppStatuses: ["clientHold"] }), now)).toBe("suspended");
    expect(normalizeSpaceshipStatus(item({ eppStatuses: ["pendingDelete"] }), now)).toBe(
      "pending_delete",
    );
    expect(normalizeSpaceshipStatus(item({ eppStatuses: ["pendingTransfer"] }), now)).toBe(
      "transferring",
    );
    expect(normalizeSpaceshipStatus(item({ lifecycleStatus: "redemption" }), now)).toBe(
      "redemption",
    );
    expect(normalizeSpaceshipStatus(item({ lifecycleStatus: "grace1" }), now)).toBe("grace");
  });

  it("maps verification and unknown lifecycle", () => {
    expect(normalizeSpaceshipStatus(item({ verificationStatus: "failed" }), now)).toBe(
      "pending_verification",
    );
    expect(normalizeSpaceshipStatus(item({ lifecycleStatus: "creating" }), now)).toBe("unknown");
  });
});

describe("Spaceship domain mapping", () => {
  it("maps lists, locks, privacy and nameservers", () => {
    const mapped = mapSpaceshipDomain(
      item({
        name: "xn--spceship-9ya.com",
        unicodeName: "spaceship.com",
        eppStatuses: ["clientTransferProhibited"],
      }),
      now,
    );
    expect(mapped.name).toBe("xn--spceship-9ya.com");
    expect(mapped.unicodeName).toBe("spaceship.com");
    expect(mapped.tld).toBe("com");
    expect(mapped.locked).toBe(true);
    expect(mapped.privacy).toBe(true);
    expect(mapped.autoRenew).toBe(true);
    expect(mapped.nameservers[0]).toEqual({ host: "ns1.example.com", provider: "custom" });
    expect(mapped.statusNorm).toBe("active");
    expect(mapped.lastSyncedAt).toBe(now.toISOString());
  });
});
