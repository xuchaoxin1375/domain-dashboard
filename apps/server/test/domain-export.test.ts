import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { type DomainSummary, domainListQuerySchema } from "@domain-dashboard/shared";
import { describe, expect, it } from "vitest";
import { closeDatabase, openDatabase } from "../src/db/client.js";
import { runMigrations } from "../src/db/migrations.js";
import { domains, providerAccounts } from "../src/db/schema.js";
import {
  type DomainExportRecord,
  listAllDomainsForExport,
  listDomainsByIdsForExport,
} from "../src/domains/query.js";
import {
  DOMAIN_EXPORT_COLUMNS,
  renderDomainExportCsv,
  renderDomainExportXlsx,
} from "../src/export/domain-export.js";
import { readZipEntries } from "./helpers/zip.js";

const EXPORTED_AT = new Date("2026-12-16T06:00:00.000Z");

const EXPECTED_HEADER = [
  "name",
  "unicode_name",
  "provider",
  "account",
  "account_login",
  "account_email",
  "account_name",
  "account_external_id",
  "account_blocked",
  "stopped",
  "status",
  "status_raw",
  "expires_at",
  "renewal_at",
  "auto_renew",
  "locked",
  "privacy",
  "nameservers",
  "last_synced_at",
  "suspension_reasons",
  "epp_statuses",
  "verification_status",
  "registration_date",
  "is_premium",
  "privacy_level",
  "ns_provider",
  "is_expired",
  "days_until_expiry",
  "problems",
  "exported_at",
];

function summary(overrides: Partial<DomainSummary> = {}): DomainSummary {
  return {
    id: "d1",
    accountId: "a1",
    accountLabel: "Main",
    accountKind: "live",
    accountStatus: "connected",
    accountBlocked: false,
    stopped: false,
    provider: "spaceship",
    name: "example.com",
    unicodeName: null,
    tld: "com",
    statusRaw: "registered",
    statusNorm: "active",
    lifecycle: "registered",
    expiresAt: "2027-01-15T00:00:00.000Z",
    renewalAt: null,
    autoRenew: true,
    autoRenewKnown: true,
    locked: true,
    privacy: true,
    nameservers: [
      { host: "ns1.example.com", provider: "custom" },
      { host: "ns2.example.com", provider: "custom" },
    ],
    nameserversKnown: true,
    lastSyncedAt: "2026-12-16T05:00:00.000Z",
    detailSyncedAt: "2026-12-16T05:00:00.000Z",
    syncError: null,
    ...overrides,
  };
}

function record(
  domainOverrides: Partial<DomainSummary> = {},
  flags: Record<string, unknown> = {},
  raw: Record<string, unknown> = {},
): DomainExportRecord {
  return {
    domain: summary(domainOverrides),
    accountProfile: { loginName: null, email: null, name: null, externalId: null },
    flags,
    raw,
  };
}

function parseCsv(text: string): string[][] {
  const input = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];
    if (quoted) {
      if (char === '"') {
        if (input[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (char !== "\r") {
      cell += char;
    }
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function sheetXml(buffer: Buffer): string {
  return readZipEntries(buffer).get("xl/worksheets/sheet1.xml")?.toString("utf8") ?? "";
}

function columnIndex(header: string): number {
  return EXPECTED_HEADER.indexOf(header);
}

function cell(rows: string[][], rowIndex: number, header: string): string {
  return rows[rowIndex]?.[columnIndex(header)] ?? "";
}

describe("domain export mapping", () => {
  it("exports the 30-column contract with Spaceship detail fields", () => {
    const rows = parseCsv(
      renderDomainExportCsv(
        [
          record(
            {
              name: "suspended.example",
              statusNorm: "suspended",
              stopped: true,
            },
            {
              suspensions: [
                { reasonCode: "abuse" },
                { reasonCode: "raaVerification" },
                { reasonCode: "abuse" },
                { reason: "manualReview" },
              ],
              eppStatuses: ["clientHold", "clientHold", "clientTransferProhibited"],
              verificationStatus: "failed",
              registrationDate: "2020-01-01T00:00:00.000Z",
              isPremium: true,
              privacyProtection: { level: "high", contactForm: true },
            },
          ),
        ],
        { exportedAt: EXPORTED_AT },
      ),
    );

    expect(DOMAIN_EXPORT_COLUMNS.map((column) => column.header)).toEqual(EXPECTED_HEADER);
    expect(rows[0]).toEqual(EXPECTED_HEADER);
    expect(rows[1]).toHaveLength(EXPECTED_HEADER.length);
    expect(cell(rows, 1, "status")).toBe("suspended");
    expect(cell(rows, 1, "stopped")).toBe("true");
    expect(cell(rows, 1, "suspension_reasons")).toBe("abuse;raaVerification;manualReview");
    expect(cell(rows, 1, "epp_statuses")).toBe("clientHold;clientTransferProhibited");
    expect(cell(rows, 1, "verification_status")).toBe("failed");
    expect(cell(rows, 1, "registration_date")).toBe("2020-01-01");
    expect(cell(rows, 1, "is_premium")).toBe("true");
    expect(cell(rows, 1, "privacy_level")).toBe("high");
    expect(cell(rows, 1, "ns_provider")).toBe("custom");
    expect(cell(rows, 1, "is_expired")).toBe("false");
    expect(cell(rows, 1, "days_until_expiry")).toBe("30");
    expect(cell(rows, 1, "problems")).toBe("suspended");
    expect(cell(rows, 1, "exported_at")).toBe(EXPORTED_AT.toISOString());
  });

  it("exports account profile columns and writes empty fields when missing", () => {
    const profiled: DomainExportRecord = {
      ...record({ name: "profiled.example" }),
      accountProfile: {
        loginName: "dezhe",
        email: "owner@example.com",
        name: "Example Studio",
        externalId: "reseller-42",
      },
    };
    const blank: DomainExportRecord = {
      ...record({ name: "blank.example" }),
      accountProfile: { loginName: null, email: null, name: null, externalId: null },
    };
    const rows = parseCsv(renderDomainExportCsv([profiled, blank], { exportedAt: EXPORTED_AT }));
    expect(rows[0]?.slice(4, 8)).toEqual([
      "account_login",
      "account_email",
      "account_name",
      "account_external_id",
    ]);
    expect(cell(rows, 1, "account_login")).toBe("dezhe");
    expect(cell(rows, 1, "account_email")).toBe("owner@example.com");
    expect(cell(rows, 1, "account_name")).toBe("Example Studio");
    expect(cell(rows, 1, "account_external_id")).toBe("reseller-42");
    expect(cell(rows, 2, "account_login")).toBe("");
    expect(cell(rows, 2, "account_email")).toBe("");
    expect(cell(rows, 2, "account_name")).toBe("");
    expect(cell(rows, 2, "account_external_id")).toBe("");
    expect(rows[2]).toHaveLength(30);

    const sheet = sheetXml(renderDomainExportXlsx([profiled, blank], { exportedAt: EXPORTED_AT }));
    expect(sheet).toContain(
      '<c r="E2" t="inlineStr"><is><t xml:space="preserve">dezhe</t></is></c>',
    );
    expect(sheet).toContain(
      '<c r="F2" t="inlineStr"><is><t xml:space="preserve">owner@example.com</t></is></c>',
    );
    expect(sheet).toContain(
      '<c r="G2" t="inlineStr"><is><t xml:space="preserve">Example Studio</t></is></c>',
    );
    expect(sheet).toContain(
      '<c r="H2" t="inlineStr"><is><t xml:space="preserve">reseller-42</t></is></c>',
    );
    expect(sheet).not.toContain('r="E3"');
    expect(sheet).not.toContain('r="H3"');
  });

  it("computes shared-snapshot expiry and problem fields at boundaries", () => {
    const rows = parseCsv(
      renderDomainExportCsv(
        [
          record({
            name: "exact.example",
            expiresAt: EXPORTED_AT.toISOString(),
          }),
          record({
            name: "future.example",
            expiresAt: "2026-12-16T18:00:00.000Z",
          }),
          record({
            name: "past.example",
            expiresAt: "2026-12-15T18:00:00.000Z",
          }),
          record({
            name: "status-expired.example",
            statusNorm: "expired",
            expiresAt: null,
          }),
          record({
            name: "both.example",
            statusNorm: "suspended",
            stopped: true,
            expiresAt: "2026-12-14T06:00:00.000Z",
          }),
        ],
        { exportedAt: EXPORTED_AT },
      ),
    );

    expect(cell(rows, 1, "is_expired")).toBe("true");
    expect(cell(rows, 1, "days_until_expiry")).toBe("0");
    expect(cell(rows, 1, "problems")).toBe("expired");

    expect(cell(rows, 2, "is_expired")).toBe("false");
    expect(cell(rows, 2, "days_until_expiry")).toBe("1");
    expect(cell(rows, 2, "problems")).toBe("");

    expect(cell(rows, 3, "is_expired")).toBe("true");
    expect(cell(rows, 3, "days_until_expiry")).toBe("-1");
    expect(cell(rows, 3, "problems")).toBe("expired");

    expect(cell(rows, 4, "is_expired")).toBe("true");
    expect(cell(rows, 4, "days_until_expiry")).toBe("");
    expect(cell(rows, 4, "problems")).toBe("expired");

    expect(cell(rows, 5, "is_expired")).toBe("true");
    expect(cell(rows, 5, "days_until_expiry")).toBe("-2");
    expect(cell(rows, 5, "problems")).toBe("suspended;expired");

    for (let index = 1; index < rows.length; index += 1) {
      expect(cell(rows, index, "exported_at")).toBe(EXPORTED_AT.toISOString());
    }
  });

  it("leaves unsupported provider fields blank while keeping derived fields", () => {
    const rows = parseCsv(
      renderDomainExportCsv(
        [
          record(
            {
              name: "hostinger.example",
              provider: "hostinger",
              statusRaw: "active",
              locked: false,
              privacy: true,
              autoRenew: false,
              nameservers: [
                { host: "ns1.example.com", provider: "hostinger" },
                { host: "ns2.example.com", provider: "hostinger" },
              ],
            },
            {},
            {},
          ),
        ],
        { exportedAt: EXPORTED_AT },
      ),
    );

    expect(cell(rows, 1, "suspension_reasons")).toBe("");
    expect(cell(rows, 1, "epp_statuses")).toBe("");
    expect(cell(rows, 1, "verification_status")).toBe("");
    expect(cell(rows, 1, "registration_date")).toBe("");
    expect(cell(rows, 1, "is_premium")).toBe("");
    expect(cell(rows, 1, "privacy_level")).toBe("");
    expect(cell(rows, 1, "ns_provider")).toBe("hostinger");
    expect(cell(rows, 1, "is_expired")).toBe("false");
    expect(cell(rows, 1, "days_until_expiry")).toBe("30");
    expect(cell(rows, 1, "problems")).toBe("");
    expect(cell(rows, 1, "exported_at")).toBe(EXPORTED_AT.toISOString());

    const sheet = sheetXml(
      renderDomainExportXlsx(
        [
          record(
            {
              name: "hostinger.example",
              provider: "hostinger",
              nameservers: [{ host: "ns1.example.com", provider: "hostinger" }],
            },
            {},
            {},
          ),
        ],
        { exportedAt: EXPORTED_AT },
      ),
    );
    for (const ref of ['r="T2"', 'r="U2"', 'r="V2"', 'r="W2"', 'r="X2"', 'r="Y2"', 'r="AC2"']) {
      expect(sheet).not.toContain(ref);
    }
    expect(sheet).toContain("ns_provider");
    expect(sheet).toContain('<c r="AA2" t="b"><v>0</v></c>');
    expect(sheet).toContain('<c r="AB2"><v>30</v></c>');
  });

  it("uses provider registration-date flags and falls back to whitelisted raw fields", () => {
    const rows = parseCsv(
      renderDomainExportCsv(
        [
          record(
            { name: "hostinger-flag.example", provider: "hostinger" },
            { registeredAt: "2021-05-06T12:00:00.000Z" },
            { detail: { registered_at: "1999-01-01T00:00:00.000Z" } },
          ),
          record(
            { name: "hostinger-raw.example", provider: "hostinger" },
            {},
            { detail: { registered_at: "2019-03-04T00:00:00.000Z" } },
          ),
          record(
            { name: "openprovider-flag.example", provider: "openprovider" },
            {
              creationDate: "2018-07-08 00:00:00",
              verificationEmailStatus: "pending",
              isPremium: false,
            },
            { creation_date: "1998-02-03 00:00:00" },
          ),
          record(
            { name: "openprovider-raw.example", provider: "openprovider" },
            {},
            { creation_date: "2017-02-03 00:00:00" },
          ),
          record(
            { name: "namesilo-flag.example", provider: "namesilo" },
            { registrationDate: "2022-03-04" },
            {},
          ),
          record(
            {
              name: "namesilo-raw.example",
              provider: "namesilo",
              autoRenew: false,
              nameservers: [
                { host: "ns1.dnsowl.com", provider: "namesilo" },
                { host: "ns2.dnsowl.com", provider: "namesilo" },
              ],
            },
            {},
            { list: { created: "2020-05-06" }, detail: { created: "2020-05-06" } },
          ),
        ],
        { exportedAt: EXPORTED_AT },
      ),
    );

    const byName = new Map<string, string[]>();
    for (let index = 1; index < rows.length; index += 1) {
      byName.set(cell(rows, index, "name"), rows[index] ?? []);
    }

    expect(byName.get("hostinger-flag.example")?.[columnIndex("registration_date")]).toBe(
      "2021-05-06",
    );
    expect(byName.get("hostinger-raw.example")?.[columnIndex("registration_date")]).toBe(
      "2019-03-04",
    );
    const openProviderFlag = byName.get("openprovider-flag.example");
    expect(openProviderFlag?.[columnIndex("registration_date")]).toBe("2018-07-08");
    expect(openProviderFlag?.[columnIndex("verification_status")]).toBe("pending");
    expect(openProviderFlag?.[columnIndex("is_premium")]).toBe("false");
    expect(byName.get("openprovider-raw.example")?.[columnIndex("registration_date")]).toBe(
      "2017-02-03",
    );
    expect(byName.get("namesilo-flag.example")?.[columnIndex("registration_date")]).toBe(
      "2022-03-04",
    );
    const namesiloRaw = byName.get("namesilo-raw.example");
    expect(namesiloRaw?.[columnIndex("registration_date")]).toBe("2020-05-06");
    expect(namesiloRaw?.[columnIndex("auto_renew")]).toBe("false");
    expect(namesiloRaw?.[columnIndex("ns_provider")]).toBe("namesilo");
  });

  it("does not leak contacts, handles, auth codes or unknown raw fields", () => {
    const sensitive = record(
      { name: "safe.example" },
      {
        eppStatuses: ["clientTransferProhibited"],
        registrationDate: "2020-01-01T00:00:00.000Z",
        secretExtra: "FLAG-SECRET",
      },
      {
        contacts: { registrant: "CONTACT-ID-SECRET" },
        owner: { email: "owner@example.com" },
        owner_handle: "OWNER-HANDLE-SECRET",
        auth_code: "AUTH-CODE-SECRET",
        reseller_handle: "RESELLER-HANDLE-SECRET",
      },
    );
    const csv = renderDomainExportCsv([sensitive], { exportedAt: EXPORTED_AT });
    const sheet = sheetXml(renderDomainExportXlsx([sensitive], { exportedAt: EXPORTED_AT }));
    for (const secret of [
      "CONTACT-ID-SECRET",
      "owner@example.com",
      "OWNER-HANDLE-SECRET",
      "AUTH-CODE-SECRET",
      "RESELLER-HANDLE-SECRET",
      "FLAG-SECRET",
    ]) {
      expect(csv).not.toContain(secret);
      expect(sheet).not.toContain(secret);
    }
  });

  it("writes typed XLSX cells, full autoFilter range and a header-only empty workbook", () => {
    const buffer = renderDomainExportXlsx(
      [
        record(
          {
            statusNorm: "suspended",
            stopped: true,
          },
          {
            eppStatuses: ["clientHold"],
            verificationStatus: "failed",
            registrationDate: "2020-01-01T00:00:00.000Z",
            isPremium: true,
            privacyProtection: { level: "high" },
          },
        ),
      ],
      { exportedAt: EXPORTED_AT },
    );
    const sheet = sheetXml(buffer);
    const registrationSerial = Math.round(
      (Date.UTC(2020, 0, 1) - Date.UTC(1899, 11, 30)) / 86_400_000,
    );

    expect(sheet).toContain('<autoFilter ref="A1:AD2"/>');
    expect(sheet).toContain(`<c r="W2" s="2"><v>${registrationSerial}</v></c>`);
    expect(sheet).toContain('<c r="X2" t="b"><v>1</v></c>');
    expect(sheet).toContain('<c r="AA2" t="b"><v>0</v></c>');
    expect(sheet).toContain('<c r="AB2"><v>30</v></c>');
    expect(sheet).toContain(
      `<c r="AD2" t="inlineStr"><is><t xml:space="preserve">${EXPORTED_AT.toISOString()}</t></is></c>`,
    );
    expect(sheet).not.toContain("<f>");

    const emptySheet = sheetXml(renderDomainExportXlsx([], { exportedAt: EXPORTED_AT }));
    expect(emptySheet).toContain('<dimension ref="A1:AD1"/>');
    expect(emptySheet).toContain('<autoFilter ref="A1:AD1"/>');
    expect(emptySheet.match(/<row r="/g) ?? []).toHaveLength(1);
  });
});

describe("domain export query", () => {
  it("attaches flags and raw fields for legacy registration-date fallback", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "domain-dashboard-export-"));
    const database = openDatabase(path.join(dir, "export.sqlite"));
    try {
      runMigrations(database);
      const now = new Date("2026-12-16T05:00:00.000Z");
      database.db
        .insert(providerAccounts)
        .values({
          id: "a-hostinger",
          providerId: "hostinger",
          kind: "live",
          label: "Hostinger Main",
          mode: "read_write",
          credentialsCiphertext: "test",
          status: "connected",
          createdAt: now,
          updatedAt: now,
        })
        .run();
      database.db
        .insert(domains)
        .values({
          id: "d-legacy",
          accountId: "a-hostinger",
          providerId: "hostinger",
          name: "legacy-hostinger.com",
          tld: "com",
          statusRaw: "active",
          statusNorm: "active",
          expiresAt: new Date("2027-01-15T00:00:00.000Z"),
          nameserversJson: JSON.stringify([{ host: "ns1.example.com", provider: "hostinger" }]),
          flagsJson: "{}",
          rawJson: JSON.stringify({ detail: { registered_at: "2019-03-04T00:00:00.000Z" } }),
          lastSyncedAt: now,
        })
        .run();

      const filtered = listAllDomainsForExport(
        database,
        domainListQuerySchema.parse({ bucket: "all" }),
      );
      expect(filtered).toHaveLength(1);
      expect(filtered[0]?.flags).toEqual({});
      expect(filtered[0]?.raw).toEqual({
        detail: { registered_at: "2019-03-04T00:00:00.000Z" },
      });

      const selected = listDomainsByIdsForExport(database, ["d-legacy"]);
      expect(selected).toHaveLength(1);
      const rows = parseCsv(renderDomainExportCsv(selected, { exportedAt: EXPORTED_AT }));
      expect(cell(rows, 1, "registration_date")).toBe("2019-03-04");
      expect(cell(rows, 1, "ns_provider")).toBe("hostinger");
    } finally {
      closeDatabase(database);
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
