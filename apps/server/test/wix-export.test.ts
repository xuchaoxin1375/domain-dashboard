import type { DomainSummary } from "@domain-dashboard/shared";
import { describe, expect, it } from "vitest";
import type { DomainExportRecord } from "../src/domains/query.js";
import { DOMAIN_EXPORT_COLUMNS, renderDomainExportCsv } from "../src/export/domain-export.js";

const EXPORTED_AT = new Date("2026-12-18T06:00:00.000Z");

function summary(overrides: Partial<DomainSummary> = {}): DomainSummary {
  return {
    id: "d-wix",
    accountId: "a-wix",
    accountLabel: "Wix Demo",
    accountKind: "live",
    accountStatus: "connected",
    accountBlocked: false,
    stopped: false,
    provider: "wix",
    name: "example.com",
    unicodeName: null,
    tld: "com",
    statusRaw: "VERIFIED",
    statusNorm: "unknown",
    lifecycle: null,
    expiresAt: null,
    renewalAt: null,
    autoRenew: false,
    locked: false,
    privacy: true,
    nameservers: [
      { host: "ns1.wixdns.net", provider: "wix" },
      { host: "ns2.wixdns.net", provider: "wix" },
    ],
    lastSyncedAt: "2026-12-18T05:00:00.000Z",
    detailSyncedAt: "2026-12-18T05:00:00.000Z",
    syncError: null,
    ...overrides,
  };
}

function record(): DomainExportRecord {
  return {
    domain: summary(),
    accountProfile: { loginName: null, email: null, name: null, externalId: null },
    flags: {
      icannVerificationStatus: "VERIFIED",
      registrationDate: "2026-12-15T10:20:30.000Z",
    },
    raw: { createdDate: "2026-12-15T10:20:30.000Z" },
  };
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (quoted) {
      if (char === '"' && line[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"') quoted = true;
    else if (char === ",") {
      cells.push(cell);
      cell = "";
    } else {
      cell += char;
    }
  }
  cells.push(cell);
  return cells;
}

describe("Wix domain export", () => {
  it("leaves unknown auto_renew/locked empty and maps registration date and verification", () => {
    const csv = renderDomainExportCsv([record()], { exportedAt: EXPORTED_AT });
    const lines = csv
      .replace(/^\uFEFF/, "")
      .trimEnd()
      .split("\n");
    const header = parseCsvLine(lines[0] ?? "");
    const row = parseCsvLine(lines[1] ?? "");
    expect(header).toEqual(DOMAIN_EXPORT_COLUMNS.map((column) => column.header));
    const value = (name: string) => row[header.indexOf(name)] ?? "";
    expect(value("provider")).toBe("wix");
    expect(value("status")).toBe("unknown");
    expect(value("status_raw")).toBe("VERIFIED");
    expect(value("expires_at")).toBe("");
    expect(value("renewal_at")).toBe("");
    expect(value("auto_renew")).toBe("");
    expect(value("locked")).toBe("");
    expect(value("privacy")).toBe("true");
    expect(value("verification_status")).toBe("VERIFIED");
    expect(value("registration_date")).toBe("2026-12-15");
    expect(value("ns_provider")).toBe("wix");
    expect(value("is_expired")).toBe("false");
    expect(value("days_until_expiry")).toBe("");
  });
});
