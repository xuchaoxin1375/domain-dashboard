import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createImportedLiveAccount } from "../src/accounts/live.js";
import { refreshAccountProfile } from "../src/accounts/profile-refresh.js";
import { buildApp } from "../src/app.js";
import type { AppConfig } from "../src/config.js";
import { type AppDatabase, closeDatabase, openDatabase } from "../src/db/client.js";
import { syncAccountDomains } from "../src/domains/sync.js";
import { createProvider } from "../src/providers/index.js";
import { clearOpenProviderTokenCache } from "../src/providers/openprovider/api.js";
import { getOpenProviderProfile } from "../src/providers/openprovider/profile.js";
import { getUltahostProfile, UltahostApiError } from "../src/providers/ultahost/api.js";

interface FixtureReply {
  status: number;
  body?: unknown;
  raw?: string;
  headers?: Record<string, string>;
}

interface FakeState {
  opDomains: FixtureReply;
  opResellers: FixtureReply;
  uhDomains: FixtureReply;
  uhDomainDetail: FixtureReply;
  uhProfile: FixtureReply;
  opLoginCalls: number;
  opDomainsCalls: number;
  opResellerCalls: number;
  opResellerQueries: string[];
  uhDomainCalls: number;
  uhProfileCalls: number;
}

const dir = mkdtempSync(path.join(tmpdir(), "domain-dashboard-account-profile-refresh-"));
const config: AppConfig = {
  host: "127.0.0.1",
  port: 0,
  portAuto: true,
  dataDir: dir,
  dbPath: path.join(dir, "test.sqlite"),
  sessionSecret: "test-session-secret-test-session-secret",
  masterKey: Buffer.alloc(32, 15),
  staticRoot: "",
  logger: false,
  authMode: "off",
  lanAccess: false,
  appShell: "browser",
  lifecycleControl: "off",
  mockEnabled: false,
  accountsDirectory: path.join(dir, "accounts"),
};

const opDomainItem = {
  id: 30780000,
  domain: { name: "op-example", extension: "com" },
  status: "ACT",
  type: "NEW",
  autorenew: "off",
  expiration_date: "2027-12-14 00:00:00",
  renewal_date: "2027-12-14 00:00:00",
  name_servers: [
    { seq_nr: 1, name: "ns1.example.com" },
    { seq_nr: 2, name: "ns2.example.com" },
  ],
  is_locked: true,
  is_private_whois_enabled: false,
};

const uhListItem = {
  id: 501,
  domain: "uh-example.com",
  firstpaymentamount: "11.99",
  recurringamount: "16.99",
  registrationperiod: 1,
  registrationdate: "2026-01-01",
  nextduedate: "2027-01-01",
  status: "Active",
  registrar: "gransy",
};

const uhDetail = {
  ...uhListItem,
  userid: 305767,
  orderid: 365485,
  type: "Register",
  expirydate: "2027-01-01",
  subscriptionid: "sub-secret-guid",
  additionalnotes: "private note",
  donotrenew: 0,
  idprotection: 1,
  is_premium: 0,
  registrationdate: "2026-01-01",
};

const opEnvelope = (data: unknown) => ({ code: 0, desc: "", data });

function defaultState(): FakeState {
  return {
    opDomains: {
      status: 200,
      body: opEnvelope({ results: [opDomainItem], total: 1 }),
    },
    opResellers: {
      status: 200,
      body: opEnvelope({
        id: 332115,
        email: "op-owner@example.com",
        name: { full_name: "Open Provider Owner", first_name: "Open", last_name: "Owner" },
        company_name: "OP Company",
        address: { street: "Private Street", city: "Private City" },
        phone: "+1-555-0199",
        locale: "en_US",
        settings: { currency: "USD", secret_setting: "PRIVATE-SETTING" },
        balance: 4.26,
        reserved_balance: 0,
      }),
    },
    uhDomains: {
      status: 200,
      body: {
        status: 200,
        message: "OK",
        meta: { total_records: 1, limit: 100, current_offset: 0, has_more: false },
        data: [uhListItem],
      },
    },
    uhDomainDetail: {
      status: 200,
      body: { status: 200, message: "OK", data: uhDetail },
    },
    uhProfile: {
      status: 200,
      body: {
        status: 200,
        message: "OK",
        data: {
          id: 987654,
          uuid: "uuid-private-secret",
          firstname: "Ada",
          lastname: "Lovelace",
          companyname: "Ultahost Company",
          email: "uh-owner@example.com",
          address: "2 Private Road",
          city: "Private City",
          zip: "12345",
          country: "US",
          phone: "555-0102",
          tax_id: "TAX-SECRET",
          currency: "USD",
          credit: "99.00",
        },
      },
    },
    opLoginCalls: 0,
    opDomainsCalls: 0,
    opResellerCalls: 0,
    opResellerQueries: [],
    uhDomainCalls: 0,
    uhProfileCalls: 0,
  };
}

let server: Server;
let baseUrl = "";
let state = defaultState();
let app: FastifyInstance;
let database: AppDatabase;
let headers: Record<string, string> = {};

function send(response: import("node:http").ServerResponse, reply: FixtureReply): void {
  response.statusCode = reply.status;
  for (const [key, value] of Object.entries(reply.headers ?? {})) {
    response.setHeader(key, value);
  }
  if (!response.getHeader("content-type")) response.setHeader("content-type", "application/json");
  if (reply.raw !== undefined) {
    response.end(reply.raw);
    return;
  }
  response.end(JSON.stringify(reply.body ?? {}));
}

async function accountById(id: string) {
  const response = await app.inject({ method: "GET", url: "/api/v1/accounts", headers });
  expect(response.statusCode).toBe(200);
  const account = (response.json().items as Array<Record<string, unknown>>).find(
    (item) => item.id === id,
  );
  if (!account) throw new Error(`Account ${id} missing.`);
  return account as {
    id: string;
    status: string;
    profile: Record<string, string | null>;
    profileSources: Record<string, string | null>;
    lastErrorCode: string | null;
    lastErrorMessage: string | null;
    lastErrorAt: string | null;
    lastListSyncAt: string | null;
    lastCheckedAt: string | null;
  };
}

beforeAll(async () => {
  mkdirSync(config.accountsDirectory, { recursive: true });
  server = createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    if (request.method === "POST" && url.pathname === "/op/auth/login") {
      state.opLoginCalls += 1;
      send(response, {
        status: 200,
        body: opEnvelope({ token: `op-token-${state.opLoginCalls}` }),
      });
      return;
    }
    if (request.method === "GET" && url.pathname === "/op/domains") {
      state.opDomainsCalls += 1;
      send(response, state.opDomains);
      return;
    }
    if (request.method === "GET" && url.pathname === "/op/resellers") {
      state.opResellerCalls += 1;
      state.opResellerQueries.push(url.search);
      send(response, state.opResellers);
      return;
    }
    if (url.pathname === "/uh") {
      const action = url.searchParams.get("action") ?? "";
      if (action === "get_domains") {
        state.uhDomainCalls += 1;
        send(response, state.uhDomains);
        return;
      }
      if (action === "get_profile") {
        state.uhProfileCalls += 1;
        send(response, state.uhProfile);
        return;
      }
      if (action === "get_domain") {
        send(response, state.uhDomainDetail);
        return;
      }
    }
    send(response, { status: 404, body: { status: 404, message: "Not found" } });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No test server address");
  baseUrl = `http://127.0.0.1:${address.port}`;
  process.env.OPENPROVIDER_API_BASE = `${baseUrl}/op`;
  process.env.ULTAHOST_API_BASE = `${baseUrl}/uh`;
  process.env.ULTAHOST_DETAIL_DELAY_MS = "0";
  delete process.env.ULTAHOST_PROXY;
  delete process.env.HTTPS_PROXY;
  delete process.env.https_proxy;
  delete process.env.HTTP_PROXY;
  delete process.env.http_proxy;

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
  state = defaultState();
  clearOpenProviderTokenCache();
  database.sqlite.exec("DELETE FROM domains; DELETE FROM provider_accounts;");
});

afterAll(async () => {
  delete process.env.OPENPROVIDER_API_BASE;
  delete process.env.ULTAHOST_API_BASE;
  delete process.env.ULTAHOST_DETAIL_DELAY_MS;
  await app.close();
  closeDatabase(database);
  await new Promise<void>((resolve) => server.close(() => resolve()));
  rmSync(dir, { recursive: true, force: true });
});

describe("OpenProvider profile refresh", () => {
  it("refreshes whitelist profile after connection test and sync while preserving loginName", async () => {
    const account = createImportedLiveAccount(database, config, {
      provider: "openprovider",
      label: "OP Profile",
      credentials: { apiKey: "op-user@example.com", apiSecret: "op-pass" },
      profile: { loginName: "op-login" },
    });
    const tested = await app.inject({
      method: "POST",
      url: `/api/v1/accounts/${account.id}/test`,
      headers,
      payload: {},
    });
    expect(tested.statusCode).toBe(200);
    expect(tested.json()).toMatchObject({ ok: true, status: "connected" });
    expect(state.opResellerCalls).toBe(1);
    expect(state.opResellerQueries[0]).toBe("?with_settings=true");
    expect(await accountById(account.id)).toMatchObject({
      status: "connected",
      lastErrorCode: null,
      profile: {
        loginName: "op-login",
        email: "op-owner@example.com",
        name: "Open Provider Owner",
        externalId: "332115",
      },
      profileSources: {
        loginName: "config",
        email: "api",
        name: "api",
        externalId: "api",
      },
    });
    const afterTest = await accountById(account.id);
    const serialized = JSON.stringify(afterTest);
    expect(serialized).not.toContain("Private Street");
    expect(serialized).not.toContain("555-0199");
    expect(serialized).not.toContain("PRIVATE-SETTING");
    expect(serialized).not.toContain("op-pass");

    state.opResellers = {
      status: 200,
      body: opEnvelope({
        id: "445566",
        email: "new-owner@example.com",
        name: { first_name: "Grace", last_name: "Hopper" },
      }),
    };
    const synced = await app.inject({
      method: "POST",
      url: `/api/v1/accounts/${account.id}/sync`,
      headers,
    });
    expect(synced.statusCode).toBe(200);
    expect(synced.json()).toMatchObject({
      status: "connected",
      domainCount: 1,
      profile: {
        loginName: "op-login",
        email: "new-owner@example.com",
        name: "Grace Hopper",
        externalId: "445566",
      },
    });
    expect(state.opResellerCalls).toBe(2);
  });

  it("marks fields as api even when API returns the same values as config prefill", async () => {
    const account = createImportedLiveAccount(database, config, {
      provider: "openprovider",
      label: "OP Same Values",
      credentials: { apiKey: "op-user@example.com", apiSecret: "op-pass" },
      profile: {
        loginName: "op-login",
        email: "op-owner@example.com",
        name: "Open Provider Owner",
        externalId: "332115",
      },
    });
    expect(account.profileSources).toEqual({
      loginName: "config",
      email: "config",
      name: "config",
      externalId: "config",
    });
    const tested = await app.inject({
      method: "POST",
      url: `/api/v1/accounts/${account.id}/test`,
      headers,
      payload: {},
    });
    expect(tested.statusCode).toBe(200);
    expect(tested.json()).toMatchObject({ ok: true, status: "connected" });
    const after = await accountById(account.id);
    expect(after.profile).toEqual({
      loginName: "op-login",
      email: "op-owner@example.com",
      name: "Open Provider Owner",
      externalId: "332115",
    });
    expect(after.profileSources).toEqual({
      loginName: "config",
      email: "api",
      name: "api",
      externalId: "api",
    });
  });

  it("keeps sync successful and old profile when profile refresh fails", async () => {
    const account = createImportedLiveAccount(database, config, {
      provider: "openprovider",
      label: "OP Failure",
      credentials: { apiKey: "op-user@example.com", apiSecret: "op-pass" },
      profile: {
        loginName: "op-login",
        email: "keep@example.com",
        name: "Keep Name",
        externalId: "keep-id",
      },
    });
    state.opResellers = {
      status: 500,
      body: { code: 500, desc: "profile unavailable", data: null },
    };
    const synced = await app.inject({
      method: "POST",
      url: `/api/v1/accounts/${account.id}/sync`,
      headers,
    });
    expect(synced.statusCode).toBe(200);
    expect(synced.json()).toMatchObject({
      status: "connected",
      domainCount: 1,
      profile: {
        loginName: "op-login",
        email: "keep@example.com",
        name: "Keep Name",
        externalId: "keep-id",
      },
    });
    const after = await accountById(account.id);
    expect(after.status).toBe("connected");
    expect(after.lastErrorCode).toBeNull();
    expect(after.lastErrorMessage).toBeNull();
    expect(after.lastErrorAt).toBeNull();

    state.opResellers = defaultState().opResellers;
    const retried = await app.inject({
      method: "POST",
      url: `/api/v1/accounts/${account.id}/test`,
      headers,
      payload: {},
    });
    expect(retried.statusCode).toBe(200);
    expect(retried.json()).toMatchObject({ ok: true });
    expect((await accountById(account.id)).profile).toEqual({
      loginName: "op-login",
      email: "op-owner@example.com",
      name: "Open Provider Owner",
      externalId: "332115",
    });
  });

  it("does not request profile when connection test fails or sync is cancelled", async () => {
    const account = createImportedLiveAccount(database, config, {
      provider: "openprovider",
      label: "OP Main Failure",
      credentials: { apiKey: "op-user@example.com", apiSecret: "op-pass" },
      profile: { loginName: "op-login" },
    });
    state.opDomains = {
      status: 500,
      body: { code: 500, desc: "domains unavailable", data: null },
    };
    const failed = await app.inject({
      method: "POST",
      url: `/api/v1/accounts/${account.id}/test`,
      headers,
      payload: {},
    });
    expect(failed.statusCode).toBe(200);
    expect(failed.json()).toMatchObject({ ok: false, status: "error" });
    expect(state.opResellerCalls).toBe(0);

    state.opDomains = defaultState().opDomains;
    const controller = new AbortController();
    controller.abort();
    await expect(
      syncAccountDomains(database, config, account.id, { signal: controller.signal }),
    ).rejects.toBeTruthy();
    expect(state.opResellerCalls).toBe(0);
    const after = await accountById(account.id);
    expect(after.profile).toEqual({
      loginName: "op-login",
      email: null,
      name: null,
      externalId: null,
    });
  });

  it("maps OpenProvider profile fallbacks, rejects malformed replies and redacts echoed credentials", async () => {
    const credentials = { apiKey: "op-user@example.com", apiSecret: "op-pass" };
    state.opResellers = {
      status: 200,
      body: opEnvelope({
        id: 99,
        email: " owner@example.com ",
        name: { first_name: " Grace ", last_name: " Hopper " },
        company_name: "Fallback Co",
        address: "never returned",
      }),
    };
    expect(await getOpenProviderProfile(credentials, "unit-op-1")).toEqual({
      email: "owner@example.com",
      name: "Grace Hopper",
      externalId: "99",
    });

    state.opResellers = {
      status: 200,
      body: opEnvelope({ email: "", name: { full_name: "   " }, company_name: "Fallback Co" }),
    };
    expect(await getOpenProviderProfile(credentials, "unit-op-2")).toEqual({
      email: null,
      name: "Fallback Co",
      externalId: null,
    });

    state.opResellers = { status: 200, body: opEnvelope(null) };
    await expect(getOpenProviderProfile(credentials, "unit-op-3")).rejects.toMatchObject({
      code: "PROVIDER_ERROR",
    });

    state.opResellers = {
      status: 500,
      body: { code: 500, desc: "failed op-user@example.com / op-pass", data: null },
    };
    await expect(getOpenProviderProfile(credentials, "unit-op-4")).rejects.toMatchObject({
      code: "PROVIDER_ERROR",
      message: "failed [redacted] / [redacted]",
    });
  });
});

describe("Ultahost profile refresh", () => {
  it("refreshes email and name after test/sync, preserves loginName and externalId, excludes private fields", async () => {
    const account = createImportedLiveAccount(database, config, {
      provider: "ultahost",
      label: "UH Profile",
      credentials: { apiKey: "sk_live_secret_key", apiSecret: "" },
      profile: { loginName: "uh-login", externalId: "keep-ext" },
    });
    const tested = await app.inject({
      method: "POST",
      url: `/api/v1/accounts/${account.id}/test`,
      headers,
      payload: {},
    });
    expect(tested.statusCode).toBe(200);
    expect(tested.json()).toMatchObject({ ok: true });
    expect(state.uhProfileCalls).toBe(1);
    const afterTest = await accountById(account.id);
    expect(afterTest.profile).toEqual({
      loginName: "uh-login",
      email: "uh-owner@example.com",
      name: "Ada Lovelace",
      externalId: "keep-ext",
    });
    expect(afterTest.profileSources).toEqual({
      loginName: "config",
      email: "api",
      name: "api",
      externalId: "config",
    });
    const serialized = JSON.stringify(afterTest);
    for (const secret of [
      "uuid-private-secret",
      "TAX-SECRET",
      "2 Private Road",
      "Ultahost Company",
      "555-0102",
      "987654",
      "sk_live_secret_key",
    ]) {
      expect(serialized).not.toContain(secret);
    }

    state.uhProfile = {
      status: 200,
      body: {
        status: 200,
        message: "OK",
        data: {
          firstname: "",
          lastname: "",
          companyname: "Fallback LLC",
          email: "new-uh@example.com",
        },
      },
    };
    const synced = await app.inject({
      method: "POST",
      url: `/api/v1/accounts/${account.id}/sync`,
      headers,
    });
    expect(synced.statusCode).toBe(200);
    expect(synced.json()).toMatchObject({
      status: "connected",
      domainCount: 1,
      profile: {
        loginName: "uh-login",
        email: "new-uh@example.com",
        name: "Fallback LLC",
        externalId: "keep-ext",
      },
    });
    expect(state.uhProfileCalls).toBe(2);
  });

  it("keeps old profile when profile endpoint is rate limited or malformed and skips on main failure", async () => {
    const account = createImportedLiveAccount(database, config, {
      provider: "ultahost",
      label: "UH Failure",
      credentials: { apiKey: "sk_live_secret_key", apiSecret: "" },
      profile: {
        loginName: "uh-login",
        email: "keep@example.com",
        name: "Keep Name",
        externalId: null,
      },
    });
    state.uhProfile = {
      status: 429,
      body: { status: 429, message: "rate limited", data: null },
    };
    const tested = await app.inject({
      method: "POST",
      url: `/api/v1/accounts/${account.id}/test`,
      headers,
      payload: {},
    });
    expect(tested.statusCode).toBe(200);
    expect(tested.json()).toMatchObject({ ok: true, status: "connected" });
    expect(state.uhProfileCalls).toBe(1);
    expect(await accountById(account.id)).toMatchObject({
      status: "connected",
      lastErrorCode: null,
      profile: {
        loginName: "uh-login",
        email: "keep@example.com",
        name: "Keep Name",
        externalId: null,
      },
      profileSources: {
        loginName: "config",
        email: "config",
        name: "config",
        externalId: null,
      },
    });

    state.uhProfile = {
      status: 200,
      raw: '{"status":200,"data":',
      headers: { "content-type": "application/json" },
    };
    const synced = await app.inject({
      method: "POST",
      url: `/api/v1/accounts/${account.id}/sync`,
      headers,
    });
    expect(synced.statusCode).toBe(200);
    expect(state.uhProfileCalls).toBe(2);
    expect((await accountById(account.id)).profile).toEqual({
      loginName: "uh-login",
      email: "keep@example.com",
      name: "Keep Name",
      externalId: null,
    });

    const profileCallsBeforeFailure = state.uhProfileCalls;
    state.uhProfile = defaultState().uhProfile;
    state.uhDomains = {
      status: 503,
      body: { status: 503, message: "unavailable", data: null },
    };
    const failed = await app.inject({
      method: "POST",
      url: `/api/v1/accounts/${account.id}/sync`,
      headers,
    });
    expect(failed.statusCode).toBe(502);
    expect(state.uhProfileCalls).toBe(profileCallsBeforeFailure);
    const afterFailure = await accountById(account.id);
    expect(afterFailure.status).toBe("error");
    expect(afterFailure.profile).toEqual({
      loginName: "uh-login",
      email: "keep@example.com",
      name: "Keep Name",
      externalId: null,
    });
  });

  it("maps company fallback, HTML challenge and missing data as provider errors", async () => {
    const credentials = { apiKey: "sk_live_secret_key", apiSecret: "" };
    state.uhProfile = {
      status: 200,
      body: {
        status: 200,
        data: {
          email: "  owner@example.com  ",
          firstname: " ",
          lastname: "",
          companyname: " Acme ",
        },
      },
    };
    expect(await getUltahostProfile(credentials)).toEqual({
      email: "owner@example.com",
      name: "Acme",
    });

    state.uhProfile = { status: 200, body: { status: 200, data: null } };
    await expect(getUltahostProfile(credentials)).rejects.toMatchObject({
      code: "PROVIDER_ERROR",
    });

    state.uhProfile = {
      status: 403,
      headers: { "content-type": "text/html; charset=UTF-8", "cf-mitigated": "challenge" },
      raw: "<!DOCTYPE html><html><head><title>Just a moment...</title></head></html>",
    };
    await expect(getUltahostProfile(credentials)).rejects.toBeInstanceOf(UltahostApiError);
    await expect(getUltahostProfile(credentials)).rejects.toMatchObject({
      code: "PROVIDER_EGRESS_BLOCKED",
    });
  });

  it("does not refresh profile for providers without profile capability", async () => {
    const account = createImportedLiveAccount(database, config, {
      provider: "spaceship",
      label: "No Profile Capability",
      credentials: { apiKey: "space-key", apiSecret: "space-secret" },
    });
    const adapter = createProvider("spaceship", "live");
    const refreshed = await refreshAccountProfile({
      database,
      accountId: account.id,
      provider: "spaceship",
      adapter,
      ctx: {
        accountId: account.id,
        provider: "spaceship",
        credentials: { apiKey: "space-key", apiSecret: "space-secret" },
        now: new Date(),
      },
    });
    expect(refreshed).toBe(false);
    expect(state.opResellerCalls).toBe(0);
    expect(state.uhProfileCalls).toBe(0);
  });
});
