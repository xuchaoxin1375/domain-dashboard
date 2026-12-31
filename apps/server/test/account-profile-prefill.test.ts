import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createImportedLiveAccount } from "../src/accounts/live.js";
import { buildApp } from "../src/app.js";
import type { AppConfig } from "../src/config.js";
import { type AppDatabase, closeDatabase, openDatabase } from "../src/db/client.js";
import { domains } from "../src/db/schema.js";
import { createMockAccount } from "../src/services/seed.js";

const dir = mkdtempSync(path.join(tmpdir(), "domain-dashboard-account-prefill-"));
const accountsDirectory = path.join(dir, "accounts");
const config: AppConfig = {
  host: "127.0.0.1",
  port: 0,
  portAuto: true,
  dataDir: dir,
  dbPath: path.join(dir, "test.sqlite"),
  sessionSecret: "test-session-secret-test-session-secret",
  masterKey: Buffer.alloc(32, 21),
  staticRoot: "",
  logger: false,
  authMode: "off",
  lanAccess: false,
  appShell: "browser",
  lifecycleControl: "off",
  mockEnabled: false,
  accountsDirectory,
};

interface AccountView {
  id: string;
  provider: string;
  kind: string;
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

async function listAccounts(): Promise<AccountView[]> {
  const response = await app.inject({ method: "GET", url: "/api/v1/accounts", headers });
  expect(response.statusCode).toBe(200);
  return response.json().items as AccountView[];
}

async function accountById(id: string): Promise<AccountView> {
  const found = (await listAccounts()).find((item) => item.id === id);
  if (!found) throw new Error(`Account ${id} not found.`);
  return found;
}

function rawAccount(id: string): Record<string, unknown> {
  const row = database.sqlite.prepare("SELECT * FROM provider_accounts WHERE id = ?").get(id) as
    | Record<string, unknown>
    | undefined;
  if (!row) throw new Error(`Account ${id} not found.`);
  return row;
}

async function setPrefill(enabled: boolean): Promise<void> {
  const response = await app.inject({
    method: "PATCH",
    url: "/api/v1/settings",
    headers,
    payload: { accounts: { prefillMissingProfileFromConfig: enabled } },
  });
  expect(response.statusCode).toBe(200);
  expect(response.json().accounts.prefillMissingProfileFromConfig).toBe(enabled);
}

function insertDomain(accountId: string): void {
  database.db
    .insert(domains)
    .values({
      id: "prefill-domain",
      accountId,
      providerId: "spaceship",
      name: "prefill-domain.example",
      unicodeName: null,
      tld: "example",
      statusRaw: "registered",
      statusNorm: "active",
      lifecycle: "registered",
      expiresAt: new Date("2027-12-15T00:00:00.000Z"),
      renewalAt: null,
      autoRenew: true,
      locked: true,
      privacy: true,
      nameserversJson: "[]",
      flagsJson: "{}",
      rawJson: "{}",
      lastSyncedAt: new Date("2026-12-23T00:00:00.000Z"),
      detailSyncedAt: new Date("2026-12-23T00:00:00.000Z"),
    })
    .run();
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
  database.sqlite.exec(
    "DELETE FROM domains; DELETE FROM provider_accounts; DELETE FROM settings WHERE key = 'accounts.prefillMissingProfileFromConfig';",
  );
});

afterAll(async () => {
  await app.close();
  closeDatabase(database);
  rmSync(dir, { recursive: true, force: true });
});

describe("account profile config prefill", () => {
  it("fills only missing whitelist fields from matching config rows and preserves account state", async () => {
    const alpha = createImportedLiveAccount(database, config, {
      provider: "spaceship",
      label: "Alpha",
      credentials: { apiKey: "key-a", apiSecret: "secret-a" },
      profile: { loginName: "dezhe" },
    });
    const beta = createImportedLiveAccount(database, config, {
      provider: "spaceship",
      label: "Beta",
      credentials: { apiKey: "key-b", apiSecret: "secret-b" },
    });
    const namesilo = createImportedLiveAccount(database, config, {
      provider: "namesilo",
      label: "ns1",
      credentials: { apiKey: "ns-key", apiSecret: "" },
      profile: { loginName: "ns1@example.com" },
    });
    database.sqlite
      .prepare(
        `UPDATE provider_accounts SET
          status = 'error',
          last_error_code = 'PROVIDER_AUTH',
          last_error_message = 'auth failed',
          last_error_at = ?,
          last_checked_at = ?,
          last_list_sync_at = ?,
          domain_inventory_json = '["keep.example"]'
        WHERE id = ?`,
      )
      .run(
        "2026-12-20T00:00:00.000Z",
        "2026-12-20T00:30:00.000Z",
        "2026-12-20T01:00:00.000Z",
        alpha.id,
      );
    const csv =
      "label,account,email,email_password,name,account_id,password,address,phone,api_key,api_secret\n" +
      "Alpha, dezhe ,owner@example.com,mail-secret,Example Studio,ext-001,login-secret,1 Road,12345,key-a,secret-a\n";
    writeCsv("spaceship.csv", csv);
    writeCsv("namesilo.csv", "account,password,api_key\nns1@example.com,login-secret,ns-key\n");
    const before = rawAccount(alpha.id);
    const spaceshipCsvBefore = readFileSync(path.join(accountsDirectory, "spaceship.csv"), "utf8");

    const response = await app.inject({ method: "GET", url: "/api/v1/accounts", headers });
    expect(response.statusCode).toBe(200);
    const items = response.json().items as AccountView[];
    const alphaAfter = items.find((item) => item.id === alpha.id);
    expect(alphaAfter?.profile).toEqual({
      loginName: "dezhe",
      email: "owner@example.com",
      name: "Example Studio",
      externalId: "ext-001",
    });
    expect(alphaAfter?.profileSources).toEqual({
      loginName: "config",
      email: "config",
      name: "config",
      externalId: "config",
    });
    const betaAfter = items.find((item) => item.id === beta.id);
    expect(betaAfter?.profile).toEqual({
      loginName: null,
      email: null,
      name: null,
      externalId: null,
    });
    const namesiloAfter = items.find((item) => item.id === namesilo.id);
    expect(namesiloAfter?.profile).toEqual({
      loginName: "ns1@example.com",
      email: null,
      name: null,
      externalId: null,
    });
    expect(namesiloAfter?.profileSources).toEqual({
      loginName: "config",
      email: null,
      name: null,
      externalId: null,
    });

    const after = rawAccount(alpha.id);
    for (const column of [
      "status",
      "last_error_code",
      "last_error_message",
      "last_error_at",
      "last_checked_at",
      "last_list_sync_at",
      "domain_inventory_json",
      "credentials_ciphertext",
      "label",
    ]) {
      expect(after[column]).toEqual(before[column]);
    }
    expect(after.updated_at).not.toEqual(before.updated_at);
    expect(readFileSync(path.join(accountsDirectory, "spaceship.csv"), "utf8")).toBe(
      spaceshipCsvBefore,
    );
    const serialized = JSON.stringify(response.json());
    for (const secret of [
      "mail-secret",
      "login-secret",
      "1 Road",
      "12345",
      "key-a",
      "secret-a",
      "ns-key",
      "credentialsCiphertext",
    ]) {
      expect(serialized).not.toContain(secret);
    }

    const updatedAt = alphaAfter?.updatedAt;
    const second = await listAccounts();
    expect(second.find((item) => item.id === alpha.id)?.updatedAt).toBe(updatedAt);
  });

  it("keeps non-null profile values and their sources while filling only missing fields", async () => {
    const account = createImportedLiveAccount(database, config, {
      provider: "spaceship",
      label: "Alpha",
      credentials: { apiKey: "key-a", apiSecret: "secret-a" },
      profile: { email: "api@example.com" },
    });
    database.sqlite
      .prepare(
        "UPDATE provider_accounts SET profile_email_source = 'api', login_name = 'legacy-login' WHERE id = ?",
      )
      .run(account.id);
    writeCsv(
      "spaceship.csv",
      "label,account,email,name,api_key,api_secret\n" +
        "Alpha,legacy-login,csv@example.com,CSV Name,key-a,secret-a\n",
    );

    const after = await accountById(account.id);
    expect(after.profile).toEqual({
      loginName: "legacy-login",
      email: "api@example.com",
      name: "CSV Name",
      externalId: null,
    });
    expect(after.profileSources).toEqual({
      loginName: null,
      email: "api",
      name: "config",
      externalId: null,
    });
  });

  it("stops reading config when disabled, keeps persisted values, and prefills again when enabled", async () => {
    const account = createImportedLiveAccount(database, config, {
      provider: "spaceship",
      label: "dezhe",
      credentials: { apiKey: "key-a", apiSecret: "secret-a" },
    });
    insertDomain(account.id);
    writeCsv(
      "spaceship.csv",
      "label,account,email,email_password,name,api_key,api_secret\n" +
        "Alpha,dezhe,owner@example.com,mail-secret,Example Studio,key-a,secret-a\n",
    );

    await setPrefill(false);
    const disabled = await accountById(account.id);
    expect(disabled.profile).toEqual({
      loginName: null,
      email: null,
      name: null,
      externalId: null,
    });
    expect(disabled.profileSources).toEqual({
      loginName: null,
      email: null,
      name: null,
      externalId: null,
    });
    const accountCsv = await app.inject({
      method: "GET",
      url: "/api/v1/export/accounts.csv",
      headers,
    });
    expect(accountCsv.statusCode).toBe(200);
    expect(accountCsv.body).not.toContain("owner@example.com");
    const domainCsv = await app.inject({
      method: "GET",
      url: "/api/v1/export/domains.csv",
      headers,
    });
    expect(domainCsv.statusCode).toBe(200);
    expect(domainCsv.body).not.toContain("owner@example.com");
    expect(rawAccount(account.id).login_name).toBeNull();

    await setPrefill(true);
    const enabled = await accountById(account.id);
    expect(enabled.profile).toEqual({
      loginName: "dezhe",
      email: "owner@example.com",
      name: "Example Studio",
      externalId: null,
    });
    expect(enabled.profileSources).toEqual({
      loginName: "config",
      email: "config",
      name: "config",
      externalId: null,
    });

    await setPrefill(false);
    const kept = await accountById(account.id);
    expect(kept.profile).toEqual(enabled.profile);
    expect(kept.profileSources).toEqual(enabled.profileSources);
  });

  it("prefills before account and domain exports without visiting the account list first", async () => {
    const account = createImportedLiveAccount(database, config, {
      provider: "spaceship",
      label: "Alpha",
      credentials: { apiKey: "key-a", apiSecret: "secret-a" },
      profile: { loginName: "dezhe" },
    });
    insertDomain(account.id);
    writeCsv(
      "spaceship.csv",
      "label,account,email,name,account_id,api_key,api_secret\n" +
        "Alpha,dezhe,owner@example.com,Example Studio,ext-001,key-a,secret-a\n",
    );

    const domainCsv = await app.inject({
      method: "GET",
      url: "/api/v1/export/domains.csv",
      headers,
    });
    expect(domainCsv.statusCode).toBe(200);
    expect(domainCsv.body).toContain(
      "prefill-domain.example,,spaceship,Alpha,dezhe,owner@example.com,Example Studio,ext-001",
    );
    const afterDomainExport = await accountById(account.id);
    expect(afterDomainExport.profile).toEqual({
      loginName: "dezhe",
      email: "owner@example.com",
      name: "Example Studio",
      externalId: "ext-001",
    });
    expect(afterDomainExport.profileSources).toEqual({
      loginName: "config",
      email: "config",
      name: "config",
      externalId: "config",
    });

    const second = createImportedLiveAccount(database, config, {
      provider: "namesilo",
      label: "ns2",
      credentials: { apiKey: "ns-key-2", apiSecret: "" },
      profile: { loginName: "ns2@example.com" },
    });
    writeCsv("namesilo.csv", "account,password,api_key\nns2@example.com,pass,ns-key-2\n");
    const accountCsv = await app.inject({
      method: "GET",
      url: "/api/v1/export/accounts.csv",
      headers,
    });
    expect(accountCsv.statusCode).toBe(200);
    const lines = accountCsv.body.replace(/^\uFEFF/, "").split(/\r?\n/);
    expect(lines[0]?.split(",")[0]).toBe("id");
    expect(lines.find((line) => line.includes(second.id))).toContain(",ns2,ns2@example.com,,,");
    expect((await accountById(second.id)).profileSources.loginName).toBe("config");
  });

  it("degrades safely on missing or invalid config and never prefills mock accounts", async () => {
    const live = createImportedLiveAccount(database, config, {
      provider: "spaceship",
      label: "dezhe",
      credentials: { apiKey: "key-a", apiSecret: "secret-a" },
    });
    const mock = createMockAccount(database, {
      provider: "spaceship",
      label: "MockAlpha",
      masterKey: config.masterKey,
      credentials: { apiKey: "mock-key", apiSecret: "mock-secret" },
    });
    writeCsv(
      "spaceship.csv",
      "label,account,email,name,api_key,api_secret\n" +
        "Alpha,dezhe,owner@example.com,Example Studio,key-a,secret-a\n" +
        "MockAlpha,mock-login,mock@example.com,Mock Studio,mock-key,mock-secret\n",
    );

    rmSync(accountsDirectory, { recursive: true, force: true });
    const missing = await app.inject({ method: "GET", url: "/api/v1/accounts", headers });
    expect(missing.statusCode).toBe(200);
    expect(rawAccount(live.id).login_name).toBeNull();
    expect(rawAccount(live.id).last_error_code).toBeNull();

    mkdirSync(accountsDirectory, { recursive: true });
    writeCsv("unknown.csv", "foo,bar\n1,2\n");
    const invalidOnly = await app.inject({ method: "GET", url: "/api/v1/accounts", headers });
    expect(invalidOnly.statusCode).toBe(200);
    expect(rawAccount(live.id).login_name).toBeNull();

    writeCsv(
      "spaceship.csv",
      "label,account,email,name,api_key,api_secret\n" +
        "Alpha,dezhe,owner@example.com,Example Studio,key-a,secret-a\n" +
        "MockAlpha,mock-login,mock@example.com,Mock Studio,mock-key,mock-secret\n",
    );
    const prefilled = await app.inject({ method: "GET", url: "/api/v1/accounts", headers });
    expect(prefilled.statusCode).toBe(200);
    expect(rawAccount(live.id).login_name).toBe("dezhe");
    expect(rawAccount(mock.id).login_name).toBeNull();
    const mockView = (prefilled.json().items as AccountView[]).find((item) => item.id === mock.id);
    expect(mockView?.profile).toEqual({
      loginName: null,
      email: null,
      name: null,
      externalId: null,
    });
  });
});
