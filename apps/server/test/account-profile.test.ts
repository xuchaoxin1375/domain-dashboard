import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createImportedLiveAccount } from "../src/accounts/live.js";
import { buildApp } from "../src/app.js";
import type { AppConfig } from "../src/config.js";
import { type AppDatabase, closeDatabase, openDatabase } from "../src/db/client.js";

const testDir = path.dirname(fileURLToPath(import.meta.url));
const dir = mkdtempSync(path.join(tmpdir(), "domain-dashboard-account-profile-"));
const accountsDirectory = path.join(dir, "accounts");
const config: AppConfig = {
  host: "127.0.0.1",
  port: 0,
  portAuto: true,
  dataDir: dir,
  dbPath: path.join(dir, "test.sqlite"),
  sessionSecret: "test-session-secret-test-session-secret",
  masterKey: Buffer.alloc(32, 13),
  staticRoot: "",
  logger: false,
  authMode: "off",
  lanAccess: false,
  appShell: "browser",
  lifecycleControl: "off",
  mockEnabled: false,
  accountsDirectory,
};

interface ImportRowView {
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

interface ImportListView {
  fingerprint: string;
  files: Array<{
    name: string;
    fileHash: string;
    rows: ImportRowView[];
    preview: { columns: string[]; rows: string[][]; maskedColumns: number[] };
  }>;
}

interface AccountView {
  id: string;
  label: string;
  status: string;
  profile: {
    loginName: string | null;
    email: string | null;
    name: string | null;
    externalId: string | null;
  };
  profileSources: {
    loginName: string | null;
    email: string | null;
    name: string | null;
    externalId: string | null;
  };
  lastErrorCode: string | null;
  lastErrorMessage: string | null;
  lastErrorAt: string | null;
  lastCheckedAt: string | null;
  lastListSyncAt: string | null;
  updatedAt: string;
}

let app: FastifyInstance;
let database: AppDatabase;
let headers: Record<string, string> = {};

function writeCsv(name: string, content: string): void {
  writeFileSync(path.join(accountsDirectory, name), content, "utf8");
}

async function getImportList(): Promise<ImportListView> {
  const response = await app.inject({
    method: "GET",
    url: "/api/v1/import/accounts",
    headers,
  });
  expect(response.statusCode).toBe(200);
  return response.json() as ImportListView;
}

async function applyRow(row: { file: string; fileHash: string; row: number }) {
  return app.inject({
    method: "POST",
    url: "/api/v1/import/accounts/apply",
    headers,
    payload: { file: row.file, fileHash: row.fileHash, row: row.row },
  });
}

function rawAccount(id: string): Record<string, unknown> {
  const row = database.sqlite.prepare("SELECT * FROM provider_accounts WHERE id = ?").get(id) as
    | Record<string, unknown>
    | undefined;
  if (!row) throw new Error(`Account ${id} not found.`);
  return row;
}

beforeAll(async () => {
  mkdirSync(accountsDirectory, { recursive: true });
  database = openDatabase(config.dbPath);
  app = await buildApp({ config, seed: false, staticRoot: null, database });
  const status = await app.inject({ method: "GET", url: "/api/v1/auth/status" });
  expect(status.statusCode).toBe(200);
  headers = {
    cookie: `dd_session=${status.cookies.find((item) => item.name === "dd_session")?.value ?? ""}`,
    "x-csrf-token": status.json().csrfToken as string,
  };
});

beforeEach(() => {
  rmSync(accountsDirectory, { recursive: true, force: true });
  mkdirSync(accountsDirectory, { recursive: true });
  database.sqlite.exec("DELETE FROM domains; DELETE FROM provider_accounts;");
});

afterAll(async () => {
  await app.close();
  closeDatabase(database);
  rmSync(dir, { recursive: true, force: true });
});

describe("account profile migration and summary", () => {
  it("adds nullable profile columns without changing existing rows and returns nulls", async () => {
    const legacy = new Database(":memory:");
    legacy.exec("CREATE TABLE provider_accounts (id TEXT PRIMARY KEY, label TEXT, status TEXT)");
    legacy
      .prepare("INSERT INTO provider_accounts (id, label, status) VALUES (?, ?, ?)")
      .run("legacy-1", "Legacy", "connected");
    for (const migration of ["0009_account_profile.sql", "0010_account_profile_sources.sql"]) {
      const sql = readFileSync(path.resolve(testDir, "../drizzle", migration), "utf8");
      for (const statement of sql
        .split("--> statement-breakpoint")
        .map((part) => part.trim())
        .filter(Boolean)) {
        legacy.exec(statement);
      }
    }
    const columns = legacy.prepare("PRAGMA table_info(provider_accounts)").all() as Array<{
      name: string;
      type: string;
      notnull: number;
    }>;
    for (const name of [
      "login_name",
      "profile_email",
      "profile_name",
      "external_id",
      "login_name_source",
      "profile_email_source",
      "profile_name_source",
      "external_id_source",
    ]) {
      const column = columns.find((item) => item.name === name);
      expect(column).toMatchObject({ name, type: "TEXT", notnull: 0 });
    }
    expect(
      legacy
        .prepare(
          `SELECT id, label, status, login_name, profile_email, profile_name, external_id,
            login_name_source, profile_email_source, profile_name_source, external_id_source
          FROM provider_accounts WHERE id = ?`,
        )
        .get("legacy-1"),
    ).toEqual({
      id: "legacy-1",
      label: "Legacy",
      status: "connected",
      login_name: null,
      profile_email: null,
      profile_name: null,
      external_id: null,
      login_name_source: null,
      profile_email_source: null,
      profile_name_source: null,
      external_id_source: null,
    });
    legacy.close();

    const created = createImportedLiveAccount(database, config, {
      provider: "spaceship",
      label: "No Profile",
      credentials: { apiKey: "api-key-secret", apiSecret: "api-secret-value" },
    });
    const response = await app.inject({ method: "GET", url: "/api/v1/accounts", headers });
    expect(response.statusCode).toBe(200);
    const account = (response.json().items as AccountView[]).find((item) => item.id === created.id);
    expect(account?.profile).toEqual({
      loginName: null,
      email: null,
      name: null,
      externalId: null,
    });
    expect(account?.profileSources).toEqual({
      loginName: null,
      email: null,
      name: null,
      externalId: null,
    });
    database.sqlite
      .prepare("UPDATE provider_accounts SET login_name = ?, profile_email = ? WHERE id = ?")
      .run("legacy-login", "legacy@example.com", created.id);
    const legacyResponse = await app.inject({ method: "GET", url: "/api/v1/accounts", headers });
    const legacyAccount = (legacyResponse.json().items as AccountView[]).find(
      (item) => item.id === created.id,
    );
    expect(legacyAccount?.profile).toEqual({
      loginName: "legacy-login",
      email: "legacy@example.com",
      name: null,
      externalId: null,
    });
    expect(legacyAccount?.profileSources).toEqual({
      loginName: null,
      email: null,
      name: null,
      externalId: null,
    });
    expect(JSON.stringify(response.json())).not.toContain("api-key-secret");
    expect(JSON.stringify(response.json())).not.toContain("api-secret-value");
    expect(JSON.stringify(response.json())).not.toContain("credentialsCiphertext");
  });
});

describe("account profile CSV import", () => {
  it("parses whitelist columns on create without exposing profile internals in previews", async () => {
    writeCsv(
      "spaceship.csv",
      "label,account,email,email_password,name,account_id,password,address,phone,api_key,api_secret\n" +
        "Alpha, login-user , owner@example.com ,mail-secret, Example Studio ,ext-001,login-secret,1 Road,12345,key-a,secret-a\n",
    );
    const list = await getImportList();
    const file = list.files.find((item) => item.name === "spaceship.csv");
    if (!file) throw new Error("spaceship.csv missing");
    const row = file.rows[0];
    if (!row) throw new Error("spaceship.csv row missing");
    expect(row.action).toBe("create");
    expect(row).not.toHaveProperty("profile");
    expect(row).not.toHaveProperty("profileOnly");
    expect(file.preview.columns).toEqual([
      "label",
      "account",
      "email",
      "email_password",
      "name",
      "account_id",
      "password",
      "address",
      "phone",
      "api_key",
      "api_secret",
    ]);
    expect(file.preview.maskedColumns).toEqual([3, 6, 9, 10]);

    const applied = await applyRow(row);
    expect(applied.statusCode).toBe(201);
    const body = applied.json() as { action: string; account: AccountView };
    expect(body.action).toBe("created");
    expect(body.account.profile).toEqual({
      loginName: "login-user",
      email: "owner@example.com",
      name: "Example Studio",
      externalId: "ext-001",
    });
    expect(body.account.profileSources).toEqual({
      loginName: "config",
      email: "config",
      name: "config",
      externalId: "config",
    });
    expect(applied.body).not.toContain("mail-secret");
    expect(applied.body).not.toContain("login-secret");
    expect(applied.body).not.toContain("key-a");
    expect(applied.body).not.toContain("secret-a");
    expect(applied.body).not.toContain("1 Road");
    expect(applied.body).not.toContain("12345");
  });

  it("keeps state on profile-only updates, preserves absent columns and clears blank columns", async () => {
    writeCsv(
      "spaceship.csv",
      "label,account,email,name,account_id,api_key,api_secret\n" +
        "Alpha,old-login,old@example.com,Old Name,ext-1,key-a,secret-a\n",
    );
    const initialList = await getImportList();
    const initialFile = initialList.files[0];
    const initialRow = initialFile?.rows[0];
    if (!initialFile || !initialRow) throw new Error("Initial row missing");
    const created = await applyRow(initialRow);
    expect(created.statusCode).toBe(201);
    const accountId = (created.json() as { account: AccountView }).account.id;

    database.sqlite
      .prepare(
        `UPDATE provider_accounts SET
          status = 'connected',
          last_checked_at = ?,
          last_list_sync_at = ?,
          last_error_code = 'PROVIDER_AUTH',
          last_error_message = 'auth failed',
          last_error_at = ?,
          updated_at = ?,
          domain_inventory_json = '["kept.example"]'
        WHERE id = ?`,
      )
      .run(
        "2026-12-20T00:00:00.000Z",
        "2026-12-20T00:30:00.000Z",
        "2026-12-20T00:00:00.000Z",
        "2020-01-01T00:00:00.000Z",
        accountId,
      );
    const before = rawAccount(accountId);

    writeCsv(
      "spaceship.csv",
      "label,account,email,name,account_id,api_key,api_secret\n" +
        "Alpha,old-login,new@example.com,New Name,ext-2,key-a,secret-a\n",
    );
    const profileList = await getImportList();
    const profileRow = profileList.files[0]?.rows[0];
    if (!profileRow) throw new Error("Profile update row missing");
    expect(profileRow.action).toBe("update");
    expect(profileRow.existingAccountId).toBe(accountId);
    expect(profileRow.renamedFrom).toBeNull();
    expect(profileRow.message).toContain("仅账号资料变化");
    expect(profileRow).not.toHaveProperty("profile");
    expect(profileRow).not.toHaveProperty("profileOnly");

    const appliedProfile = await applyRow(profileRow);
    expect(appliedProfile.statusCode).toBe(200);
    const updatedBody = appliedProfile.json() as { action: string; account: AccountView };
    expect(updatedBody.action).toBe("updated");
    expect(updatedBody.account.profile).toEqual({
      loginName: "old-login",
      email: "new@example.com",
      name: "New Name",
      externalId: "ext-2",
    });
    expect(updatedBody.account.profileSources).toEqual({
      loginName: "config",
      email: "config",
      name: "config",
      externalId: "config",
    });
    const after = rawAccount(accountId);
    expect(after.status).toBe("connected");
    expect(after.last_checked_at).toBe(before.last_checked_at);
    expect(after.last_list_sync_at).toBe(before.last_list_sync_at);
    expect(after.last_error_code).toBe("PROVIDER_AUTH");
    expect(after.last_error_message).toBe("auth failed");
    expect(after.last_error_at).toBe(before.last_error_at);
    expect(after.label).toBe("Alpha");
    expect(after.credentials_ciphertext).toBe(before.credentials_ciphertext);
    expect(after.domain_inventory_json).toBe('["kept.example"]');
    expect(after.updated_at).not.toBe(before.updated_at);

    const unchangedList = await getImportList();
    expect(unchangedList.files[0]?.rows[0]?.action).toBe("unchanged");
    expect(unchangedList.files[0]?.rows[0]?.message).toContain("无需导入");

    writeCsv(
      "spaceship.csv",
      "label,account,email,api_key,api_secret\nAlpha,old-login,absent@example.com,key-a,secret-a\n",
    );
    const absentList = await getImportList();
    const absentRow = absentList.files[0]?.rows[0];
    if (!absentRow) throw new Error("Absent column row missing");
    expect(absentRow.action).toBe("update");
    expect(absentRow.message).toContain("仅账号资料变化");
    const appliedAbsent = await applyRow(absentRow);
    expect(appliedAbsent.statusCode).toBe(200);
    const absentAccount = (appliedAbsent.json() as { account: AccountView }).account;
    expect(absentAccount.profile).toEqual({
      loginName: "old-login",
      email: "absent@example.com",
      name: "New Name",
      externalId: "ext-2",
    });
    expect(absentAccount.profileSources).toEqual({
      loginName: "config",
      email: "config",
      name: "config",
      externalId: "config",
    });

    writeCsv(
      "spaceship.csv",
      "label,account,email,api_key,api_secret\nAlpha,old-login,,key-a,secret-a\n",
    );
    const blankList = await getImportList();
    const blankRow = blankList.files[0]?.rows[0];
    if (!blankRow) throw new Error("Blank column row missing");
    expect(blankRow.action).toBe("update");
    expect(blankRow.message).toContain("仅账号资料变化");
    const appliedBlank = await applyRow(blankRow);
    expect(appliedBlank.statusCode).toBe(200);
    const blankAccount = (appliedBlank.json() as { account: AccountView }).account;
    expect(blankAccount.profile).toEqual({
      loginName: "old-login",
      email: null,
      name: "New Name",
      externalId: "ext-2",
    });
    expect(blankAccount.profileSources).toEqual({
      loginName: "config",
      email: null,
      name: "config",
      externalId: "config",
    });
    const finalRow = rawAccount(accountId);
    expect(finalRow.status).toBe("connected");
    expect(finalRow.last_error_code).toBe("PROVIDER_AUTH");
    expect(finalRow.last_list_sync_at).toBe(before.last_list_sync_at);
  });

  it("writes profile columns through row create/update saving", async () => {
    writeCsv("spaceship.csv", "label,account,email,name,account_id,api_key,api_secret\n");
    const initial = await getImportList();
    const initialFile = initial.files[0];
    if (!initialFile) throw new Error("Missing header-only file");
    const created = await app.inject({
      method: "POST",
      url: "/api/v1/import/accounts/rows",
      headers,
      payload: {
        file: "spaceship.csv",
        fileHash: initialFile.fileHash,
        values: [
          "Row Saved",
          "row-login",
          "row@example.com",
          "Row Name",
          "row-ext",
          "row-key",
          "row-secret",
        ],
      },
    });
    expect(created.statusCode).toBe(200);
    const createdBody = created.json() as {
      saved: { action: string; accountId: string | null };
      list: ImportListView;
    };
    expect(createdBody.saved.action).toBe("created");
    const accountId = createdBody.saved.accountId;
    if (!accountId) throw new Error("Missing account id");
    const file = createdBody.list.files.find((item) => item.name === "spaceship.csv");
    if (!file) throw new Error("Missing spaceship.csv after create");
    expect(file.rows[0]).toMatchObject({ action: "unchanged" });

    const updated = await app.inject({
      method: "PATCH",
      url: "/api/v1/import/accounts/rows",
      headers,
      payload: {
        file: "spaceship.csv",
        fileHash: file.fileHash,
        row: 1,
        values: [
          "Row Saved",
          "row-login",
          "row-new@example.com",
          "Row Renamed",
          "row-ext",
          "row-key",
          "row-secret",
        ],
      },
    });
    expect(updated.statusCode).toBe(200);
    expect((updated.json() as { saved: { action: string } }).saved.action).toBe("updated");
    const accounts = await app.inject({ method: "GET", url: "/api/v1/accounts", headers });
    const account = (accounts.json().items as AccountView[]).find((item) => item.id === accountId);
    expect(account?.profile).toEqual({
      loginName: "row-login",
      email: "row-new@example.com",
      name: "Row Renamed",
      externalId: "row-ext",
    });
    expect(account?.profileSources).toEqual({
      loginName: "config",
      email: "config",
      name: "config",
      externalId: "config",
    });
  });

  it("writes profile columns on full reset import", async () => {
    writeCsv(
      "spaceship.csv",
      "label,account,email,name,account_id,api_key,api_secret\n" +
        "Fresh, fresh-login ,fresh@example.com,Fresh Studio,fresh-ext,key-f,secret-f\n",
    );
    createImportedLiveAccount(database, config, {
      provider: "spaceship",
      label: "Old Account",
      credentials: { apiKey: "old-key", apiSecret: "old-secret" },
      profile: { loginName: "old-login" },
    });
    const list = await getImportList();
    const reset = await app.inject({
      method: "POST",
      url: "/api/v1/import/accounts/reset",
      headers,
      payload: { fingerprint: list.fingerprint },
    });
    expect(reset.statusCode).toBe(200);
    const accounts = await app.inject({ method: "GET", url: "/api/v1/accounts", headers });
    const items = accounts.json().items as AccountView[];
    expect(items).toHaveLength(1);
    expect(items[0]?.label).toBe("Fresh");
    expect(items[0]?.profile).toEqual({
      loginName: "fresh-login",
      email: "fresh@example.com",
      name: "Fresh Studio",
      externalId: "fresh-ext",
    });
    expect(items[0]?.profileSources).toEqual({
      loginName: "config",
      email: "config",
      name: "config",
      externalId: "config",
    });
  });
});
