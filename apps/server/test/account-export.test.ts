import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { accountSummarySchema } from "@domain-dashboard/shared";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import type { AppConfig } from "../src/config.js";
import { type AppDatabase, closeDatabase, openDatabase } from "../src/db/client.js";
import { domains, providerAccounts } from "../src/db/schema.js";
import { setSetting } from "../src/db/settings.js";
import {
  ACCOUNT_EXPORT_COLUMNS,
  renderAccountExportCsv,
  renderAccountExportXlsx,
} from "../src/export/account-export.js";
import { readZipEntries } from "./helpers/zip.js";

const EXPECTED_HEADER = [
  "id",
  "account",
  "login_name",
  "email",
  "name",
  "external_id",
  "provider",
  "kind",
  "status",
  "account_blocked",
  "sync_paused",
  "domain_count",
  "last_checked_at",
  "last_list_sync_at",
  "last_error_code",
  "exported_at",
];

const dir = mkdtempSync(path.join(tmpdir(), "domain-dashboard-account-export-"));
const config: AppConfig = {
  host: "127.0.0.1",
  port: 0,
  portAuto: true,
  dataDir: dir,
  dbPath: path.join(dir, "test.sqlite"),
  sessionSecret: "test-session-secret-test-session-secret",
  masterKey: Buffer.alloc(32, 19),
  staticRoot: "",
  logger: false,
  authMode: "off",
  lanAccess: false,
  appShell: "browser",
  lifecycleControl: "off",
  mockEnabled: false,
  accountsDirectory: path.join(dir, "accounts"),
};

let app: FastifyInstance;
let database: AppDatabase;
let headers: Record<string, string> = {};
const now = new Date();
const recentSync = new Date(now.getTime() - 10 * 60_000);
const oldSync = new Date(now.getTime() - 120 * 60_000);
const checkedAt = new Date("2026-12-20T01:02:03.000Z");
const errorAt = new Date("2026-12-20T02:03:04.000Z");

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
    if (char === '"') quoted = true;
    else if (char === ",") {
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

beforeAll(async () => {
  database = openDatabase(config.dbPath);
  app = await buildApp({ config, seed: false, staticRoot: null, database });
  const status = await app.inject({ method: "GET", url: "/api/v1/auth/status" });
  expect(status.statusCode).toBe(200);
  headers = {
    cookie: `dd_session=${status.cookies.find((item) => item.name === "dd_session")?.value ?? ""}`,
    "x-csrf-token": status.json().csrfToken as string,
  };

  setSetting(database, "sync.skipFreshMinutes", "60");
  database.db
    .insert(providerAccounts)
    .values([
      {
        id: "acct-op",
        providerId: "openprovider",
        kind: "live",
        origin: "config",
        label: "Alpha OP",
        loginName: "login-op",
        profileEmail: "op@example.com",
        profileName: "OP Studio",
        externalId: "7001",
        mode: "read_write",
        credentialsCiphertext: "CIPHERTEXT-SECRET-1",
        capabilitiesJson: "{}",
        domainInventoryJson: '["inventory-secret.example"]',
        status: "connected",
        syncPaused: false,
        lastCheckedAt: checkedAt,
        lastListSyncAt: recentSync,
        createdAt: checkedAt,
        updatedAt: checkedAt,
      },
      {
        id: "acct-space",
        providerId: "spaceship",
        kind: "live",
        origin: "config",
        label: "Beta Space",
        loginName: "login-space",
        profileEmail: null,
        profileName: null,
        externalId: null,
        mode: "read_write",
        credentialsCiphertext: "CIPHERTEXT-SECRET-2",
        capabilitiesJson: "{}",
        domainInventoryJson: "[]",
        status: "error",
        syncPaused: false,
        lastErrorCode: "PROVIDER_AUTH",
        lastErrorMessage: "last-error-secret-message",
        lastErrorAt: errorAt,
        lastCheckedAt: checkedAt,
        lastListSyncAt: oldSync,
        createdAt: checkedAt,
        updatedAt: checkedAt,
      },
      {
        id: "acct-mock",
        providerId: "namesilo",
        kind: "mock",
        origin: "manual",
        label: "Gamma Mock",
        loginName: null,
        profileEmail: null,
        profileName: null,
        externalId: null,
        mode: "read_write",
        credentialsCiphertext: "CIPHERTEXT-SECRET-3",
        capabilitiesJson: "{}",
        domainInventoryJson: "[]",
        status: "connected",
        syncPaused: true,
        lastCheckedAt: null,
        lastListSyncAt: null,
        createdAt: checkedAt,
        updatedAt: checkedAt,
      },
    ])
    .run();
  database.db
    .insert(domains)
    .values(
      ["one.example", "two.example"].map((name, index) => ({
        id: `domain-${index + 1}`,
        accountId: "acct-op",
        providerId: "openprovider",
        name,
        tld: "example",
        statusRaw: "ACT",
        statusNorm: "active",
        nameserversJson: "[]",
        flagsJson: "{}",
        rawJson: "{}",
        lastSyncedAt: recentSync,
      })),
    )
    .run();
});

afterAll(async () => {
  await app.close();
  closeDatabase(database);
  rmSync(dir, { recursive: true, force: true });
});

describe("account export renderer", () => {
  it("defines the 16-column contract and escapes CSV values", () => {
    expect(ACCOUNT_EXPORT_COLUMNS.map((column) => column.header)).toEqual(EXPECTED_HEADER);
    const summary = accountSummarySchema.parse({
      id: "acct-escape",
      provider: "spaceship",
      kind: "live",
      label: 'Alpha, "OP"',
      profile: {
        loginName: "login,user",
        email: "owner@example.com",
        name: 'Studio "One"',
        externalId: null,
      },
      profileSources: { loginName: "config", email: "api", name: "config", externalId: null },
      status: "connected",
      capabilities: {
        listDomains: true,
        getDomain: true,
        readNameservers: true,
        updateNameservers: true,
        dnsRecords: false,
        renew: false,
      },
      domainCount: 1,
      domainInventory: [],
      syncPaused: false,
      lastErrorCode: null,
      lastErrorMessage: null,
      lastErrorAt: null,
      lastCheckedAt: "2026-12-20T01:02:03.000Z",
      lastListSyncAt: null,
      createdAt: "2026-12-20T01:02:03.000Z",
      updatedAt: "2026-12-20T01:02:03.000Z",
    });
    const exportedAt = new Date("2026-12-21T03:04:05.000Z");
    const csv = renderAccountExportCsv([summary], { exportedAt });
    expect(csv.startsWith("\uFEFFid,account,login_name,")).toBe(true);
    const rows = parseCsv(csv);
    expect(rows[0]).toEqual(EXPECTED_HEADER);
    expect(rows[1]).toEqual([
      "acct-escape",
      'Alpha, "OP"',
      "login,user",
      "owner@example.com",
      'Studio "One"',
      "",
      "spaceship",
      "live",
      "connected",
      "false",
      "false",
      "1",
      "2026-12-20T01:02:03.000Z",
      "",
      "",
      "2026-12-21T03:04:05.000Z",
    ]);
    expect(csv).not.toContain("—");
    expect(csv).not.toContain("null");

    const sheet = sheetXml(renderAccountExportXlsx([summary], { exportedAt }));
    expect(sheet).toContain('<dimension ref="A1:P2"/>');
    expect(sheet).toContain('<autoFilter ref="A1:P2"/>');
    expect(sheet).toContain('<c r="J2" t="b"><v>0</v></c>');
    expect(sheet).toContain('<c r="K2" t="b"><v>0</v></c>');
    expect(sheet).toContain('<c r="L2"><v>1</v></c>');
    expect(sheet).toContain(
      '<c r="P2" t="inlineStr"><is><t xml:space="preserve">2026-12-21T03:04:05.000Z</t></is></c>',
    );
    expect(sheet).not.toContain("<f>");
  });
});

describe("account export routes", () => {
  it("exports all filtered accounts in CSV with headers and safe values", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/export/accounts.csv",
      headers,
    });
    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toContain("text/csv");
    expect(response.headers["content-type"]).toContain("charset=utf-8");
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.headers["content-disposition"]).toMatch(
      /attachment; filename="domain-dashboard_accounts_\d{4}-\d{2}-\d{2}_\d{4}\.csv"/,
    );
    expect(response.body.startsWith("\uFEFF")).toBe(true);
    const rows = parseCsv(response.body);
    expect(rows[0]).toEqual(EXPECTED_HEADER);
    expect(rows).toHaveLength(4);
    expect(rows.slice(1).map((row) => row[0])).toEqual(["acct-mock", "acct-op", "acct-space"]);
    const exportedAt = rows[1]?.[15];
    expect(Number.isNaN(Date.parse(exportedAt ?? ""))).toBe(false);
    expect(rows.every((row, index) => index === 0 || row[15] === exportedAt)).toBe(true);
    const op = rows.find((row) => row[0] === "acct-op");
    expect(op?.slice(1, 15)).toEqual([
      "Alpha OP",
      "login-op",
      "op@example.com",
      "OP Studio",
      "7001",
      "openprovider",
      "live",
      "connected",
      "false",
      "false",
      "2",
      checkedAt.toISOString(),
      recentSync.toISOString(),
      "",
    ]);
    const space = rows.find((row) => row[0] === "acct-space");
    expect(space?.slice(0, 15)).toEqual([
      "acct-space",
      "Beta Space",
      "login-space",
      "",
      "",
      "",
      "spaceship",
      "live",
      "error",
      "true",
      "false",
      "0",
      checkedAt.toISOString(),
      oldSync.toISOString(),
      "PROVIDER_AUTH",
    ]);
    const mock = rows.find((row) => row[0] === "acct-mock");
    expect(mock?.slice(1, 15)).toEqual([
      "Gamma Mock",
      "",
      "",
      "",
      "",
      "namesilo",
      "mock",
      "connected",
      "false",
      "true",
      "0",
      "",
      "",
      "",
    ]);
    for (const secret of [
      "CIPHERTEXT-SECRET-1",
      "CIPHERTEXT-SECRET-2",
      "CIPHERTEXT-SECRET-3",
      "inventory-secret.example",
      "last-error-secret-message",
    ]) {
      expect(response.body).not.toContain(secret);
    }
  });

  it("writes the XLSX workbook with frozen header, types and autoFilter", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/export/accounts.xlsx",
      headers,
    });
    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toContain(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.headers["content-disposition"]).toMatch(
      /attachment; filename="domain-dashboard_accounts_\d{4}-\d{2}-\d{2}_\d{4}\.xlsx"/,
    );
    const entries = readZipEntries(response.rawPayload);
    expect(entries.get("xl/workbook.xml")?.toString("utf8")).toContain(
      '<sheet name="accounts" sheetId="1" r:id="rId1"/>',
    );
    const sheet = sheetXml(response.rawPayload);
    expect(sheet).toContain('<dimension ref="A1:P4"/>');
    expect(sheet).toContain('<autoFilter ref="A1:P4"/>');
    expect(sheet).toContain('state="frozen"');
    expect(sheet).toContain('topLeftCell="A2"');
    expect(sheet).toContain('<c r="A1" s="1" t="inlineStr">');
    // Row 2 is mock (paused), row 3 is OpenProvider (domain_count 2), row 4 is blocked spaceship.
    expect(sheet).toContain('<c r="J2" t="b"><v>0</v></c>');
    expect(sheet).toContain('<c r="K2" t="b"><v>1</v></c>');
    expect(sheet).toContain('<c r="L3"><v>2</v></c>');
    expect(sheet).toContain('<c r="J4" t="b"><v>1</v></c>');
    expect(sheet).toContain(
      `<c r="M3" t="inlineStr"><is><t xml:space="preserve">${checkedAt.toISOString()}</t></is></c>`,
    );
    expect(sheet).not.toContain('r="D4"');
    expect(sheet).not.toContain("<f>");
  });

  it("returns header-only files for empty results and validates query enums", async () => {
    const emptyCsv = await app.inject({
      method: "GET",
      url: "/api/v1/export/accounts.csv?q=__no_such_account__",
      headers,
    });
    expect(emptyCsv.statusCode).toBe(200);
    expect(parseCsv(emptyCsv.body)).toEqual([EXPECTED_HEADER]);

    const emptyXlsx = await app.inject({
      method: "GET",
      url: "/api/v1/export/accounts.xlsx?q=__no_such_account__",
      headers,
    });
    expect(emptyXlsx.statusCode).toBe(200);
    const sheet = sheetXml(emptyXlsx.rawPayload);
    expect(sheet).toContain('<dimension ref="A1:P1"/>');
    expect(sheet).toContain('<autoFilter ref="A1:P1"/>');
    expect(sheet.match(/<row r="/g) ?? []).toHaveLength(1);

    const emptyParams = await app.inject({
      method: "GET",
      url: "/api/v1/export/accounts.csv?provider=&kind=&status=&sync=&sort=&order=",
      headers,
    });
    expect(emptyParams.statusCode).toBe(200);
    expect(parseCsv(emptyParams.body)).toHaveLength(4);

    const tooManyConditions = Array.from(
      { length: 6 },
      (_, index) => `condition=${encodeURIComponent(`account:contains:row${index}`)}`,
    ).join("&");
    for (const query of [
      "provider=bogus",
      "provider=spaceship&provider=bogus",
      `accountId=${"x".repeat(81)}`,
      `accountId=acct-op&accountId=${"x".repeat(81)}`,
      "status=bogus",
      "status=attention&status=bogus",
      "sync=bogus",
      "match=bogus",
      "match=",
      "condition=",
      "condition=bogus",
      "condition=account%3Acontains",
      "condition=account%3Acontains%3A",
      "condition=account%3Abogus%3Aalpha",
      "condition=provider%3Acontains%3Aspaceship",
      "condition=provider%3Aequals%3Abogus",
      "condition=status%3Aequals%3Abogus",
      "condition=sync%3Aequals%3Aaffected",
      `condition=account%3Acontains%3A${"x".repeat(201)}`,
      tooManyConditions,
      "sort=bogus",
      "order=up",
    ]) {
      for (const format of ["csv", "xlsx"]) {
        const response = await app.inject({
          method: "GET",
          url: `/api/v1/export/accounts.${format}?${query}`,
          headers,
        });
        expect(response.statusCode, query).toBe(400);
        expect(response.json()).toMatchObject({ error: { code: "VALIDATION_ERROR" } });
      }
    }
  });

  it("shares filter, search, skipFreshMinutes and sorting semantics with the accounts page", async () => {
    const ids = async (query: string) => {
      const response = await app.inject({
        method: "GET",
        url: `/api/v1/export/accounts.csv?${query}`,
        headers,
      });
      expect(response.statusCode).toBe(200);
      return parseCsv(response.body)
        .slice(1)
        .map((row) => row[0]);
    };
    const condition = (value: string) => `condition=${encodeURIComponent(value)}`;
    expect(await ids("provider=openprovider")).toEqual(["acct-op"]);
    expect(await ids("status=attention")).toEqual(["acct-space"]);
    expect(await ids("sync=fresh")).toEqual(["acct-op"]);
    expect(await ids("sync=auth_blocked")).toEqual(["acct-space"]);
    expect(await ids("sync=paused")).toEqual(["acct-mock"]);
    expect(await ids("sync=participating")).toEqual([]);
    // 旧 kind 不再参与筛选。
    expect(await ids("kind=mock")).toEqual(["acct-mock", "acct-op", "acct-space"]);
    expect(await ids("provider=openprovider&status=normal")).toEqual(["acct-op"]);
    expect(await ids("sync=fresh&sort=account&order=asc")).toEqual(["acct-op"]);
    expect(
      await ids(
        `${condition("account:startsWith:alpha")}&${condition("provider:equals:openprovider")}`,
      ),
    ).toEqual(["acct-op"]);
    expect(await ids(condition("account:contains:space"))).toEqual(["acct-space"]);
    expect(await ids(condition("account:equals:ACCT-OP"))).toEqual(["acct-op"]);
    expect(await ids(condition("account:endsWith:mock"))).toEqual(["acct-mock"]);
    expect(
      await ids(
        `${condition("provider:equals:openprovider")}&${condition("provider:equals:spaceship")}&match=any`,
      ),
    ).toEqual(["acct-op", "acct-space"]);
    expect(
      await ids(
        `${condition("provider:equals:openprovider")}&${condition("provider:equals:spaceship")}&match=all`,
      ),
    ).toEqual([]);
    expect(await ids(condition("status:equals:attention"))).toEqual(["acct-space"]);
    expect(await ids(condition("status:equals:normal"))).toEqual(["acct-mock", "acct-op"]);
    expect(
      await ids(
        `${condition("sync:equals:fresh")}&${condition("sync:equals:paused")}&match=any&sort=account&order=asc`,
      ),
    ).toEqual(["acct-op", "acct-mock"]);
    expect(await ids(`${condition("provider:equals:openprovider")}&sync=fresh`)).toEqual([
      "acct-op",
    ]);
    // 两层按 AND 叠加：列头层与条件层同时约束，不再忽略列头参数。
    expect(await ids(`${condition("provider:equals:openprovider")}&status=attention`)).toEqual([]);
    expect(await ids("provider=openprovider&status=attention")).toEqual([]);
    expect(await ids("provider=openprovider&provider=spaceship")).toEqual([
      "acct-op",
      "acct-space",
    ]);
    expect(await ids("status=attention&status=unknown")).toEqual(["acct-space"]);
    expect(await ids("sync=fresh&sync=paused")).toEqual(["acct-mock", "acct-op"]);
    expect(await ids("accountId=acct-space&accountId=acct-op")).toEqual(["acct-op", "acct-space"]);
    expect(
      await ids(`${condition("status:equals:attention")}&accountId=acct-op&accountId=acct-space`),
    ).toEqual(["acct-space"]);
    expect(await ids("provider=openprovider&status=normal")).toEqual(["acct-op"]);
    expect(await ids("q=OP+STUDIO")).toEqual(["acct-op"]);
    expect(await ids("q=login-space")).toEqual(["acct-space"]);
    expect(await ids("q=7001")).toEqual(["acct-op"]);
    expect(await ids("sort=email&order=desc")).toEqual(["acct-op", "acct-space", "acct-mock"]);
    expect(await ids("sort=account&order=asc")).toEqual(["acct-op", "acct-space", "acct-mock"]);
    expect(await ids("sort=status&order=asc")).toEqual(["acct-op", "acct-mock", "acct-space"]);
    expect(await ids("sort=status&order=desc")).toEqual(["acct-space", "acct-op", "acct-mock"]);

    setSetting(database, "sync.skipFreshMinutes", "0");
    try {
      expect(await ids(condition("sync:equals:fresh"))).toEqual([]);
      expect(await ids(condition("sync:equals:participating"))).toEqual(["acct-op"]);
    } finally {
      setSetting(database, "sync.skipFreshMinutes", "60");
    }
  });
});
