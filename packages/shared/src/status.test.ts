import { describe, expect, it } from "vitest";
import { daysUntil, deriveStatusNorm } from "./status.js";

const now = Date.parse("2026-12-13T00:00:00.000Z");
const iso = (offsetDays: number) => new Date(now + offsetDays * 86_400_000).toISOString();

describe("deriveStatusNorm", () => {
  it("keeps an ordinary active domain active", () => {
    expect(deriveStatusNorm({ expiresAt: iso(120) }, now)).toBe("active");
  });

  it("marks domains expiring within 30 days", () => {
    expect(deriveStatusNorm({ expiresAt: iso(21) }, now)).toBe("expiring");
  });

  it("prioritizes suspension over expiry", () => {
    expect(deriveStatusNorm({ suspensions: true, expiresAt: iso(21) }, now)).toBe("suspended");
  });

  it("recognizes grace and redemption lifecycle values", () => {
    expect(deriveStatusNorm({ lifecycleStatus: "grace1", expiresAt: iso(-3) }, now)).toBe("grace");
    expect(deriveStatusNorm({ lifecycleStatus: "redemption", expiresAt: iso(-45) }, now)).toBe(
      "redemption",
    );
  });

  it("recognizes pending deletion and transfer signals", () => {
    expect(deriveStatusNorm({ rawStatus: "pending_delete" }, now)).toBe("pending_delete");
    expect(deriveStatusNorm({ transferring: true }, now)).toBe("transferring");
    expect(deriveStatusNorm({ pendingVerification: true }, now)).toBe("pending_verification");
  });

  it("treats an expired domain as expired", () => {
    expect(deriveStatusNorm({ expiresAt: iso(-1) }, now)).toBe("expired");
  });
});

describe("daysUntil", () => {
  it("rounds partial days up", () => {
    expect(daysUntil(iso(1.2))).toBe(2);
    expect(daysUntil(null)).toBeNull();
  });
});
