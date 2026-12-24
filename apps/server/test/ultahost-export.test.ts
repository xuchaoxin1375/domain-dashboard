import type { DomainSummary } from "@domain-dashboard/shared";
import { describe, expect, it } from "vitest";
import type { DomainExportRecord } from "../src/domains/query.js";
import { DOMAIN_EXPORT_COLUMNS, renderDomainExportCsv } from "../src/export/domain-export.js";

const EXPORTED_AT = new Date("2026-12-18T06:00:00.000Z");

function summary(overrides: Partial<DomainSummary> = {}): DomainSummary {
  return {
    id: "d-ultahost",
    accountId: "a-ultahost",
    accountLabel: "Ultahost Demo",
    accountKind: "live",
    accountStatus: "connected",
    accountBlocked: false,
    stopped: false,
    provider: "ultahost",
    name: "example.com",
    unicodeName: null,
    tld: "com",
    statusRaw: "Active",
    statusNorm: "active",
    lifecycle: "Active",
    expiresAt: "2027-12-18T00:00:00.000Z",
    renewalAt: "2027-12-18T00:00:00.000Z",
    autoRenew: true,
    autoRenewKnown: true,
    locked: false,
    privacy: true,
    nameservers: [],
    nameserversKnown: false,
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
      registrationDate: "2026-12-18T00:00:00.000Z",
      isPremium: 1,
      nameserversKnown: false,
      lockKnown: false,
    },
    raw: { registrationdate: "2026-12-18" },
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

describe("Ultahost domain export", () => {
  it("maps known fields and leaves unknown locked/nameservers/ns_provider empty", () => {
    const csv = renderDomainExportCsv([record()], { exportedAt: EXPORTED_AT });
    const lines = csv
      .replace(/^\uFEFF/, "")
      .trimEnd()
      .split("\n");
    const header = parseCsvLine(lines[0] ?? "");
    const row = parseCsvLine(lines[1] ?? "");
    expect(header).toEqual(DOMAIN_EXPORT_COLUMNS.map((column) => column.header));
    const value = (name: string) => row[header.indexOf(name)] ?? "";
    expect(value("provider")).toBe("ultahost");
    expect(value("status")).toBe("active");
    expect(value("status_raw")).toBe("Active");
    expect(value("expires_at")).toBe("2027-12-18");
    expect(value("renewal_at")).toBe("2027-12-18");
    expect(value("auto_renew")).toBe("true");
    expect(value("locked")).toBe("");
    expect(value("privacy")).toBe("true");
    expect(value("registration_date")).toBe("2026-12-18");
    expect(value("is_premium")).toBe("true");
    expect(value("nameservers")).toBe("");
    expect(value("ns_provider")).toBe("");
    expect(value("is_expired")).toBe("false");
    expect(value("days_until_expiry")).toBe("365");
  });

  it("exports auto_renew false when donotrenew is set", () => {
    const rec = record();
    rec.domain.autoRenew = false;
    const csv = renderDomainExportCsv([rec], { exportedAt: EXPORTED_AT });
    const lines = csv
      .replace(/^\uFEFF/, "")
      .trimEnd()
      .split("\n");
    const header = parseCsvLine(lines[0] ?? "");
    const row = parseCsvLine(lines[1] ?? "");
    expect(row[header.indexOf("auto_renew")]).toBe("false");
  });
});
