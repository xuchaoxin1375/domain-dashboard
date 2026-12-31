import { randomUUID } from "node:crypto";
import fs, { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import type { AppConfig } from "../src/config.js";
import { type AppDatabase, closeDatabase, openDatabase } from "../src/db/client.js";
import { providerAccounts } from "../src/db/schema.js";
import { saveRowAndImport } from "../src/import/row-save.js";
import { providerCapabilities } from "../src/providers/index.js";
import { decryptCredentials, encryptCredentials } from "../src/security/credentials.js";

const dir = mkdtempSync(path.join(tmpdir(), "domain-dashboard-config-edit-"));
const config: AppConfig = {
  host: "127.0.0.1",
  port: 0,
  portAuto: true,
  dataDir: dir,
  dbPath: path.join(dir, "test.sqlite"),
  sessionSecret: "test-session-secret-test-session-secret",
  masterKey: Buffer.alloc(32, 17),
  staticRoot: "",
  logger: false,
  authMode: "off",
  lanAccess: false,
  appShell: "browser",
  lifecycleControl: "off",
  mockEnabled: true,
  accountsDirectory: path.join(dir, "accounts"),
};

let app: FastifyInstance;
let database: AppDatabase;
let headers: Record<string, string> = {};

interface ImportRowSummary {
  file: string;
  fileHash: string;
  row: number;
  provider: string;
  label: string;
  action: string;
  existingAccountId: string | null;
  renamedFrom: string | null;
  message: string | null;
}

interface ImportListSummary {
  files: Array<{
    name: string;
    fileHash: string;
    rows: ImportRowSummary[];
    preview: { columns: string[]; rows: string[][]; maskedColumns: number[] };
  }>;
  removedAccounts: Array<{
    accountId: string;
    provider: string;
    label: string;
    status: string;
    accountBlocked: boolean;
    domainCount: number;
    lastListSyncAt: string | null;
  }>;
  localSummary: {
    accounts: number;
    configAccounts: number;
    mockAccounts: number;
    domains: number;
  };
}

function csvPath(name: string): string {
  return path.join(config.accountsDirectory, name);
}

function writeCsv(name: string, content: string): void {
  writeFileSync(csvPath(name), content, "utf8");
}

function insertDomain(accountId: string, domainId: string, name: string): void {
  database.sqlite
    .prepare(
      `INSERT INTO domains (
        id, account_id, provider, name, unicode_name, tld, status_raw, status_norm,
        lifecycle, expires_at, renewal_at, auto_renew, locked, privacy, nameservers_json,
        flags_json, raw_json, last_synced_at, detail_synced_at, sync_error
      ) VALUES (?, ?, 'namesilo', ?, NULL, 'com', 'ACTIVE', 'active',
        NULL, NULL, NULL, 0, 0, 0, '[]', '{}', '{}', ?, NULL, NULL)`,
    )
    .run(domainId, accountId, name, Date.now());
}

function insertLiveAccount(input: {
  provider: "namesilo" | "openprovider" | "hostinger";
  label: string;
  credentials: { apiKey: string; apiSecret: string; accountId?: string };
  origin: "config" | "manual";
  domainInventory?: string[];
}): string {
  const id = randomUUID();
  const now = new Date();
  database.db
    .insert(providerAccounts)
    .values({
      id,
      providerId: input.provider,
      kind: "live",
      origin: input.origin,
      label: input.label,
      mode: "read_write",
      credentialsCiphertext: encryptCredentials(input.credentials, config.masterKey),
      capabilitiesJson: JSON.stringify(providerCapabilities(input.provider)),
      domainInventoryJson: JSON.stringify(input.domainInventory ?? []),
      status: "unknown",
      createdAt: now,
      updatedAt: now,
    })
    .run();
  return id;
}

function insertMockAccount(provider: "namesilo", label: string): string {
  const id = randomUUID();
  const now = new Date();
  database.db
    .insert(providerAccounts)
    .values({
      id,
      providerId: provider,
      kind: "mock",
      origin: "manual",
      label,
      mode: "read_write",
      credentialsCiphertext: encryptCredentials(
        { apiKey: "mock-key", apiSecret: "mock-secret" },
        config.masterKey,
      ),
      capabilitiesJson: "{}",
      status: "connected",
      createdAt: now,
      updatedAt: now,
    })
    .run();
  return id;
}

async function getImportList(): Promise<ImportListSummary> {
  const response = await app.inject({
    method: "GET",
    url: "/api/v1/import/accounts",
    headers,
  });
  expect(response.statusCode).toBe(200);
  return response.json() as ImportListSummary;
}

async function applyConfiguredRow(label: string) {
  const list = await getImportList();
  const file = list.files.find((item) => item.name === "namesilo.csv");
  const row = file?.rows.find((item) => item.label === label);
  if (!row) throw new Error(`Missing import row for ${label}`);
  const response = await app.inject({
    method: "POST",
    url: "/api/v1/import/accounts/apply",
    headers,
    payload: { file: row.file, fileHash: row.fileHash, row: row.row },
  });
  expect(response.statusCode).toBe(201);
  return response.json() as {
    account: { id: string; label: string; status: string; domainCount: number };
    action: string;
  };
}

beforeAll(async () => {
  mkdirSync(config.accountsDirectory, { recursive: true });
  database = openDatabase(config.dbPath);
  app = await buildApp({ config, seed: false, staticRoot: null, database });
  const status = await app.inject({ method: "GET", url: "/api/v1/auth/status" });
  expect(status.statusCode).toBe(200);
  headers = {
    cookie: `dd_session=${status.cookies.find((item) => item.name === "dd_session")?.value ?? ""}`,
    "x-csrf-token": status.json().csrfToken,
  };
});

beforeEach(() => {
  database.sqlite.exec("DROP TRIGGER IF EXISTS fail_account_update");
  database.sqlite.prepare("DELETE FROM domains").run();
  database.sqlite.prepare("DELETE FROM provider_accounts").run();
  for (const file of ["namesilo.csv", "spaceship.csv", "openprovider.csv", "wix.csv"]) {
    rmSync(csvPath(file), { force: true });
  }
});

afterAll(async () => {
  await app.close();
  closeDatabase(database);
  rmSync(dir, { recursive: true, force: true });
});

describe("account CSV row saving and direct import", () => {
  it("edits credentials and display label while preserving the local account", async () => {
    const original =
      "\uFEFFlabel,account,password,api_key\r\nAlpha,Alpha,p@ss,key-a\r\nBeta,Beta,p2,key-b\r\n";
    writeCsv("namesilo.csv", original);
    const alpha = await applyConfiguredRow("Alpha");
    const alphaId = alpha.account.id;
    const syncedAt = new Date("2026-12-20T08:00:00.000Z");
    database.sqlite
      .prepare(
        "UPDATE provider_accounts SET status = 'connected', last_list_sync_at = ? WHERE id = ?",
      )
      .run(syncedAt.getTime(), alphaId);
    insertDomain(alphaId, "domain-alpha-1", "alpha.example");

    const listed = await getImportList();
    const file = listed.files.find((item) => item.name === "namesilo.csv");
    if (!file) throw new Error("namesilo.csv missing");

    const response = await app.inject({
      method: "PATCH",
      url: "/api/v1/import/accounts/rows",
      headers,
      payload: {
        file: "namesilo.csv",
        fileHash: file.fileHash,
        row: 1,
        values: ["Alpha", "Alpha", "", "key-new,quoted"],
      },
    });
    expect(response.statusCode).toBe(200);
    const body = response.json() as {
      list: ImportListSummary;
      saved: { file: string; row: number; action: string; accountId: string | null };
    };
    expect(body.saved).toEqual({
      file: "namesilo.csv",
      row: 1,
      action: "updated",
      accountId: alphaId,
    });
    const updatedCsv =
      '\uFEFFlabel,account,password,api_key\r\nAlpha,Alpha,p@ss,"key-new,quoted"\r\nBeta,Beta,p2,key-b\r\n';
    expect(readFileSync(csvPath("namesilo.csv"), "utf8")).toBe(updatedCsv);

    const updatedFile = body.list.files.find((item) => item.name === "namesilo.csv");
    expect(updatedFile?.preview.rows[0]).toEqual(["Alpha", "Alpha", "••••••", "••••••"]);
    expect(updatedFile?.rows.find((row) => row.row === 1)).toMatchObject({
      label: "Alpha",
      action: "unchanged",
      existingAccountId: alphaId,
    });
    expect(body.list.removedAccounts).toEqual([]);
    expect(body.list.localSummary).toMatchObject({
      accounts: 1,
      configAccounts: 1,
      mockAccounts: 0,
      domains: 1,
    });
    expect(JSON.stringify(body)).not.toContain("p@ss");
    expect(JSON.stringify(body)).not.toContain("key-new");

    const row = database.sqlite
      .prepare("SELECT * FROM provider_accounts WHERE id = ?")
      .get(alphaId) as {
      id: string;
      label: string;
      status: string;
      last_list_sync_at: number | null;
      credentials_ciphertext: string;
    };
    expect(row).toMatchObject({
      id: alphaId,
      label: "Alpha",
      status: "unknown",
      last_list_sync_at: syncedAt.getTime(),
    });
    expect(decryptCredentials(row.credentials_ciphertext, config.masterKey)).toEqual({
      apiKey: "key-new,quoted",
      apiSecret: "",
    });
    expect(
      database.sqlite
        .prepare("SELECT COUNT(*) AS count FROM domains WHERE account_id = ?")
        .get(alphaId),
    ).toEqual({ count: 1 });

    if (!updatedFile) throw new Error("updated namesilo.csv missing");
    const renamed = await app.inject({
      method: "PATCH",
      url: "/api/v1/import/accounts/rows",
      headers,
      payload: {
        file: "namesilo.csv",
        fileHash: updatedFile.fileHash,
        row: 1,
        values: ["Alpha2", "Alpha", "", ""],
      },
    });
    expect(renamed.statusCode).toBe(200);
    const renamedBody = renamed.json() as {
      list: ImportListSummary;
      saved: { file: string; row: number; action: string; accountId: string | null };
    };
    expect(renamedBody.saved).toEqual({
      file: "namesilo.csv",
      row: 1,
      action: "updated",
      accountId: alphaId,
    });
    const renamedCsv =
      '\uFEFFlabel,account,password,api_key\r\nAlpha2,Alpha,p@ss,"key-new,quoted"\r\nBeta,Beta,p2,key-b\r\n';
    expect(readFileSync(csvPath("namesilo.csv"), "utf8")).toBe(renamedCsv);
    expect(renamedBody.list.removedAccounts).toEqual([]);
    expect(
      renamedBody.list.files
        .find((item) => item.name === "namesilo.csv")
        ?.rows.find((item) => item.row === 1),
    ).toMatchObject({
      label: "Alpha2",
      action: "unchanged",
      existingAccountId: alphaId,
    });
    const renamedRow = database.sqlite
      .prepare(
        "SELECT label, last_list_sync_at, credentials_ciphertext FROM provider_accounts WHERE id = ?",
      )
      .get(alphaId) as {
      label: string;
      last_list_sync_at: number | null;
      credentials_ciphertext: string;
    };
    expect(renamedRow).toMatchObject({
      label: "Alpha2",
      last_list_sync_at: syncedAt.getTime(),
    });
    expect(decryptCredentials(renamedRow.credentials_ciphertext, config.masterKey)).toEqual({
      apiKey: "key-new,quoted",
      apiSecret: "",
    });
    expect(
      database.sqlite
        .prepare("SELECT COUNT(*) AS count FROM domains WHERE account_id = ?")
        .get(alphaId),
    ).toEqual({ count: 1 });

    const stale = await app.inject({
      method: "PATCH",
      url: "/api/v1/import/accounts/rows",
      headers,
      payload: {
        file: "namesilo.csv",
        fileHash: file.fileHash,
        row: 1,
        values: ["Stale", "Alpha", "", "key-stale"],
      },
    });
    expect(stale.statusCode).toBe(409);
    expect(stale.json().error.code).toBe("CONFIG_CHANGED");
    expect(readFileSync(csvPath("namesilo.csv"), "utf8")).toBe(renamedCsv);
  });

  it("appends a new row, creates a local account and skips DB writes when unchanged", async () => {
    writeCsv("namesilo.csv", "account,password,api_key\nAlpha,p@ss,key-a\n");
    const listed = await getImportList();
    const file = listed.files.find((item) => item.name === "namesilo.csv");
    if (!file) throw new Error("namesilo.csv missing");

    const created = await app.inject({
      method: "POST",
      url: "/api/v1/import/accounts/rows",
      headers,
      payload: {
        file: "namesilo.csv",
        fileHash: file.fileHash,
        values: ["Gamma", "pass", "key-gamma"],
      },
    });
    expect(created.statusCode).toBe(200);
    const createdBody = created.json() as {
      list: ImportListSummary;
      saved: { file: string; row: number; action: string; accountId: string | null };
    };
    expect(createdBody.saved).toMatchObject({
      file: "namesilo.csv",
      row: 2,
      action: "created",
    });
    expect(createdBody.saved.accountId).toMatch(/^[0-9a-f-]{36}$/);
    expect(readFileSync(csvPath("namesilo.csv"), "utf8")).toBe(
      "account,password,api_key\nAlpha,p@ss,key-a\nGamma,pass,key-gamma\n",
    );
    expect(createdBody.list.files[0]?.rows.find((row) => row.label === "Gamma")).toMatchObject({
      action: "unchanged",
      existingAccountId: createdBody.saved.accountId,
    });
    expect(createdBody.list.localSummary).toMatchObject({
      accounts: 1,
      configAccounts: 1,
      mockAccounts: 0,
      domains: 0,
    });
    expect(JSON.stringify(createdBody)).not.toContain("key-gamma");

    const accountId = createdBody.saved.accountId as string;
    const beforeUnchanged = database.sqlite
      .prepare("SELECT updated_at, credentials_ciphertext FROM provider_accounts WHERE id = ?")
      .get(accountId) as { updated_at: number; credentials_ciphertext: string };
    const createdFile = createdBody.list.files.find((item) => item.name === "namesilo.csv");
    if (!createdFile) throw new Error("updated namesilo.csv missing");
    const unchanged = await app.inject({
      method: "PATCH",
      url: "/api/v1/import/accounts/rows",
      headers,
      payload: {
        file: "namesilo.csv",
        fileHash: createdFile.fileHash,
        row: 2,
        values: ["Gamma", "", ""],
      },
    });
    expect(unchanged.statusCode).toBe(200);
    expect(unchanged.json().saved).toEqual({
      file: "namesilo.csv",
      row: 2,
      action: "unchanged",
      accountId,
    });
    expect(readFileSync(csvPath("namesilo.csv"), "utf8")).toBe(
      "account,password,api_key\nAlpha,p@ss,key-a\nGamma,pass,key-gamma\n",
    );
    const afterUnchanged = database.sqlite
      .prepare("SELECT updated_at, credentials_ciphertext FROM provider_accounts WHERE id = ?")
      .get(accountId) as { updated_at: number; credentials_ciphertext: string };
    expect(afterUnchanged).toEqual(beforeUnchanged);
  });

  it("rolls back CSV on conflicts and database failures", async () => {
    const original = "account,password,api_key\nAlpha,p@ss,key-a\n";
    writeCsv("namesilo.csv", original);
    const alpha = await applyConfiguredRow("Alpha");
    const alphaId = alpha.account.id;
    insertMockAccount("namesilo", "Gamma");
    const beforeRow = database.sqlite
      .prepare(
        "SELECT label, updated_at, credentials_ciphertext FROM provider_accounts WHERE id = ?",
      )
      .get(alphaId) as { label: string; updated_at: number; credentials_ciphertext: string };

    const listed = await getImportList();
    const file = listed.files.find((item) => item.name === "namesilo.csv");
    if (!file) throw new Error("namesilo.csv missing");

    const duplicate = await app.inject({
      method: "POST",
      url: "/api/v1/import/accounts/rows",
      headers,
      payload: {
        file: "namesilo.csv",
        fileHash: file.fileHash,
        values: ["Alpha", "pass", "key-duplicate"],
      },
    });
    expect(duplicate.statusCode).toBe(422);
    expect(duplicate.json().error.code).toBe("IMPORT_ROW_NOT_IMPORTABLE");
    expect(readFileSync(csvPath("namesilo.csv"), "utf8")).toBe(original);
    expect(JSON.stringify(duplicate.json())).not.toContain("key-duplicate");

    const mockConflict = await app.inject({
      method: "POST",
      url: "/api/v1/import/accounts/rows",
      headers,
      payload: {
        file: "namesilo.csv",
        fileHash: file.fileHash,
        values: ["Gamma", "pass", "key-gamma"],
      },
    });
    expect(mockConflict.statusCode).toBe(422);
    expect(mockConflict.json().error.code).toBe("IMPORT_ROW_NOT_IMPORTABLE");
    expect(readFileSync(csvPath("namesilo.csv"), "utf8")).toBe(original);

    const missing = await app.inject({
      method: "POST",
      url: "/api/v1/import/accounts/rows",
      headers,
      payload: {
        file: "namesilo.csv",
        fileHash: file.fileHash,
        values: ["Broken", "", ""],
      },
    });
    expect(missing.statusCode).toBe(422);
    expect(readFileSync(csvPath("namesilo.csv"), "utf8")).toBe(original);

    database.sqlite.exec(`
      CREATE TRIGGER fail_account_update
      BEFORE UPDATE ON provider_accounts
      BEGIN
        SELECT RAISE(ABORT, 'forced account update failure');
      END;
    `);
    let failed: Awaited<ReturnType<typeof app.inject>>;
    try {
      failed = await app.inject({
        method: "PATCH",
        url: "/api/v1/import/accounts/rows",
        headers,
        payload: {
          file: "namesilo.csv",
          fileHash: file.fileHash,
          row: 1,
          values: ["Alpha", "", "key-fail"],
        },
      });
    } finally {
      database.sqlite.exec("DROP TRIGGER IF EXISTS fail_account_update");
    }
    expect(failed.statusCode).toBe(500);
    expect(failed.json().error.code).toBe("INTERNAL");
    expect(failed.body).not.toContain("key-fail");
    expect(readFileSync(csvPath("namesilo.csv"), "utf8")).toBe(original);
    const afterRow = database.sqlite
      .prepare(
        "SELECT label, updated_at, credentials_ciphertext FROM provider_accounts WHERE id = ?",
      )
      .get(alphaId) as { label: string; updated_at: number; credentials_ciphertext: string };
    expect(afterRow).toEqual(beforeRow);
    expect(
      database.sqlite
        .prepare("SELECT COUNT(*) AS count FROM provider_accounts WHERE kind = 'mock'")
        .get(),
    ).toEqual({ count: 1 });
  });

  it("treats legacy manual live accounts as CSV-managed and has no adopt endpoint", async () => {
    const manualId = insertLiveAccount({
      provider: "namesilo",
      label: "Manual NameSilo",
      credentials: { apiKey: "manual-secret-key", apiSecret: "" },
      origin: "manual",
    });
    insertDomain(manualId, "domain-manual-1", "manual.example");
    writeCsv("namesilo.csv", "label,account,password,api_key\nExisting,existing,,existing-key\n");

    const listed = await getImportList();
    expect(listed).not.toHaveProperty("unmanagedAccounts");
    expect(listed.localSummary).toEqual({
      accounts: 1,
      configAccounts: 1,
      mockAccounts: 0,
      domains: 1,
    });
    expect(listed.removedAccounts).toEqual([
      {
        accountId: manualId,
        provider: "namesilo",
        label: "Manual NameSilo",
        status: "unknown",
        accountBlocked: false,
        domainCount: 1,
        lastListSyncAt: null,
      },
    ]);

    const adopt = await app.inject({
      method: "POST",
      url: "/api/v1/import/accounts/adopt",
      headers,
      payload: { accountId: manualId },
    });
    expect(adopt.statusCode).toBe(404);

    writeCsv(
      "namesilo.csv",
      "label,account,password,api_key\nRenamed,Manual NameSilo,,manual-secret-key\n",
    );
    const renamedList = await getImportList();
    const file = renamedList.files.find((item) => item.name === "namesilo.csv");
    const row = file?.rows[0];
    if (!file || !row) throw new Error("namesilo.csv missing");
    expect(row).toMatchObject({
      label: "Renamed",
      action: "update",
      existingAccountId: manualId,
      renamedFrom: null,
    });
    expect(renamedList.removedAccounts).toEqual([]);

    const applied = await app.inject({
      method: "POST",
      url: "/api/v1/import/accounts/apply",
      headers,
      payload: { file: row.file, fileHash: row.fileHash, row: row.row },
    });
    expect(applied.statusCode).toBe(200);
    expect(applied.json()).toMatchObject({
      action: "updated",
      account: { id: manualId, label: "Renamed", domainCount: 1 },
    });
    expect(JSON.stringify(applied.json())).not.toContain("manual-secret-key");
    expect(
      database.sqlite.prepare("SELECT origin FROM provider_accounts WHERE id = ?").get(manualId),
    ).toEqual({ origin: "manual" });

    const removed = await app.inject({
      method: "POST",
      url: `/api/v1/accounts/${manualId}/remove`,
      headers,
      payload: { removeConfigRow: true },
    });
    expect(removed.statusCode).toBe(200);
    expect(removed.json()).toMatchObject({
      accountId: manualId,
      domainCount: 1,
      configRow: { removed: true, file: "namesilo.csv", row: 1 },
    });
    expect(removed.json()).not.toHaveProperty("origin");
    expect(readFileSync(csvPath("namesilo.csv"), "utf8")).toBe("label,account,password,api_key\n");
  });

  it("logs rollback failure without credentials when database and CSV rollback both fail", async () => {
    const original = "account,password,api_key\nAlpha,p@ss,key-a\n";
    writeCsv("namesilo.csv", original);
    const alpha = await applyConfiguredRow("Alpha");
    const listed = await getImportList();
    const file = listed.files.find((item) => item.name === "namesilo.csv");
    if (!file) throw new Error("namesilo.csv missing");

    database.sqlite.exec(`
      CREATE TRIGGER fail_account_update
      BEFORE UPDATE ON provider_accounts
      BEGIN
        SELECT RAISE(ABORT, 'forced account update failure');
      END;
    `);
    const originalRename = fs.renameSync.bind(fs);
    let renameCalls = 0;
    const spy = vi.spyOn(fs, "renameSync").mockImplementation((from, to) => {
      renameCalls += 1;
      if (renameCalls === 1) return originalRename(from, to);
      throw new Error("forced rollback rename failure");
    });
    const logs: Array<{ details: Record<string, unknown>; message: string }> = [];
    let caught: unknown = null;
    try {
      saveRowAndImport(
        database,
        config,
        config.accountsDirectory,
        {
          mode: "update",
          file: "namesilo.csv",
          fileHash: file.fileHash,
          row: 1,
          values: ["Alpha", "", "key-rollback-fail"],
        },
        {
          error: (details, message) => {
            logs.push({ details, message });
          },
        },
      );
    } catch (error) {
      caught = error;
    } finally {
      spy.mockRestore();
      database.sqlite.exec("DROP TRIGGER IF EXISTS fail_account_update");
    }
    expect(caught).toBeInstanceOf(Error);
    expect(renameCalls).toBeGreaterThanOrEqual(2);
    expect(logs).toHaveLength(1);
    expect(logs[0]?.details).toMatchObject({ file: "namesilo.csv", row: 1 });
    expect(JSON.stringify(logs)).not.toContain("key-rollback-fail");
    expect(JSON.stringify(logs)).not.toContain("p@ss");
    const row = database.sqlite
      .prepare("SELECT label, credentials_ciphertext FROM provider_accounts WHERE id = ?")
      .get(alpha.account.id) as { label: string; credentials_ciphertext: string };
    expect(row.label).toBe("Alpha");
    expect(decryptCredentials(row.credentials_ciphertext, config.masterKey)).toEqual({
      apiKey: "key-a",
      apiSecret: "",
    });
  });

  it("validates provider-specific row requirements", async () => {
    writeCsv(
      "openprovider.csv",
      "account,password,endpoint\nuser,pass,api.openprovider.eu/v1/auth/login\n",
    );
    const listed = await getImportList();
    const file = listed.files.find((item) => item.name === "openprovider.csv");
    if (!file) throw new Error("openprovider.csv missing");
    const invalidEndpoint = await app.inject({
      method: "PATCH",
      url: "/api/v1/import/accounts/rows",
      headers,
      payload: {
        file: "openprovider.csv",
        fileHash: file.fileHash,
        row: 1,
        values: ["user", "pass", "evil.example.com"],
      },
    });
    expect(invalidEndpoint.statusCode).toBe(422);
    expect(invalidEndpoint.json().error.code).toBe("VALIDATION_ERROR");
    expect(readFileSync(csvPath("openprovider.csv"), "utf8")).toContain(
      "api.openprovider.eu/v1/auth/login",
    );
  });
});
