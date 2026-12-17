import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import type { AppConfig } from "../src/config.js";
import { type AppDatabase, closeDatabase, openDatabase } from "../src/db/client.js";
import { HttpError } from "../src/http/errors.js";
import { resetAccountsFromConfig } from "../src/import/reset.js";

const dir = mkdtempSync(path.join(tmpdir(), "domain-dashboard-account-reset-"));
const accountsDir = path.join(dir, "domain_accounts");
const csvPath = path.join(accountsDir, "spaceship.csv");
const header = "label,account,api_key,api_secret";

const config: AppConfig = {
  host: "127.0.0.1",
  port: 0,
  portAuto: true,
  dataDir: dir,
  dbPath: path.join(dir, "test.sqlite"),
  sessionSecret: "test-session-secret-test-session-secret",
  masterKey: Buffer.alloc(32, 12),
  staticRoot: "",
  logger: false,
  authMode: "off",
  lanAccess: false,
  appShell: "browser",
  lifecycleControl: "off",
  mockEnabled: true,
  accountsDirectory: accountsDir,
};

let app: FastifyInstance;
let database: AppDatabase;
let headers: Record<string, string> = {};

function writeCsv(lines: string[]): void {
  writeFileSync(csvPath, `${[header, ...lines].join("\n")}\n`, "utf8");
}

function insertDomain(accountId: string, domainId: string, name: string): void {
  database.sqlite
    .prepare(
      `INSERT INTO domains (
        id, account_id, provider, name, unicode_name, tld, status_raw, status_norm,
        lifecycle, expires_at, renewal_at, auto_renew, locked, privacy, nameservers_json,
        flags_json, raw_json, last_synced_at, detail_synced_at, sync_error
      ) VALUES (?, ?, 'spaceship', ?, NULL, 'com', 'ACTIVE', 'active',
        NULL, NULL, NULL, 0, 0, 0, '[]', '{}', '{}', ?, NULL, NULL)`,
    )
    .run(domainId, accountId, name, Date.now());
}

function countRows(table: "provider_accounts" | "domains"): number {
  return (
    database.sqlite.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as { count: number }
  ).count;
}

async function getImportList() {
  const response = await app.inject({ method: "GET", url: "/api/v1/import/accounts", headers });
  expect(response.statusCode).toBe(200);
  return response.json();
}

async function resetRequest(fingerprint: string, requestHeaders: Record<string, string> = headers) {
  return app.inject({
    method: "POST",
    url: "/api/v1/import/accounts/reset",
    headers: requestHeaders,
    payload: { fingerprint },
  });
}

async function importLabel(label: string): Promise<string> {
  const list = await getImportList();
  const file = list.files.find((item: { name: string }) => item.name === "spaceship.csv");
  const row = file.rows.find((item: { label: string }) => item.label === label);
  if (!row) throw new Error(`Missing row for ${label}`);
  const response = await app.inject({
    method: "POST",
    url: "/api/v1/import/accounts/apply",
    headers,
    payload: { file: row.file, fileHash: row.fileHash, row: row.row },
  });
  expect(response.statusCode).toBe(201);
  return response.json().account.id as string;
}

beforeAll(async () => {
  mkdirSync(accountsDir, { recursive: true });
  writeCsv(["Alpha,a,key-a,secret-a", "Beta,b,key-b,secret-b"]);
  database = openDatabase(config.dbPath);
  app = await buildApp({ config, seed: false, staticRoot: null, database });
  const status = await app.inject({ method: "GET", url: "/api/v1/auth/status" });
  const session = status.cookies.find((item) => item.name === "dd_session");
  headers = {
    cookie: `dd_session=${session?.value ?? ""}`,
    "x-csrf-token": status.json().csrfToken,
  };
});

afterAll(async () => {
  await app.close();
  closeDatabase(database);
  rmSync(dir, { recursive: true, force: true });
});

describe("clean import (reset accounts from config)", () => {
  let alphaId = "";
  let betaId = "";
  let mockId = "";
  let fingerprint = "";
  let localSummary: {
    accounts: number;
    configAccounts: number;
    manualAccounts: number;
    mockAccounts: number;
    domains: number;
  };

  it("previews local totals and the fresh import plan alongside the normal diff", async () => {
    alphaId = await importLabel("Alpha");
    betaId = await importLabel("Beta");
    const mock = await app.inject({
      method: "POST",
      url: "/api/v1/accounts",
      headers,
      payload: { provider: "spaceship", kind: "mock", label: "Local Mock", mode: "read_write" },
    });
    expect(mock.statusCode).toBe(201);
    mockId = mock.json().id as string;

    insertDomain(alphaId, "domain-reset-alpha-1", "reset.example");
    const now = Date.now();
    database.sqlite
      .prepare(
        "INSERT INTO operations (id, action, status, created_at, summary_json) VALUES (?, ?, ?, ?, ?)",
      )
      .run("op-reset-audit", "nameservers.update", "succeeded", now, "{}");
    database.sqlite
      .prepare(
        `INSERT INTO operation_items (
          id, operation_id, domain_id, domain_name, status, before_json, after_json, attempts
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        "oi-reset-audit",
        "op-reset-audit",
        "domain-reset-alpha-1",
        "reset.example",
        "succeeded",
        "{}",
        "{}",
        1,
      );
    database.sqlite
      .prepare(
        "INSERT INTO settings (key, value) VALUES ('sync.skipFreshMinutes', '30') ON CONFLICT(key) DO UPDATE SET value = '30'",
      )
      .run();

    writeCsv([
      "Alpha,a,key-a,secret-a",
      "Beta,b,key-b,secret-b",
      "Gamma,c,key-c,secret-c",
      "Broken,d,,",
      "Alpha,dup,key-d,secret-d",
    ]);
    const listed = await getImportList();
    expect(listed.resetPreview).toEqual({
      importableCount: 3,
      skippedCount: 2,
      blockedReason: null,
    });
    expect(listed.localSummary).toEqual({
      accounts: 3,
      configAccounts: 2,
      manualAccounts: 0,
      mockAccounts: 1,
      domains: countRows("domains"),
    });
    expect(listed.localSummary.domains).toBeGreaterThan(1);
    expect(listed.fingerprint).toMatch(/^[a-f0-9]{16}$/);
    fingerprint = listed.fingerprint;
    localSummary = listed.localSummary;
  });

  it("rejects stale fingerprints, invalid payloads and active work without touching data", async () => {
    const stale = await resetRequest(
      `${fingerprint.slice(0, -1)}${fingerprint.endsWith("0") ? "1" : "0"}`,
    );
    expect(stale.statusCode).toBe(409);
    expect(stale.json().error.code).toBe("CONFIG_CHANGED");

    const noCsrf = await resetRequest(fingerprint, { cookie: headers.cookie ?? "" });
    expect(noCsrf.statusCode).toBe(403);
    expect(noCsrf.json().error.code).toBe("CSRF_INVALID");

    const invalidBody = await app.inject({
      method: "POST",
      url: "/api/v1/import/accounts/reset",
      headers,
      payload: {},
    });
    expect(invalidBody.statusCode).toBe(400);
    expect(invalidBody.json().error.code).toBe("VALIDATION_ERROR");

    const now = Date.now();
    database.sqlite
      .prepare(
        "INSERT INTO operations (id, action, status, created_at, summary_json) VALUES (?, ?, ?, ?, ?)",
      )
      .run("op-reset-active", "nameservers.update", "running", now, "{}");
    const activeOperation = await resetRequest(fingerprint);
    expect(activeOperation.statusCode).toBe(409);
    expect(activeOperation.json().error.code).toBe("ACCOUNT_BUSY");
    database.sqlite.prepare("DELETE FROM operations WHERE id = 'op-reset-active'").run();

    database.sqlite
      .prepare(
        `INSERT INTO nameserver_batches (
          id, status, target_nameservers_json, domain_ids_json, batch_size, total_batches, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run("batch-reset-active", "pending", "[]", "[]", 1, 1, now, now);
    const activeBatch = await resetRequest(fingerprint);
    expect(activeBatch.statusCode).toBe(409);
    expect(activeBatch.json().error.code).toBe("ACCOUNT_BUSY");
    database.sqlite.prepare("DELETE FROM nameserver_batches WHERE id = 'batch-reset-active'").run();

    let syncGuard: unknown = null;
    try {
      resetAccountsFromConfig(database, config, { hasRunningRun: () => true }, { fingerprint });
    } catch (error) {
      syncGuard = error;
    }
    expect(syncGuard).toBeInstanceOf(HttpError);
    expect((syncGuard as HttpError).statusCode).toBe(409);
    expect((syncGuard as HttpError).code).toBe("ACCOUNT_BUSY");

    expect(countRows("provider_accounts")).toBe(3);
    expect(countRows("domains")).toBe(localSummary.domains);
  });

  it("refuses broken, empty or no-importable configurations without wiping local data", async () => {
    writeFileSync(path.join(accountsDir, "unknown.csv"), "account,password\nuser,pass\n", "utf8");
    try {
      const brokenList = await getImportList();
      expect(brokenList.resetPreview.blockedReason).toContain("unknown.csv");
      const brokenReset = await resetRequest(brokenList.fingerprint);
      expect(brokenReset.statusCode).toBe(422);
      expect(brokenReset.json().error.code).toBe("CONFIG_INVALID");
      expect(countRows("provider_accounts")).toBe(3);
      expect(countRows("domains")).toBe(localSummary.domains);
    } finally {
      rmSync(path.join(accountsDir, "unknown.csv"));
    }

    writeCsv(["Broken,d,,"]);
    const emptyPlan = await getImportList();
    expect(emptyPlan.resetPreview).toEqual({
      importableCount: 0,
      skippedCount: 1,
      blockedReason: null,
    });
    const noImportable = await resetRequest(emptyPlan.fingerprint);
    expect(noImportable.statusCode).toBe(422);
    expect(noImportable.json().error.code).toBe("IMPORT_EMPTY");
    expect(countRows("provider_accounts")).toBe(3);
    expect(countRows("domains")).toBe(localSummary.domains);

    const backup = path.join(accountsDir, "spaceship.csv.bak");
    renameSync(csvPath, backup);
    try {
      const noFiles = await getImportList();
      expect(noFiles.resetPreview.blockedReason).toContain("没有 CSV 文件");
      const noFilesReset = await resetRequest(noFiles.fingerprint);
      expect(noFilesReset.statusCode).toBe(422);
      expect(noFilesReset.json().error.code).toBe("CONFIG_INVALID");
      expect(countRows("provider_accounts")).toBe(3);
      expect(countRows("domains")).toBe(localSummary.domains);
    } finally {
      renameSync(backup, csvPath);
    }

    writeCsv([
      "Alpha,a,key-a,secret-a",
      "Beta,b,key-b,secret-b",
      "Gamma,c,key-c,secret-c",
      "Broken,d,,",
      "Alpha,dup,key-d,secret-d",
    ]);
    const restored = await getImportList();
    expect(restored.resetPreview).toEqual({
      importableCount: 3,
      skippedCount: 2,
      blockedReason: null,
    });
    fingerprint = restored.fingerprint;
  });

  it("clears all accounts, credentials and domains then recreates config accounts atomically", async () => {
    const csvBefore = readFileSync(csvPath, "utf8");
    const oldAccounts = await app.inject({ method: "GET", url: "/api/v1/accounts", headers });
    const oldIds = oldAccounts.json().items.map((item: { id: string }) => item.id) as string[];
    expect(oldIds).toHaveLength(3);

    const result = await resetRequest(fingerprint);
    expect(result.statusCode).toBe(200);
    expect(result.json()).toEqual({
      importedCount: 3,
      skippedCount: 2,
      clearedAccounts: 3,
      clearedDomains: localSummary.domains,
    });

    const accounts = await app.inject({ method: "GET", url: "/api/v1/accounts", headers });
    expect(accounts.statusCode).toBe(200);
    const items = accounts.json().items as Array<{
      id: string;
      label: string;
      kind: string;
      origin: string;
      status: string;
      domainCount: number;
      lastListSyncAt: string | null;
      lastErrorCode: string | null;
    }>;
    expect(items).toHaveLength(3);
    expect(items.map((item) => item.label)).toEqual(["Alpha", "Beta", "Gamma"]);
    for (const item of items) {
      expect(item).toMatchObject({
        kind: "live",
        origin: "config",
        status: "unknown",
        domainCount: 0,
        lastListSyncAt: null,
        lastErrorCode: null,
      });
      expect(oldIds).not.toContain(item.id);
    }
    expect(oldIds).toContain(alphaId);
    expect(oldIds).toContain(betaId);
    expect(oldIds).toContain(mockId);
    expect(countRows("provider_accounts")).toBe(3);
    expect(countRows("domains")).toBe(0);

    const audit = database.sqlite
      .prepare(
        "SELECT domain_id AS domainId, domain_name AS domainName FROM operation_items WHERE id = ?",
      )
      .get("oi-reset-audit") as { domainId: string | null; domainName: string };
    expect(audit).toEqual({ domainId: null, domainName: "reset.example" });
    const operation = database.sqlite
      .prepare("SELECT COUNT(*) AS count FROM operations WHERE id = 'op-reset-audit'")
      .get() as { count: number };
    expect(operation.count).toBe(1);
    const setting = database.sqlite
      .prepare("SELECT value FROM settings WHERE key = 'sync.skipFreshMinutes'")
      .get() as { value: string };
    expect(setting.value).toBe("30");
    expect(readFileSync(csvPath, "utf8")).toBe(csvBefore);

    const listed = await getImportList();
    expect(listed.removedAccounts).toEqual([]);
    expect(listed.files[0].rows.map((row: { action: string }) => row.action)).toEqual([
      "unchanged",
      "unchanged",
      "unchanged",
      "missing",
      "conflict",
    ]);
  });
});
