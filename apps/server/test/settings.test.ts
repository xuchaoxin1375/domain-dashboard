import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import type { AppConfig } from "../src/config.js";
import { closeDatabase, openDatabase } from "../src/db/client.js";
import { getSetting, setSetting } from "../src/db/settings.js";

const dir = mkdtempSync(path.join(tmpdir(), "domain-dashboard-settings-"));
const customDirectory = path.join(dir, "custom_accounts");
const config: AppConfig = {
  host: "127.0.0.1",
  port: 0,
  portAuto: true,
  dataDir: dir,
  dbPath: path.join(dir, "test.sqlite"),
  sessionSecret: "test-session-secret-test-session-secret",
  masterKey: Buffer.alloc(32, 7),
  staticRoot: "",
  logger: false,
  authMode: "password",
  lanAccess: false,
  appShell: "browser",
  lifecycleControl: "off",
  mockEnabled: false,
  accountsDirectory: path.join(dir, "domain_accounts"),
};

let app: FastifyInstance;
let cookie = "";
let csrf = "";

function readHeaders(): Record<string, string> {
  return { cookie };
}

function writeHeaders(): Record<string, string> {
  return { cookie, "x-csrf-token": csrf };
}

async function authenticate(target: FastifyInstance): Promise<void> {
  const login = await target.inject({
    method: "POST",
    url: "/api/v1/auth/login",
    payload: { password: "test-password-123" },
  });
  expect(login.statusCode).toBe(200);
  csrf = (login.json() as { csrfToken: string }).csrfToken;
  const session = login.cookies.find((item) => item.name === "dd_session");
  expect(session?.value).toBeTruthy();
  cookie = `dd_session=${session?.value ?? ""}`;
}

beforeAll(async () => {
  mkdirSync(config.accountsDirectory, { recursive: true });
  mkdirSync(customDirectory, { recursive: true });
  app = await buildApp({ config, seed: false, staticRoot: null });
  const setup = await app.inject({
    method: "POST",
    url: "/api/v1/auth/setup",
    payload: { password: "test-password-123" },
  });
  expect(setup.statusCode).toBe(201);
  csrf = (setup.json() as { csrfToken: string }).csrfToken;
  const session = setup.cookies.find((item) => item.name === "dd_session");
  cookie = `dd_session=${session?.value ?? ""}`;
});

afterAll(async () => {
  await app.close();
  rmSync(dir, { recursive: true, force: true });
});

describe("settings API", () => {
  it("requires authentication and CSRF for settings access", async () => {
    const anonymous = await app.inject({ method: "GET", url: "/api/v1/settings" });
    expect(anonymous.statusCode).toBe(401);
    const noCsrf = await app.inject({
      method: "PATCH",
      url: "/api/v1/settings",
      headers: readHeaders(),
      payload: { sync: { skipFreshMinutes: 30 } },
    });
    expect(noCsrf.statusCode).toBe(403);
    expect(noCsrf.json().error.code).toBe("CSRF_INVALID");
  });

  it("returns defaults, validates updates and persists them across restarts", async () => {
    const initial = await app.inject({
      method: "GET",
      url: "/api/v1/settings",
      headers: readHeaders(),
    });
    expect(initial.statusCode).toBe(200);
    expect(initial.json()).toEqual({
      sync: { skipFreshMinutes: 0 },
      domains: { ignoreAuthFailedAccounts: true },
      lists: { defaultPageSize: 50 },
      whois: { concurrency: 2 },
      accounts: { directory: config.accountsDirectory, prefillMissingProfileFromConfig: true },
    });

    for (const payload of [
      { sync: { skipFreshMinutes: -1 } },
      { sync: { skipFreshMinutes: 1441 } },
      { sync: { skipFreshMinutes: 1.5 } },
      { sync: { skipFreshMinutes: "60" } },
      { sync: {} },
      { domains: {} },
      { domains: { ignoreAuthFailedAccounts: "true" } },
      { domains: { ignoreAuthFailedAccounts: 1 } },
      { lists: {} },
      { lists: { defaultPageSize: 1 } },
      { lists: { defaultPageSize: 25 } },
      { lists: { defaultPageSize: 200 } },
      { lists: { defaultPageSize: 50.5 } },
      { lists: { defaultPageSize: "50" } },
      { whois: {} },
      { whois: { concurrency: 0 } },
      { whois: { concurrency: 33 } },
      { whois: { concurrency: 1.5 } },
      { whois: { concurrency: "4" } },
      { whois: { concurrency: 4, extra: true } },
      { accounts: {} },
      { accounts: { directory: "" } },
      { accounts: { directory: "x".repeat(4097) } },
      { accounts: { directory: 123 } },
      { accounts: { prefillMissingProfileFromConfig: "false" } },
      { accounts: { prefillMissingProfileFromConfig: 1 } },
      {},
      { sync: { skipFreshMinutes: 60, extra: true } },
      { domains: { ignoreAuthFailedAccounts: true, extra: true } },
      { lists: { defaultPageSize: 50, extra: true } },
      { accounts: { directory: customDirectory, extra: true } },
      { sync: { skipFreshMinutes: 60 }, auth: { password_hash: "x" } },
    ]) {
      const invalid = await app.inject({
        method: "PATCH",
        url: "/api/v1/settings",
        headers: writeHeaders(),
        payload,
      });
      expect(invalid.statusCode).toBe(400);
      expect(invalid.json().error.code).toBe("VALIDATION_ERROR");
    }
    const unchanged = await app.inject({
      method: "GET",
      url: "/api/v1/settings",
      headers: readHeaders(),
    });
    expect(unchanged.json()).toEqual({
      sync: { skipFreshMinutes: 0 },
      domains: { ignoreAuthFailedAccounts: true },
      lists: { defaultPageSize: 50 },
      whois: { concurrency: 2 },
      accounts: { directory: config.accountsDirectory, prefillMissingProfileFromConfig: true },
    });

    const updated = await app.inject({
      method: "PATCH",
      url: "/api/v1/settings",
      headers: writeHeaders(),
      payload: { sync: { skipFreshMinutes: 60 } },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toEqual({
      sync: { skipFreshMinutes: 60 },
      domains: { ignoreAuthFailedAccounts: true },
      lists: { defaultPageSize: 50 },
      whois: { concurrency: 2 },
      accounts: { directory: config.accountsDirectory, prefillMissingProfileFromConfig: true },
    });

    const domainScopeUpdated = await app.inject({
      method: "PATCH",
      url: "/api/v1/settings",
      headers: writeHeaders(),
      payload: { domains: { ignoreAuthFailedAccounts: false } },
    });
    expect(domainScopeUpdated.statusCode).toBe(200);
    expect(domainScopeUpdated.json()).toEqual({
      sync: { skipFreshMinutes: 60 },
      domains: { ignoreAuthFailedAccounts: false },
      lists: { defaultPageSize: 50 },
      whois: { concurrency: 2 },
      accounts: { directory: config.accountsDirectory, prefillMissingProfileFromConfig: true },
    });

    const listsUpdated = await app.inject({
      method: "PATCH",
      url: "/api/v1/settings",
      headers: writeHeaders(),
      payload: { lists: { defaultPageSize: 20 } },
    });
    expect(listsUpdated.statusCode).toBe(200);
    expect(listsUpdated.json()).toEqual({
      sync: { skipFreshMinutes: 60 },
      domains: { ignoreAuthFailedAccounts: false },
      lists: { defaultPageSize: 20 },
      whois: { concurrency: 2 },
      accounts: { directory: config.accountsDirectory, prefillMissingProfileFromConfig: true },
    });

    const whoisUpdated = await app.inject({
      method: "PATCH",
      url: "/api/v1/settings",
      headers: writeHeaders(),
      payload: { whois: { concurrency: 5 } },
    });
    expect(whoisUpdated.statusCode).toBe(200);
    expect(whoisUpdated.json()).toEqual({
      sync: { skipFreshMinutes: 60 },
      domains: { ignoreAuthFailedAccounts: false },
      lists: { defaultPageSize: 20 },
      whois: { concurrency: 5 },
      accounts: { directory: config.accountsDirectory, prefillMissingProfileFromConfig: true },
    });

    const accountsUpdated = await app.inject({
      method: "PATCH",
      url: "/api/v1/settings",
      headers: writeHeaders(),
      payload: { accounts: { directory: customDirectory } },
    });
    expect(accountsUpdated.statusCode).toBe(200);
    expect(accountsUpdated.json()).toEqual({
      sync: { skipFreshMinutes: 60 },
      domains: { ignoreAuthFailedAccounts: false },
      lists: { defaultPageSize: 20 },
      whois: { concurrency: 5 },
      accounts: { directory: path.resolve(customDirectory), prefillMissingProfileFromConfig: true },
    });

    const prefillOff = await app.inject({
      method: "PATCH",
      url: "/api/v1/settings",
      headers: writeHeaders(),
      payload: { accounts: { prefillMissingProfileFromConfig: false } },
    });
    expect(prefillOff.statusCode).toBe(200);
    expect(prefillOff.json().accounts).toEqual({
      directory: path.resolve(customDirectory),
      prefillMissingProfileFromConfig: false,
    });
    const prefillOn = await app.inject({
      method: "PATCH",
      url: "/api/v1/settings",
      headers: writeHeaders(),
      payload: { accounts: { prefillMissingProfileFromConfig: true } },
    });
    expect(prefillOn.statusCode).toBe(200);
    expect(prefillOn.json().accounts.prefillMissingProfileFromConfig).toBe(true);

    const invalidDirectory = await app.inject({
      method: "PATCH",
      url: "/api/v1/settings",
      headers: writeHeaders(),
      payload: { accounts: { directory: path.join(dir, "missing-accounts") } },
    });
    expect(invalidDirectory.statusCode).toBe(404);
    expect(invalidDirectory.json().error.code).toBe("CONFIG_NOT_FOUND");

    const saved = await app.inject({
      method: "GET",
      url: "/api/v1/settings",
      headers: readHeaders(),
    });
    expect(saved.json()).toEqual({
      sync: { skipFreshMinutes: 60 },
      domains: { ignoreAuthFailedAccounts: false },
      lists: { defaultPageSize: 20 },
      whois: { concurrency: 5 },
      accounts: { directory: path.resolve(customDirectory), prefillMissingProfileFromConfig: true },
    });

    await app.close();
    const database = openDatabase(config.dbPath);
    expect(getSetting(database, "sync.skipFreshMinutes")).toBe("60");
    expect(getSetting(database, "domains.ignoreAuthFailedAccounts")).toBe("false");
    expect(getSetting(database, "lists.defaultPageSize")).toBe("20");
    expect(getSetting(database, "whois.concurrency")).toBe("5");
    expect(getSetting(database, "accounts.directory")).toBe(path.resolve(customDirectory));
    closeDatabase(database);

    app = await buildApp({ config, seed: false, staticRoot: null });
    await authenticate(app);
    const afterRestart = await app.inject({
      method: "GET",
      url: "/api/v1/settings",
      headers: readHeaders(),
    });
    expect(afterRestart.statusCode).toBe(200);
    expect(afterRestart.json()).toEqual({
      sync: { skipFreshMinutes: 60 },
      domains: { ignoreAuthFailedAccounts: false },
      lists: { defaultPageSize: 20 },
      whois: { concurrency: 5 },
      accounts: { directory: path.resolve(customDirectory), prefillMissingProfileFromConfig: true },
    });
  });

  it("falls back to defaults when stored values are corrupted and overwrites on save", async () => {
    await app.close();
    const database = openDatabase(config.dbPath);
    setSetting(database, "sync.skipFreshMinutes", "not-a-number");
    setSetting(database, "domains.ignoreAuthFailedAccounts", "not-a-boolean");
    setSetting(database, "lists.defaultPageSize", "25");
    setSetting(database, "whois.concurrency", "99");
    setSetting(database, "accounts.directory", "");
    setSetting(database, "accounts.prefillMissingProfileFromConfig", "not-a-boolean");
    closeDatabase(database);

    app = await buildApp({ config, seed: false, staticRoot: null });
    await authenticate(app);
    const corrupted = await app.inject({
      method: "GET",
      url: "/api/v1/settings",
      headers: readHeaders(),
    });
    expect(corrupted.statusCode).toBe(200);
    expect(corrupted.json()).toEqual({
      sync: { skipFreshMinutes: 0 },
      domains: { ignoreAuthFailedAccounts: true },
      lists: { defaultPageSize: 50 },
      whois: { concurrency: 2 },
      accounts: { directory: config.accountsDirectory, prefillMissingProfileFromConfig: true },
    });
    const prefillRepaired = await app.inject({
      method: "PATCH",
      url: "/api/v1/settings",
      headers: writeHeaders(),
      payload: { accounts: { prefillMissingProfileFromConfig: false } },
    });
    expect(prefillRepaired.statusCode).toBe(200);
    expect(prefillRepaired.json().accounts.prefillMissingProfileFromConfig).toBe(false);

    const repaired = await app.inject({
      method: "PATCH",
      url: "/api/v1/settings",
      headers: writeHeaders(),
      payload: {
        sync: { skipFreshMinutes: 30 },
        domains: { ignoreAuthFailedAccounts: false },
        lists: { defaultPageSize: 100 },
        whois: { concurrency: 32 },
        accounts: { directory: config.accountsDirectory, prefillMissingProfileFromConfig: true },
      },
    });
    expect(repaired.statusCode).toBe(200);
    expect(repaired.json()).toEqual({
      sync: { skipFreshMinutes: 30 },
      domains: { ignoreAuthFailedAccounts: false },
      lists: { defaultPageSize: 100 },
      whois: { concurrency: 32 },
      accounts: { directory: config.accountsDirectory, prefillMissingProfileFromConfig: true },
    });
  });
});
