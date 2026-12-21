import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  MOCK_CAPABILITIES,
  OPENPROVIDER_CAPABILITIES,
  SPACESHIP_CAPABILITIES,
} from "@domain-dashboard/shared";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import type { AppConfig } from "../src/config.js";
import { type AppDatabase, closeDatabase, openDatabase } from "../src/db/client.js";
import { domains, providerAccounts } from "../src/db/schema.js";
import { recoverInterruptedOperations } from "../src/nameservers/service.js";
import { clearOpenProviderTokenCache } from "../src/providers/openprovider/api.js";
import { encryptCredentials } from "../src/security/credentials.js";

const dir = mkdtempSync(path.join(tmpdir(), "domain-dashboard-dnssec-"));
const config: AppConfig = {
  host: "127.0.0.1",
  port: 0,
  portAuto: true,
  dataDir: dir,
  dbPath: path.join(dir, "test.sqlite"),
  sessionSecret: "test-session-secret-test-session-secret",
  masterKey: Buffer.alloc(32, 11),
  staticRoot: "",
  logger: false,
  authMode: "password",
  lanAccess: false,
  appShell: "browser",
  lifecycleControl: "off",
  mockEnabled: true,
  accountsDirectory: path.join(dir, "accounts"),
};

interface FixtureDomain {
  id: number;
  domain: { name: string; extension: string };
  status: string;
  type: string;
  autorenew: string;
  creation_date: string;
  expiration_date: string;
  renewal_date: string;
  name_servers: Array<{ seq_nr: number; name: string }>;
  is_locked: boolean;
  is_private_whois_enabled: boolean;
  is_dnssec_enabled: boolean;
  dnssec: string;
  dnssec_keys: Array<{
    protocol: number;
    flags: number;
    alg: number;
    pub_key: string;
    readonly: number;
  }>;
  auth_code: string;
  [key: string]: unknown;
}

function fixtureDomain(id: number, name: string, enabled: boolean): FixtureDomain {
  return {
    id,
    domain: { name, extension: "com" },
    status: "ACT",
    type: "NEW",
    autorenew: "off",
    creation_date: "2025-12-14 00:00:00",
    expiration_date: "2027-12-14 00:00:00",
    renewal_date: "2027-12-14 00:00:00",
    name_servers: [
      { seq_nr: 1, name: "ns1.old.example" },
      { seq_nr: 2, name: "ns2.old.example" },
    ],
    is_locked: true,
    is_private_whois_enabled: false,
    is_dnssec_enabled: enabled,
    dnssec: enabled ? "signedDelegation" : "unsigned",
    dnssec_keys: enabled
      ? [{ protocol: 3, flags: 257, alg: 8, pub_key: "PUBLIC-KEY-VALUE", readonly: 1 }]
      : [],
    auth_code: "SECRET-AUTH-CODE",
  };
}

function initialFixtureDomains(): Map<number, FixtureDomain> {
  return new Map<number, FixtureDomain>([
    [101, fixtureDomain(101, "enabled", true)],
    [102, fixtureDomain(102, "off", false)],
    [103, fixtureDomain(103, "readonly", true)],
    [104, fixtureDomain(104, "stale", false)],
    [105, fixtureDomain(105, "mock", true)],
    [201, fixtureDomain(201, "spaceship", false)],
  ]);
}

let server: Server;
let app: FastifyInstance;
let database: AppDatabase;
let cookie = "";
let csrf = "";
let fixtureDomains = initialFixtureDomains();
let putCalls = 0;
let getCalls = 0;
let lastPutBody: unknown = null;
let lastPutPath = "";
let putStatus = 200;
let failDetailAfterPut = false;
let ignorePut = false;
let destroyOnPut = false;

function authHeaders(extra: Record<string, string> = {}) {
  return { cookie, "x-csrf-token": csrf, ...extra };
}

async function readJson(request: IncomingMessage): Promise<unknown> {
  let body = "";
  for await (const chunk of request) body += chunk;
  return body ? JSON.parse(body) : null;
}

async function insertAccount(input: {
  id: string;
  providerId: string;
  kind: "live" | "mock";
  label: string;
  mode: "read_write" | "read_only";
  capabilities: unknown;
}) {
  const now = new Date("2026-12-21T00:00:00.000Z");
  database.db
    .insert(providerAccounts)
    .values({
      id: input.id,
      providerId: input.providerId,
      kind: input.kind,
      origin: "manual",
      label: input.label,
      mode: input.mode,
      credentialsCiphertext: encryptCredentials(
        { apiKey: "reseller@example.com", apiSecret: "password" },
        config.masterKey,
      ),
      capabilitiesJson: JSON.stringify(input.capabilities),
      domainInventoryJson: "[]",
      status: "connected",
      syncPaused: false,
      createdAt: now,
      updatedAt: now,
    })
    .run();
}

interface DomainFixture {
  id: string;
  accountId: string;
  providerId: string;
  name: string;
  flags: Record<string, unknown>;
  raw: Record<string, unknown>;
  nameservers?: string[];
}

const domainFixtures: DomainFixture[] = [
  {
    id: "dom-op-enabled",
    accountId: "account-op-write",
    providerId: "openprovider",
    name: "enabled.com",
    flags: {
      providerId: 101,
      isDnssecEnabled: true,
      dnssec: "signedDelegation",
    },
    raw: {
      id: 101,
      is_dnssec_enabled: true,
      dnssec: "signedDelegation",
      dnssec_keys: [{ pub_key: "PUBLIC-KEY-VALUE" }],
    },
  },
  {
    id: "dom-op-off",
    accountId: "account-op-write",
    providerId: "openprovider",
    name: "off.com",
    flags: {
      providerId: 102,
      isDnssecEnabled: false,
      dnssec: "unsigned",
    },
    raw: { id: 102, is_dnssec_enabled: false, dnssec: "unsigned", dnssec_keys: [] },
  },
  {
    id: "dom-op-stale",
    accountId: "account-op-write",
    providerId: "openprovider",
    name: "stale.com",
    flags: {
      providerId: 104,
      isDnssecEnabled: true,
      dnssec: "signedDelegation",
    },
    raw: {
      id: 104,
      is_dnssec_enabled: true,
      dnssec: "signedDelegation",
      dnssec_keys: [{ pub_key: "PUBLIC-KEY-VALUE" }],
    },
  },
  {
    id: "dom-op-readonly",
    accountId: "account-op-readonly",
    providerId: "openprovider",
    name: "readonly.com",
    flags: {
      providerId: 103,
      isDnssecEnabled: true,
      dnssec: "signedDelegation",
    },
    raw: { id: 103, is_dnssec_enabled: true, dnssec: "signedDelegation" },
  },
  {
    id: "dom-op-mock",
    accountId: "account-op-mock",
    providerId: "openprovider",
    name: "mock.com",
    flags: {
      providerId: 105,
      isDnssecEnabled: true,
      dnssec: "signedDelegation",
    },
    raw: { id: 105, is_dnssec_enabled: true, dnssec: "signedDelegation" },
  },
  {
    id: "dom-spaceship",
    accountId: "account-spaceship-write",
    providerId: "spaceship",
    name: "spaceship.com",
    flags: {},
    raw: {},
  },
  {
    id: "dom-mock-spaceship",
    accountId: "account-mock",
    providerId: "spaceship",
    name: "mock-spaceship.com",
    flags: {},
    raw: {},
  },
];

async function insertDomain(input: DomainFixture) {
  const now = new Date("2026-12-21T00:00:00.000Z");
  database.db
    .insert(domains)
    .values({
      id: input.id,
      accountId: input.accountId,
      providerId: input.providerId,
      name: input.name,
      unicodeName: null,
      tld: "com",
      statusRaw: "ACT",
      statusNorm: "active",
      lifecycle: "ACT",
      expiresAt: new Date("2027-12-14T00:00:00.000Z"),
      renewalAt: new Date("2027-12-14T00:00:00.000Z"),
      autoRenew: false,
      locked: true,
      privacy: false,
      nameserversJson: JSON.stringify(
        (input.nameservers ?? ["ns1.old.example", "ns2.old.example"]).map((host) => ({ host })),
      ),
      flagsJson: JSON.stringify(input.flags),
      rawJson: JSON.stringify(input.raw),
      lastSyncedAt: now,
      detailSyncedAt: now,
      syncError: null,
    })
    .run();
}

function resetDatabaseState() {
  database.sqlite.exec(`
    DELETE FROM nameserver_batch_operations;
    DELETE FROM nameserver_batches;
    DELETE FROM operation_items;
    DELETE FROM operations;
    DELETE FROM nameserver_previews;
  `);
  const now = new Date("2026-12-21T00:00:00.000Z");
  for (const fixture of domainFixtures) {
    database.sqlite
      .prepare(
        `UPDATE domains
         SET flags_json = ?, raw_json = ?, nameservers_json = ?,
             last_synced_at = ?, detail_synced_at = ?, sync_error = NULL
         WHERE id = ?`,
      )
      .run(
        JSON.stringify(fixture.flags),
        JSON.stringify(fixture.raw),
        JSON.stringify(
          (fixture.nameservers ?? ["ns1.old.example", "ns2.old.example"]).map((host) => ({
            host,
          })),
        ),
        now.getTime(),
        now.getTime(),
        fixture.id,
      );
  }
}

function resetFixture() {
  fixtureDomains = initialFixtureDomains();
  putCalls = 0;
  getCalls = 0;
  lastPutBody = null;
  lastPutPath = "";
  putStatus = 200;
  failDetailAfterPut = false;
  ignorePut = false;
  destroyOnPut = false;
  clearOpenProviderTokenCache();
}

async function waitForOperation(id: string): Promise<{ status: string; summary?: unknown }> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/operations/${id}`,
      headers: { cookie },
    });
    const body = response.json() as { status: string; summary?: unknown };
    if (["succeeded", "partial", "failed", "interrupted"].includes(body.status)) return body;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`Operation ${id} did not finish`);
}

beforeAll(async () => {
  server = createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    response.setHeader("content-type", "application/json");
    if (request.method === "POST" && url.pathname === "/auth/login") {
      await readJson(request);
      response.end(JSON.stringify({ code: 0, desc: "", data: { token: "dnssec-token" } }));
      return;
    }
    if (request.method === "GET" && url.pathname.startsWith("/domains/")) {
      getCalls += 1;
      if (failDetailAfterPut && putCalls > 0) {
        response.statusCode = 500;
        response.end(JSON.stringify({ code: 500, desc: "Detail unavailable.", data: null }));
        return;
      }
      const id = Number(url.pathname.slice("/domains/".length));
      const item = fixtureDomains.get(id);
      if (!item) {
        response.statusCode = 404;
        response.end(JSON.stringify({ code: 404, desc: "Not found.", data: null }));
        return;
      }
      response.end(JSON.stringify({ code: 0, desc: "", data: item }));
      return;
    }
    if (request.method === "PUT" && url.pathname.startsWith("/domains/")) {
      putCalls += 1;
      lastPutPath = url.pathname;
      lastPutBody = await readJson(request);
      if (destroyOnPut) {
        request.socket.destroy();
        return;
      }
      if (putStatus !== 200) {
        response.statusCode = putStatus;
        response.end(JSON.stringify({ code: 422, desc: "Provider rejected.", data: null }));
        return;
      }
      const id = Number(url.pathname.slice("/domains/".length));
      const item = fixtureDomains.get(id);
      if (!item) {
        response.statusCode = 404;
        response.end(JSON.stringify({ code: 404, desc: "Not found.", data: null }));
        return;
      }
      const body = lastPutBody as {
        name_servers?: Array<{ name: string; seq_nr?: number }>;
        is_dnssec_enabled?: boolean;
        dnssec_keys?: unknown[];
      };
      if (!ignorePut) {
        if (body.name_servers) {
          item.name_servers = body.name_servers.map((ns, index) => ({
            name: ns.name,
            seq_nr: ns.seq_nr ?? index + 1,
          }));
        }
        if (typeof body.is_dnssec_enabled === "boolean") {
          item.is_dnssec_enabled = body.is_dnssec_enabled;
          item.dnssec = body.is_dnssec_enabled ? "signedDelegation" : "unsigned";
          if (Array.isArray(body.dnssec_keys)) {
            item.dnssec_keys = body.dnssec_keys as FixtureDomain["dnssec_keys"];
          }
        }
      }
      response.end(JSON.stringify({ code: 0, desc: "", data: { id, status: "ACT" } }));
      return;
    }
    response.statusCode = 404;
    response.end(JSON.stringify({ code: 404, desc: "Not found.", data: null }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No test server address");
  process.env.OPENPROVIDER_API_BASE = `http://127.0.0.1:${address.port}`;

  mkdirSync(config.accountsDirectory, { recursive: true });
  writeFileSync(
    path.join(config.accountsDirectory, "openprovider.csv"),
    "label,account,password\nImport OpenProvider,import-user,import-password\n",
    "utf8",
  );

  database = openDatabase(config.dbPath);
  app = await buildApp({ config, database, seed: false, staticRoot: null });
  const setup = await app.inject({
    method: "POST",
    url: "/api/v1/auth/setup",
    payload: { password: "test-password-123" },
  });
  expect(setup.statusCode).toBe(201);
  csrf = (setup.json() as { csrfToken: string }).csrfToken;
  const session = setup.cookies.find((item) => item.name === "dd_session");
  cookie = `dd_session=${session?.value ?? ""}`;

  await insertAccount({
    id: "account-op-write",
    providerId: "openprovider",
    kind: "live",
    label: "OpenProvider Write",
    mode: "read_write",
    capabilities: OPENPROVIDER_CAPABILITIES,
  });
  await insertAccount({
    id: "account-op-readonly",
    providerId: "openprovider",
    kind: "live",
    label: "OpenProvider ReadOnly",
    mode: "read_only",
    capabilities: OPENPROVIDER_CAPABILITIES,
  });
  await insertAccount({
    id: "account-op-mock",
    providerId: "openprovider",
    kind: "mock",
    label: "OpenProvider Mock",
    mode: "read_write",
    capabilities: MOCK_CAPABILITIES,
  });
  await insertAccount({
    id: "account-spaceship-write",
    providerId: "spaceship",
    kind: "live",
    label: "Spaceship Write",
    mode: "read_write",
    capabilities: SPACESHIP_CAPABILITIES,
  });
  await insertAccount({
    id: "account-mock",
    providerId: "spaceship",
    kind: "mock",
    label: "Mock",
    mode: "read_write",
    capabilities: MOCK_CAPABILITIES,
  });
  for (const fixture of domainFixtures) {
    await insertDomain(fixture);
  }
});

beforeEach(() => {
  resetDatabaseState();
  resetFixture();
});

afterAll(async () => {
  delete process.env.OPENPROVIDER_API_BASE;
  await app.close();
  closeDatabase(database);
  await new Promise<void>((resolve) => server.close(() => resolve()));
  rmSync(dir, { recursive: true, force: true });
});

describe("domain DNSSEC detail", () => {
  it("exposes normalized DNSSEC status for live, read-only, other providers and mock", async () => {
    const cases: Array<[string, Record<string, unknown>]> = [
      ["dom-op-enabled", { status: "enabled", supported: true, canDisable: true }],
      ["dom-op-off", { status: "disabled", supported: true, canDisable: false }],
      ["dom-op-readonly", { status: "enabled", supported: true, canDisable: false }],
      ["dom-op-mock", { status: "unknown", supported: false, canDisable: false }],
      ["dom-spaceship", { status: "unknown", supported: false, canDisable: false }],
    ];
    for (const [id, expected] of cases) {
      const response = await app.inject({
        method: "GET",
        url: `/api/v1/domains/${id}`,
        headers: { cookie },
      });
      expect(response.statusCode).toBe(200);
      expect(response.json().dnssec).toEqual(expected);
    }
  });
});

describe("OpenProvider DNSSEC disable", () => {
  it("disables enabled DNSSEC, reads it back, updates local cache and is idempotent", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/domains/dom-op-enabled/dnssec/disable",
      headers: authHeaders({ "idempotency-key": "dnssec-disable-success-1" }),
      payload: { confirmed: true },
    });
    expect(response.statusCode).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.json()).toMatchObject({
      status: "succeeded",
      changed: true,
      beforeStatus: "enabled",
      readbackStatus: "disabled",
      errorCode: null,
      errorMessage: null,
    });
    expect(JSON.stringify(response.json())).not.toContain("PUBLIC-KEY-VALUE");
    expect(putCalls).toBe(1);
    expect(lastPutPath).toBe("/domains/101");
    expect(lastPutBody).toEqual({ is_dnssec_enabled: false, dnssec_keys: [] });
    expect(getCalls).toBeGreaterThanOrEqual(2);

    const row = database.sqlite
      .prepare(
        "SELECT flags_json AS flagsJson, raw_json AS rawJson, detail_synced_at AS detailSyncedAt FROM domains WHERE id = ?",
      )
      .get("dom-op-enabled") as { flagsJson: string; rawJson: string; detailSyncedAt: number };
    expect(JSON.parse(row.flagsJson)).toMatchObject({
      isDnssecEnabled: false,
      dnssec: "unsigned",
    });
    expect(JSON.parse(row.rawJson)).toMatchObject({
      is_dnssec_enabled: false,
      dnssec: "unsigned",
      dnssec_keys: [],
    });
    expect(row.detailSyncedAt).toBeTruthy();

    const detail = await app.inject({
      method: "GET",
      url: "/api/v1/domains/dom-op-enabled",
      headers: { cookie },
    });
    expect(detail.json().dnssec).toEqual({
      status: "disabled",
      supported: true,
      canDisable: false,
    });
    expect(detail.json().recentOperations).toEqual([
      expect.objectContaining({ action: "dnssec.disable", status: "succeeded" }),
    ]);
    const operation = await app.inject({
      method: "GET",
      url: `/api/v1/operations/${response.json().operationId}`,
      headers: { cookie },
    });
    expect(operation.statusCode).toBe(404);

    const replay = await app.inject({
      method: "POST",
      url: "/api/v1/domains/dom-op-enabled/dnssec/disable",
      headers: authHeaders({ "idempotency-key": "dnssec-disable-success-1" }),
      payload: { confirmed: true },
    });
    expect(replay.statusCode).toBe(200);
    expect(replay.json()).toEqual(response.json());
    expect(putCalls).toBe(1);

    const conflict = await app.inject({
      method: "POST",
      url: "/api/v1/domains/dom-op-off/dnssec/disable",
      headers: authHeaders({ "idempotency-key": "dnssec-disable-success-1" }),
      payload: { confirmed: true },
    });
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json().error.code).toBe("IDEMPOTENCY_CONFLICT");
  });

  it("treats an already disabled live domain as a no-op without PUT", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/domains/dom-op-stale/dnssec/disable",
      headers: authHeaders({ "idempotency-key": "dnssec-disable-noop-1" }),
      payload: { confirmed: true },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      status: "succeeded",
      changed: false,
      beforeStatus: "disabled",
      readbackStatus: "disabled",
    });
    expect(putCalls).toBe(0);
    expect(getCalls).toBe(1);
    const row = database.sqlite
      .prepare("SELECT flags_json AS flagsJson FROM domains WHERE id = ?")
      .get("dom-op-stale") as { flagsJson: string };
    expect(JSON.parse(row.flagsJson)).toMatchObject({
      isDnssecEnabled: false,
      dnssec: "unsigned",
    });
  });

  it("maps provider rejection, readback failure, mismatch and network errors without marking disabled", async () => {
    putStatus = 422;
    const rejected = await app.inject({
      method: "POST",
      url: "/api/v1/domains/dom-op-enabled/dnssec/disable",
      headers: authHeaders({ "idempotency-key": "dnssec-failure-reject" }),
      payload: { confirmed: true },
    });
    expect(rejected.statusCode).toBe(200);
    expect(rejected.json()).toMatchObject({
      status: "failed",
      changed: false,
      beforeStatus: "enabled",
      readbackStatus: null,
      errorCode: "PROVIDER_REJECTED",
    });
    expect(putCalls).toBe(1);

    resetFixture();
    failDetailAfterPut = true;
    const noReadback = await app.inject({
      method: "POST",
      url: "/api/v1/domains/dom-op-enabled/dnssec/disable",
      headers: authHeaders({ "idempotency-key": "dnssec-failure-readback" }),
      payload: { confirmed: true },
    });
    expect(noReadback.json()).toMatchObject({
      status: "unknown",
      changed: false,
      beforeStatus: "enabled",
      readbackStatus: null,
      errorCode: "READBACK_UNVERIFIED",
    });

    resetFixture();
    ignorePut = true;
    const mismatch = await app.inject({
      method: "POST",
      url: "/api/v1/domains/dom-op-enabled/dnssec/disable",
      headers: authHeaders({ "idempotency-key": "dnssec-failure-mismatch" }),
      payload: { confirmed: true },
    });
    expect(mismatch.json()).toMatchObject({
      status: "unknown",
      changed: false,
      beforeStatus: "enabled",
      readbackStatus: "enabled",
      errorCode: "READBACK_MISMATCH",
    });

    resetFixture();
    destroyOnPut = true;
    const network = await app.inject({
      method: "POST",
      url: "/api/v1/domains/dom-op-enabled/dnssec/disable",
      headers: authHeaders({ "idempotency-key": "dnssec-failure-network" }),
      payload: { confirmed: true },
    });
    expect(network.json()).toMatchObject({
      status: "unknown",
      changed: false,
      beforeStatus: "enabled",
      readbackStatus: null,
      errorCode: "PROVIDER_UNAVAILABLE",
    });

    const row = database.sqlite
      .prepare("SELECT flags_json AS flagsJson FROM domains WHERE id = ?")
      .get("dom-op-enabled") as { flagsJson: string };
    expect(JSON.parse(row.flagsJson)).toMatchObject({
      isDnssecEnabled: true,
      dnssec: "signedDelegation",
    });
  });

  it("rejects ineligible requests before touching OpenProvider", async () => {
    const beforeCalls = putCalls + getCalls;
    const missingDomain = await app.inject({
      method: "POST",
      url: "/api/v1/domains/missing-domain/dnssec/disable",
      headers: authHeaders({ "idempotency-key": "dnssec-ineligible-404" }),
      payload: { confirmed: true },
    });
    expect(missingDomain.statusCode).toBe(404);
    expect(missingDomain.json().error.code).toBe("NOT_FOUND");

    const readOnly = await app.inject({
      method: "POST",
      url: "/api/v1/domains/dom-op-readonly/dnssec/disable",
      headers: authHeaders({ "idempotency-key": "dnssec-ineligible-readonly" }),
      payload: { confirmed: true },
    });
    expect(readOnly.statusCode).toBe(409);
    expect(readOnly.json().error.code).toBe("INELIGIBLE_DOMAIN");

    const unsupported = await app.inject({
      method: "POST",
      url: "/api/v1/domains/dom-spaceship/dnssec/disable",
      headers: authHeaders({ "idempotency-key": "dnssec-ineligible-spaceship" }),
      payload: { confirmed: true },
    });
    expect(unsupported.statusCode).toBe(422);
    expect(unsupported.json().error.code).toBe("DNSSEC_UNSUPPORTED");

    const mock = await app.inject({
      method: "POST",
      url: "/api/v1/domains/dom-op-mock/dnssec/disable",
      headers: authHeaders({ "idempotency-key": "dnssec-ineligible-mock" }),
      payload: { confirmed: true },
    });
    expect(mock.statusCode).toBe(422);
    expect(mock.json().error.code).toBe("DNSSEC_UNSUPPORTED");

    const missingKey = await app.inject({
      method: "POST",
      url: "/api/v1/domains/dom-op-enabled/dnssec/disable",
      headers: authHeaders(),
      payload: { confirmed: true },
    });
    expect(missingKey.statusCode).toBe(400);
    expect(missingKey.json().error.code).toBe("VALIDATION_ERROR");

    const unconfirmed = await app.inject({
      method: "POST",
      url: "/api/v1/domains/dom-op-enabled/dnssec/disable",
      headers: authHeaders({ "idempotency-key": "dnssec-ineligible-body" }),
      payload: { confirmed: false },
    });
    expect(unconfirmed.statusCode).toBe(400);
    expect(unconfirmed.json().error.code).toBe("VALIDATION_ERROR");

    expect(putCalls + getCalls).toBe(beforeCalls);
    const operationCount = database.sqlite
      .prepare("SELECT COUNT(*) AS count FROM operations WHERE action = 'dnssec.disable'")
      .get() as { count: number };
    expect(operationCount.count).toBe(0);
  });

  it("recovers interrupted DNSSEC operations as unknown without replay", () => {
    const now = Date.now();
    database.sqlite
      .prepare(
        "INSERT INTO operations (id, action, status, started_at, created_at, summary_json) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run("op-dnssec-running", "dnssec.disable", "running", now, now, "{}");
    database.sqlite
      .prepare(
        "INSERT INTO operation_items (id, operation_id, domain_id, domain_name, status, before_json, after_json, attempts) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .run(
        "item-dnssec-running",
        "op-dnssec-running",
        "dom-op-enabled",
        "enabled.com",
        "running",
        '{"dnssec":"enabled"}',
        "{}",
        0,
      );
    recoverInterruptedOperations(database);
    const operation = database.sqlite
      .prepare("SELECT status FROM operations WHERE id = ?")
      .get("op-dnssec-running") as { status: string };
    const item = database.sqlite
      .prepare("SELECT status, error_code AS errorCode FROM operation_items WHERE id = ?")
      .get("item-dnssec-running") as { status: string; errorCode: string };
    expect(operation.status).toBe("interrupted");
    expect(item).toEqual({ status: "unknown", errorCode: "INTERRUPTED" });
  });
});

describe("nameserver DNSSEC risks and acknowledgement", () => {
  it("adds DNSSEC risks for live domains and leaves mock domains untouched", async () => {
    const enabled = await app.inject({
      method: "POST",
      url: "/api/v1/nameservers/preview",
      headers: authHeaders(),
      payload: {
        domainIds: ["dom-op-enabled"],
        targetNameservers: ["ns1.new.example", "ns2.new.example"],
      },
    });
    expect(enabled.statusCode).toBe(201);
    const enabledBody = enabled.json();
    expect(enabledBody.items[0].riskCodes).toContain("DNSSEC_ENABLED");
    expect(enabledBody.risks).toContainEqual(
      expect.objectContaining({
        code: "DNSSEC_ENABLED",
        domainIds: ["dom-op-enabled"],
      }),
    );

    const disabled = await app.inject({
      method: "POST",
      url: "/api/v1/nameservers/preview",
      headers: authHeaders(),
      payload: {
        domainIds: ["dom-op-off"],
        targetNameservers: ["ns1.new.example", "ns2.new.example"],
      },
    });
    expect(disabled.statusCode).toBe(201);
    expect(
      disabled.json().items[0].riskCodes.some((code: string) => code.startsWith("DNSSEC_")),
    ).toBe(false);

    const spaceship = await app.inject({
      method: "POST",
      url: "/api/v1/nameservers/preview",
      headers: authHeaders(),
      payload: {
        domainIds: ["dom-spaceship"],
        targetNameservers: ["ns1.new.example", "ns2.new.example"],
      },
    });
    expect(spaceship.statusCode).toBe(201);
    expect(spaceship.json().items[0].riskCodes).toContain("DNSSEC_STATUS_UNKNOWN");
    expect(spaceship.json().risks).toContainEqual(
      expect.objectContaining({ code: "DNSSEC_STATUS_UNKNOWN" }),
    );

    const mock = await app.inject({
      method: "POST",
      url: "/api/v1/nameservers/preview",
      headers: authHeaders(),
      payload: {
        domainIds: ["dom-mock-spaceship"],
        targetNameservers: ["ns1.new.example", "ns2.new.example"],
      },
    });
    expect(mock.statusCode).toBe(201);
    expect(mock.json().items[0].riskCodes.some((code: string) => code.startsWith("DNSSEC_"))).toBe(
      false,
    );
  });

  it("adds a recent-disable risk for 24 hours after a successful disable", async () => {
    const disable = await app.inject({
      method: "POST",
      url: "/api/v1/domains/dom-op-enabled/dnssec/disable",
      headers: authHeaders({ "idempotency-key": "dnssec-recent-disable" }),
      payload: { confirmed: true },
    });
    expect(disable.json().status).toBe("succeeded");

    const preview = await app.inject({
      method: "POST",
      url: "/api/v1/nameservers/preview",
      headers: authHeaders(),
      payload: {
        domainIds: ["dom-op-enabled"],
        targetNameservers: ["ns1.new.example", "ns2.new.example"],
      },
    });
    expect(preview.statusCode).toBe(201);
    expect(preview.json().items[0].riskCodes).toContain("DNSSEC_RECENTLY_DISABLED");
    expect(preview.json().risks).toContainEqual(
      expect.objectContaining({ code: "DNSSEC_RECENTLY_DISABLED" }),
    );

    const oldFinishedAt = Date.now() - 25 * 60 * 60 * 1000;
    database.sqlite
      .prepare("UPDATE operations SET finished_at = ? WHERE action = 'dnssec.disable'")
      .run(oldFinishedAt);
    const later = await app.inject({
      method: "POST",
      url: "/api/v1/nameservers/preview",
      headers: authHeaders(),
      payload: {
        domainIds: ["dom-op-enabled"],
        targetNameservers: ["ns1.new.example", "ns2.new.example"],
      },
    });
    expect(later.statusCode).toBe(201);
    expect(later.json().items[0].riskCodes).not.toContain("DNSSEC_RECENTLY_DISABLED");
  });

  it("requires acknowledgement codes for NS apply and batch creation", async () => {
    const preview = await app.inject({
      method: "POST",
      url: "/api/v1/nameservers/preview",
      headers: authHeaders(),
      payload: {
        domainIds: ["dom-op-enabled"],
        targetNameservers: ["ns1.new.example", "ns2.new.example"],
      },
    });
    const previewId = preview.json().id as string;
    const missing = await app.inject({
      method: "POST",
      url: "/api/v1/nameservers/apply",
      headers: authHeaders({ "idempotency-key": "dnssec-ack-apply-1" }),
      payload: { previewId, confirmed: true },
    });
    expect(missing.statusCode).toBe(409);
    expect(missing.json().error).toMatchObject({
      code: "DNSSEC_ACK_REQUIRED",
      details: { riskCodes: ["DNSSEC_ENABLED"] },
    });
    const operationCount = database.sqlite
      .prepare("SELECT COUNT(*) AS count FROM operations")
      .get() as { count: number };
    expect(operationCount.count).toBe(0);

    const accepted = await app.inject({
      method: "POST",
      url: "/api/v1/nameservers/apply",
      headers: authHeaders({ "idempotency-key": "dnssec-ack-apply-2" }),
      payload: {
        previewId,
        confirmed: true,
        acknowledgedRiskCodes: ["DNSSEC_ENABLED"],
      },
    });
    expect(accepted.statusCode).toBe(202);
    const operation = await waitForOperation(accepted.json().operationId as string);
    expect(operation.status).toBe("succeeded");

    const batchMissing = await app.inject({
      method: "POST",
      url: "/api/v1/nameservers/batches",
      headers: authHeaders({ "idempotency-key": "dnssec-ack-batch-1" }),
      payload: {
        domainIds: ["dom-op-enabled"],
        targetNameservers: ["ns1.new.example", "ns2.new.example"],
      },
    });
    expect(batchMissing.statusCode).toBe(409);
    expect(batchMissing.json().error).toMatchObject({
      code: "DNSSEC_ACK_REQUIRED",
      details: { riskCodes: ["DNSSEC_ENABLED"] },
    });

    const batchOk = await app.inject({
      method: "POST",
      url: "/api/v1/nameservers/batches",
      headers: authHeaders({ "idempotency-key": "dnssec-ack-batch-2" }),
      payload: {
        domainIds: ["dom-op-enabled"],
        targetNameservers: ["ns1.new.example", "ns2.new.example"],
        acknowledgedRiskCodes: ["DNSSEC_ENABLED"],
      },
    });
    expect(batchOk.statusCode).toBe(201);
    const batchId = batchOk.json().id as string;
    const advance = await app.inject({
      method: "POST",
      url: `/api/v1/nameservers/batches/${batchId}/advance`,
      headers: authHeaders(),
    });
    expect(advance.statusCode).toBe(202);
    const child = await waitForOperation(advance.json().currentOperationId as string);
    expect(child.status).toBe("succeeded");
    const finish = await app.inject({
      method: "POST",
      url: `/api/v1/nameservers/batches/${batchId}/advance`,
      headers: authHeaders(),
    });
    expect(finish.statusCode).toBe(202);
    expect(finish.json().status).toBe("completed");
  });

  it("requires acknowledgement for unknown DNSSEC state on live providers", async () => {
    const preview = await app.inject({
      method: "POST",
      url: "/api/v1/nameservers/preview",
      headers: authHeaders(),
      payload: {
        domainIds: ["dom-spaceship"],
        targetNameservers: ["ns1.new.example", "ns2.new.example"],
      },
    });
    expect(preview.statusCode).toBe(201);
    const missing = await app.inject({
      method: "POST",
      url: "/api/v1/nameservers/apply",
      headers: authHeaders({ "idempotency-key": "dnssec-ack-unknown-1" }),
      payload: { previewId: preview.json().id, confirmed: true },
    });
    expect(missing.statusCode).toBe(409);
    expect(missing.json().error).toMatchObject({
      code: "DNSSEC_ACK_REQUIRED",
      details: { riskCodes: ["DNSSEC_STATUS_UNKNOWN"] },
    });
  });
});
