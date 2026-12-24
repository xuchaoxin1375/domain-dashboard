import type { DomainSummary } from "@domain-dashboard/shared";
import { describe, expect, it } from "vitest";
import type { DomainExportRecord } from "../src/domains/query.js";
import { DOMAIN_EXPORT_COLUMNS, renderDomainExportCsv } from "../src/export/domain-export.js";

const EXPORTED_AT = new Date("2026-12-24T06:00:00.000Z");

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
    statusRaw: "ACTIVE",
    statusNorm: "active",
    lifecycle: null,
    expiresAt: "2027-12-17T09:19:16.000Z",
    renewalAt: null,
    autoRenew: true,
    autoRenewKnown: true,
    locked: false,
    privacy: false,
    nameservers: [],
    nameserversKnown: false,
    lastSyncedAt: "2026-12-24T05:00:00.000Z",
    detailSyncedAt: "2026-12-24T05:00:00.000Z",
    syncError: null,
    ...overrides,
  };
}

function record(overrides: Partial<DomainSummary> = {}): DomainExportRecord {
  const domain = summary(overrides);
  return {
    domain,
    accountProfile: { loginName: null, email: null, name: null, externalId: null },
    flags: {
      assetStatus: domain.statusRaw,
      autoRenewKnown: domain.autoRenewKnown,
    },
    raw: { domain: domain.name },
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

function rowValues(input: DomainExportRecord): (name: string) => string {
  const csv = renderDomainExportCsv([input], { exportedAt: EXPORTED_AT });
  const lines = csv
    .replace(/^\uFEFF/, "")
    .trimEnd()
    .split("\n");
  const header = parseCsvLine(lines[0] ?? "");
  const row = parseCsvLine(lines[1] ?? "");
  expect(header).toEqual(DOMAIN_EXPORT_COLUMNS.map((column) => column.header));
  return (name: string) => row[header.indexOf(name)] ?? "";
}

describe("Wix domain export", () => {
  it("exports known auto-renew and expiry while leaving registrar-only fields empty", () => {
    const value = rowValues(record());
    expect(value("provider")).toBe("wix");
    expect(value("status")).toBe("active");
    expect(value("status_raw")).toBe("ACTIVE");
    expect(value("expires_at")).toBe("2027-12-17");
    expect(value("renewal_at")).toBe("");
    expect(value("auto_renew")).toBe("true");
    expect(value("locked")).toBe("");
    expect(value("privacy")).toBe("false");
    expect(value("verification_status")).toBe("");
    expect(value("registration_date")).toBe("");
    expect(value("ns_provider")).toBe("");
    expect(value("nameservers")).toBe("");
  });

  it("leaves unknown auto-renew and expiry empty", () => {
    const value = rowValues(
      record({
        statusRaw: "NOT_ACTIVE",
        statusNorm: "unknown",
        expiresAt: null,
        autoRenew: false,
        autoRenewKnown: false,
      }),
    );
    expect(value("status")).toBe("unknown");
    expect(value("status_raw")).toBe("NOT_ACTIVE");
    expect(value("expires_at")).toBe("");
    expect(value("auto_renew")).toBe("");
    expect(value("locked")).toBe("");
  });
});
