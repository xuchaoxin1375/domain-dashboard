import type { DomainSummary } from "@domain-dashboard/shared";
import { describe, expect, it } from "vitest";
import type { DomainExportRecord } from "../src/domains/query.js";
import { DOMAIN_EXPORT_COLUMNS, renderDomainExportCsv } from "../src/export/domain-export.js";

const EXPORTED_AT = new Date("2026-12-25T06:00:00.000Z");

function summary(overrides: Partial<DomainSummary> = {}): DomainSummary {
  return {
    id: "d-dynadot",
    accountId: "a-dynadot",
    accountLabel: "Dynadot Demo",
    accountKind: "live",
    accountStatus: "connected",
    accountBlocked: false,
    stopped: false,
    provider: "dynadot",
    name: "example.com",
    unicodeName: null,
    tld: "com",
    statusRaw: "active",
    statusNorm: "active",
    lifecycle: "active",
    expiresAt: "2027-12-25T00:00:00.000Z",
    renewalAt: null,
    autoRenew: true,
    autoRenewKnown: true,
    locked: true,
    privacy: true,
    nameservers: [
      { host: "ns1.example.net", provider: "dynadot" },
      { host: "ns2.example.net", provider: "dynadot" },
    ],
    nameserversKnown: true,
    lastSyncedAt: "2026-12-25T05:00:00.000Z",
    detailSyncedAt: "2026-12-25T05:00:00.000Z",
    syncError: null,
    ...overrides,
  };
}

function record(overrides: Partial<DomainSummary> = {}, flags: Record<string, unknown> = {}) {
  return {
    domain: summary(overrides),
    accountProfile: { loginName: null, email: null, name: null, externalId: null },
    flags: {
      registrationDate: "2026-12-25T00:00:00.000Z",
      ...flags,
    },
    raw: { registration_date: Date.parse("2026-12-25T00:00:00.000Z") },
  } satisfies DomainExportRecord;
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

describe("Dynadot domain export", () => {
  it("exports locked, privacy, auto_renew, nameservers, registration_date and ns_provider", () => {
    const csv = renderDomainExportCsv([record()], { exportedAt: EXPORTED_AT });
    const lines = csv
      .replace(/^\uFEFF/, "")
      .trimEnd()
      .split("\n");
    const header = parseCsvLine(lines[0] ?? "");
    const row = parseCsvLine(lines[1] ?? "");
    expect(header).toEqual(DOMAIN_EXPORT_COLUMNS.map((column) => column.header));
    const value = (name: string) => row[header.indexOf(name)] ?? "";
    expect(value("provider")).toBe("dynadot");
    expect(value("status")).toBe("active");
    expect(value("status_raw")).toBe("active");
    expect(value("expires_at")).toBe("2027-12-25");
    expect(value("renewal_at")).toBe("");
    expect(value("auto_renew")).toBe("true");
    expect(value("locked")).toBe("true");
    expect(value("privacy")).toBe("true");
    expect(value("nameservers")).toBe("ns1.example.net; ns2.example.net");
    expect(value("ns_provider")).toBe("dynadot");
    expect(value("registration_date")).toBe("2026-12-25");
    expect(value("is_premium")).toBe("");
    expect(value("is_expired")).toBe("false");
    expect(value("days_until_expiry")).toBe("365");
  });

  it("exports false flags and blank nameservers when unknown", () => {
    const csv = renderDomainExportCsv(
      [
        record(
          {
            autoRenew: false,
            locked: false,
            privacy: false,
            nameservers: [],
            nameserversKnown: false,
          },
          {},
        ),
      ],
      { exportedAt: EXPORTED_AT },
    );
    const lines = csv
      .replace(/^\uFEFF/, "")
      .trimEnd()
      .split("\n");
    const header = parseCsvLine(lines[0] ?? "");
    const row = parseCsvLine(lines[1] ?? "");
    const value = (name: string) => row[header.indexOf(name)] ?? "";
    expect(value("auto_renew")).toBe("false");
    expect(value("locked")).toBe("false");
    expect(value("privacy")).toBe("false");
    expect(value("nameservers")).toBe("");
    expect(value("ns_provider")).toBe("");
  });
});
