import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { removeAccount } from "../src/accounts/remove.js";
import type { SyncRunManager } from "../src/accounts/sync-runs.js";
import { buildApp } from "../src/app.js";
import type { AppConfig } from "../src/config.js";
import { type AppDatabase, closeDatabase, openDatabase } from "../src/db/client.js";
import { HttpError } from "../src/http/errors.js";
import { createMockAccount } from "../src/services/seed.js";

const dir = mkdtempSync(path.join(tmpdir(), "domain-dashboard-account-remove-"));
const accountsDir = path.join(dir, "domain_accounts");
const csvPath = path.join(accountsDir, "spaceship.csv");
const baseCsv =
  "\uFEFFaccount,api_key,api_secret\r\nAlpha,key-a,secret-a\r\nBeta,key-b,secret-b\r\nGamma,key-g,secret-g\r\n";

const config: AppConfig = {
  host: "127.0.0.1",
  port: 0,
  portAuto: true,
  dataDir: dir,
  dbPath: path.join(dir, "test.sqlite"),
  sessionSecret: "test-session-secret-test-session-secret",
  masterKey: Buffer.alloc(32, 9),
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
let alphaId = "";
let betaId = "";
let gammaId = "";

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

function domainCount(accountId: string): number {
  return (
    database.sqlite
      .prepare("SELECT COUNT(*) AS count FROM domains WHERE account_id = ?")
      .get(accountId) as { count: number }
  ).count;
}

async function getImportList() {
  const response = await app.inject({
    method: "GET",
    url: "/api/v1/import/accounts",
    headers,
  });
  expect(response.statusCode).toBe(200);
  return response.json();
}

async function importLabel(label: string) {
  const list = await getImportList();
  const file = list.files.find((item: { name: string }) => item.name === "spaceship.csv");
  const row = file.rows.find((item: { label: string }) => item.label === label);
  if (!row) throw new Error(`Missing import row for ${label}`);
  const response = await app.inject({
    method: "POST",
    url: "/api/v1/import/accounts/apply",
    headers,
    payload: { file: row.file, fileHash: row.fileHash, row: row.row },
  });
  expect(response.statusCode).toBe(201);
  return response.json().account as { id: string; origin: string; label: string };
}

async function removeAccountRequest(accountId: string, payload?: { removeConfigRow?: boolean }) {
  return app.inject({
    method: "POST",
    url: `/api/v1/accounts/${accountId}/remove`,
    headers,
    ...(payload === undefined ? {} : { payload }),
  });
}

beforeAll(async () => {
  mkdirSync(accountsDir, { recursive: true });
  writeFileSync(csvPath, baseCsv, "utf8");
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

describe("account config sync and removal", () => {
  it("imports config accounts and lists accounts missing from CSV", async () => {
    const initial = await getImportList();
    expect(initial.removedAccounts).toEqual([]);
    expect(initial.removalBlockedReason).toBeNull();
    const initialFile = initial.files[0];
    expect(initialFile.rows.map((row: { label: string }) => row.label)).toEqual([
      "Alpha",
      "Beta",
      "Gamma",
    ]);
    expect(JSON.stringify(initial)).not.toContain("secret-a");

    const alpha = await importLabel("Alpha");
    const beta = await importLabel("Beta");
    const gamma = await importLabel("Gamma");
    alphaId = alpha.id;
    betaId = beta.id;
    gammaId = gamma.id;
    expect(alpha.origin).toBe("config");
    expect(beta.origin).toBe("config");
    expect(gamma.origin).toBe("config");

    insertDomain(alphaId, "domain-alpha-1", "a1.example");
    insertDomain(alphaId, "domain-alpha-2", "a2.example");
    insertDomain(betaId, "domain-beta-1", "b1.example");
    insertDomain(gammaId, "domain-gamma-1", "g1.example");

    const now = Date.now();
    database.sqlite
      .prepare(
        "INSERT INTO operations (id, action, status, created_at, summary_json) VALUES (?, ?, ?, ?, ?)",
      )
      .run("op-remove-1", "nameservers.update", "succeeded", now, "{}");
    database.sqlite
      .prepare(
        `INSERT INTO operation_items (
          id, operation_id, domain_id, domain_name, status, before_json, after_json, attempts
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        "oi-remove-1",
        "op-remove-1",
        "domain-alpha-1",
        "a1.example",
        "succeeded",
        "{}",
        "{}",
        1,
      );

    writeFileSync(
      csvPath,
      "\uFEFFaccount,api_key,api_secret\r\nAlpha,key-a,secret-a\r\nBeta,key-b,secret-b\r\n",
      "utf8",
    );
    const listed = await getImportList();
    expect(listed.removalBlockedReason).toBeNull();
    expect(listed.removedAccounts).toEqual([
      {
        accountId: gammaId,
        provider: "spaceship",
        label: "Gamma",
        status: "unknown",
        accountBlocked: false,
        domainCount: 1,
        lastListSyncAt: null,
      },
    ]);
  });

  it("removes a missing-from-CSV account locally without touching CSV", async () => {
    const before = readFileSync(csvPath, "utf8");
    const response = await removeAccountRequest(gammaId, { removeConfigRow: false });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      accountId: gammaId,
      label: "Gamma",
      provider: "spaceship",
      origin: "config",
      domainCount: 1,
      configRow: { removed: false, file: null, row: null },
    });
    expect(domainCount(gammaId)).toBe(0);
    expect(readFileSync(csvPath, "utf8")).toBe(before);
    const listed = await getImportList();
    expect(listed.removedAccounts).toEqual([]);
  });

  it("removes the account, its domain cache and matching CSV row while preserving audit", async () => {
    const response = await removeAccountRequest(alphaId, { removeConfigRow: true });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      accountId: alphaId,
      label: "Alpha",
      origin: "config",
      domainCount: 2,
      configRow: { removed: true, file: "spaceship.csv", row: 1 },
    });
    expect(JSON.stringify(response.json())).not.toContain("secret-a");
    expect(readFileSync(csvPath, "utf8")).toBe(
      "\uFEFFaccount,api_key,api_secret\r\nBeta,key-b,secret-b\r\n",
    );
    expect(domainCount(alphaId)).toBe(0);
    const item = database.sqlite
      .prepare(
        "SELECT domain_id AS domainId, domain_name AS domainName FROM operation_items WHERE id = ?",
      )
      .get("oi-remove-1") as { domainId: string | null; domainName: string };
    expect(item).toEqual({ domainId: null, domainName: "a1.example" });
    expect(
      database.sqlite
        .prepare("SELECT COUNT(*) AS count FROM operations WHERE id = ?")
        .get("op-remove-1"),
    ).toEqual({ count: 1 });

    const accounts = await app.inject({ method: "GET", url: "/api/v1/accounts", headers });
    const labels = accounts.json().items.map((item: { label: string }) => item.label);
    expect(labels).toEqual(["Beta"]);
  });

  it("keeps the CSV row when requested and lets the row recreate the account", async () => {
    const response = await removeAccountRequest(betaId, { removeConfigRow: false });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      accountId: betaId,
      domainCount: 1,
      configRow: { removed: false, file: null, row: null },
    });
    expect(readFileSync(csvPath, "utf8")).toContain("Beta,key-b,secret-b");

    const listed = await getImportList();
    const file = listed.files[0];
    expect(file.rows[0]).toMatchObject({ label: "Beta", action: "create", row: 1 });
    const recreated = await importLabel("Beta");
    expect(recreated.id).not.toBe(betaId);
    expect(recreated.origin).toBe("config");
    betaId = recreated.id;
  });

  it("rejects config-row writeback for manual accounts and removes them locally", async () => {
    const createdMock = createMockAccount(database, {
      provider: "spaceship",
      label: "Manual Mock",
      masterKey: config.masterKey,
      credentials: { apiKey: "mock-key", apiSecret: "mock-secret" },
    });
    const mock = { id: createdMock.id, domainCount: createdMock.domainCount };
    expect(mock.domainCount).toBe(60);
    const listed = await app.inject({ method: "GET", url: "/api/v1/accounts", headers });
    expect(listed.json().items.find((item: { id: string }) => item.id === mock.id)).toMatchObject({
      kind: "mock",
      origin: "manual",
      domainCount: 60,
    });

    const rejected = await removeAccountRequest(mock.id, { removeConfigRow: true });
    expect(rejected.statusCode).toBe(422);
    expect(rejected.json().error.code).toBe("INVALID_ACCOUNT");
    const stillThere = await app.inject({ method: "GET", url: "/api/v1/accounts", headers });
    expect(stillThere.json().items.some((item: { id: string }) => item.id === mock.id)).toBe(true);

    const removed = await removeAccountRequest(mock.id);
    expect(removed.statusCode).toBe(200);
    expect(removed.json()).toMatchObject({
      accountId: mock.id,
      origin: "manual",
      domainCount: 60,
      configRow: { removed: false, file: null, row: null },
    });
    expect(domainCount(mock.id)).toBe(0);
  });

  it("handles a requested CSV row that is already absent and guards busy accounts", async () => {
    writeFileSync(
      csvPath,
      "\uFEFFaccount,api_key,api_secret\r\nBeta,key-b,secret-b\r\nDelta,key-d,secret-d\r\n",
      "utf8",
    );
    const delta = await importLabel("Delta");
    writeFileSync(csvPath, "\uFEFFaccount,api_key,api_secret\r\nBeta,key-b,secret-b\r\n", "utf8");
    const listed = await getImportList();
    expect(listed.removedAccounts.map((item: { label: string }) => item.label)).toEqual(["Delta"]);

    const syncBusy = (() => {
      try {
        removeAccount(
          database,
          config,
          { isAccountActive: () => true } as unknown as SyncRunManager,
          delta.id,
          {},
        );
        return null;
      } catch (error) {
        return error;
      }
    })();
    expect(syncBusy).toBeInstanceOf(HttpError);
    expect((syncBusy as HttpError).statusCode).toBe(409);
    expect((syncBusy as HttpError).code).toBe("ACCOUNT_BUSY");

    insertDomain(delta.id, "domain-delta-1", "d1.example");
    const now = Date.now();
    database.sqlite
      .prepare(
        `INSERT INTO nameserver_batches (
          id, status, target_nameservers_json, domain_ids_json, batch_size, total_batches, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        "batch-busy-1",
        "running",
        JSON.stringify(["ns1.example.com", "ns2.example.com"]),
        JSON.stringify(["domain-delta-1"]),
        1,
        1,
        now,
        now,
      );
    const batchBusy = (() => {
      try {
        removeAccount(
          database,
          config,
          { isAccountActive: () => false } as unknown as SyncRunManager,
          delta.id,
          {},
        );
        return null;
      } catch (error) {
        return error;
      }
    })();
    expect(batchBusy).toBeInstanceOf(HttpError);
    expect((batchBusy as HttpError).statusCode).toBe(409);
    expect((batchBusy as HttpError).code).toBe("ACCOUNT_BUSY");
    database.sqlite
      .prepare("UPDATE nameserver_batches SET status = 'completed' WHERE id = ?")
      .run("batch-busy-1");

    const removed = await removeAccountRequest(delta.id, { removeConfigRow: true });
    expect(removed.statusCode).toBe(200);
    expect(removed.json()).toMatchObject({
      accountId: delta.id,
      domainCount: 1,
      configRow: { removed: false, file: null, row: null },
    });
  });

  it("aborts local removal when a requested config directory is unavailable", async () => {
    const backupDir = path.join(dir, "domain_accounts_backup");
    renameSync(accountsDir, backupDir);
    try {
      const response = await removeAccountRequest(betaId, { removeConfigRow: true });
      expect(response.statusCode).toBe(404);
      expect(response.json().error.code).toBe("CONFIG_NOT_FOUND");
      const accounts = await app.inject({ method: "GET", url: "/api/v1/accounts", headers });
      expect(accounts.json().items.some((item: { id: string }) => item.id === betaId)).toBe(true);
    } finally {
      renameSync(backupDir, accountsDir);
    }
  });
});
