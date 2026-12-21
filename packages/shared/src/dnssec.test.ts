import { describe, expect, it } from "vitest";
import {
  DNSSEC_RISK_CODES,
  isDnssecRiskCode,
  PROVIDER_DNSSEC_SUPPORTED,
  resolveDomainDnssecStatus,
} from "./dnssec.js";
import { PROVIDERS } from "./status.js";

describe("DNSSEC shared model", () => {
  it("only marks OpenProvider as supported", () => {
    for (const provider of PROVIDERS) {
      expect(PROVIDER_DNSSEC_SUPPORTED[provider]).toBe(provider === "openprovider");
    }
  });

  it("resolves OpenProvider flags conservatively", () => {
    expect(
      resolveDomainDnssecStatus("openprovider", {
        isDnssecEnabled: true,
        dnssec: "signedDelegation",
      }),
    ).toBe("enabled");
    expect(
      resolveDomainDnssecStatus("openprovider", {
        isDnssecEnabled: false,
        dnssec: "unsigned",
      }),
    ).toBe("disabled");
    expect(
      resolveDomainDnssecStatus("openprovider", {
        isDnssecEnabled: false,
        dnssec: null,
      }),
    ).toBe("disabled");
    expect(resolveDomainDnssecStatus("openprovider", { isDnssecEnabled: false })).toBe("disabled");
    expect(resolveDomainDnssecStatus("openprovider", { dnssec: "unsigned" })).toBe("disabled");
    expect(resolveDomainDnssecStatus("openprovider", {})).toBe("unknown");
    expect(resolveDomainDnssecStatus("openprovider", { isDnssecEnabled: null })).toBe("unknown");
    // Conflict: a positive signal wins to avoid missing a possible outage.
    expect(
      resolveDomainDnssecStatus("openprovider", {
        isDnssecEnabled: false,
        dnssec: "signedDelegation",
      }),
    ).toBe("enabled");
    expect(
      resolveDomainDnssecStatus("openprovider", {
        isDnssecEnabled: true,
        dnssec: "unsigned",
      }),
    ).toBe("enabled");
  });

  it("returns unknown for providers without DNSSEC support", () => {
    expect(
      resolveDomainDnssecStatus("spaceship", {
        isDnssecEnabled: false,
        dnssec: "unsigned",
      }),
    ).toBe("unknown");
    expect(
      resolveDomainDnssecStatus("spaceship", {
        isDnssecEnabled: true,
        dnssec: "signedDelegation",
      }),
    ).toBe("unknown");
  });

  it("recognizes only declared DNSSEC risk codes", () => {
    for (const code of DNSSEC_RISK_CODES) expect(isDnssecRiskCode(code)).toBe(true);
    expect(isDnssecRiskCode("DNSSEC_ENABLED")).toBe(true);
    expect(isDnssecRiskCode("READ_ONLY_ACCOUNT")).toBe(false);
    expect(isDnssecRiskCode("dnssec_enabled")).toBe(false);
  });
});
