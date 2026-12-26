import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type { BootstrapData, LookupOptions, LookupResult } from "rdapper";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { type AppDatabase, closeDatabase, openDatabase } from "../src/db/client.js";
import { runMigrations } from "../src/db/migrations.js";
import {
  domains,
  providerAccounts,
  registryDomainCache,
  registryNameserverCache,
} from "../src/db/schema.js";
import { RegistryDomainService } from "../src/domains/registry-domain.js";
import { WhoisService } from "../src/whois/lookup.js";

const dir = mkdtempSync(path.join(tmpdir(), "domain-dashboard-registry-domain-routes-"));
const config = {
  host: "127.0.0.1",
  port: 0,
  portAuto: true,
  dataDir: dir,
  dbPath: path.join(dir, "test.sqlite"),
  sessionSecret: "test-session-secret-test-session-secret",
  masterKey: Buffer.alloc(32, 11),
  staticRoot: "",
  logger: false,
  authMode: "password" as const,
  lanAccess: false,
  appShell: "browser" as const,
  lifecycleControl: "off" as const,
  mockEnabled: false,
  accountsDirectory: path.join(dir, "domain_accounts"),
};

const BOOTSTRAP: BootstrapData = {
  version: "1.0",
  publication: "2026-12-02T00:00:00Z",
  services: [[["com"], ["https://rdap.example.test/com/"]]],
};

const START = Date.parse("2026-12-26T09:00:00.000Z");

function registeredResult(domain: string): LookupResult {
  return {
    ok: true,
    record: {
      domain,
      tld: "com",
      isRegistered: true,
      source: "rdap",
      registrar: { name: "Example Registrar", ianaId: "376" },
      statuses: [{ status: "clientTransferProhibited" }],
      creationDate: "2020-01-01T00:00:00.000Z",
      expirationDate: "2027-01-01T00:00:00.000Z",
      nameservers: [{ host: "ns1.registry.example" }, { host: "ns2.registry.example" }],
      rawRdap: { ldhName: domain, secret: "must not persist" },
    },
    attempts: [],
  };
}

function failedResult(domain: string, errorCode: "timeout" | "blocked"): LookupResult {
  return {
    ok: false,
    errorCode,
    error: `${errorCode} for ${domain}`,
    attempts: [],
  };
}

function addDomain(
  database: AppDatabase,
  fixture: {
    id: string;
    name: string;
    provider: string;
    expiresAt?: Date | null;
    nameservers?: Array<{ host: string }>;
    nameserversKnown?: boolean;
    accountStatus?: "connected" | "error";
    accountLastErrorCode?: string | null;
  },
): void {
  const accountId = `acc-${fixture.id}`;
  database.db
    .insert(providerAccounts)
    .values({
      id: accountId,
      providerId: fixture.provider,
      kind: "live",
      label: `Account ${fixture.id}`,
      mode: "live",
      credentialsCiphertext: "ciphertext",
      status: fixture.accountStatus ?? "connected",
      lastErrorCode: fixture.accountLastErrorCode ?? null,
      createdAt: new Date(START),
      updatedAt: new Date(START),
    })
    .run();
  database.db
    .insert(domains)
    .values({
      id: fixture.id,
      accountId,
      providerId: fixture.provider,
      name: fixture.name,
      tld: fixture.name.split(".").pop() ?? "com",
      statusRaw: "ACTIVE",
      statusNorm: "active",
      expiresAt:
        fixture.expiresAt === undefined ? new Date("2027-01-01T00:00:00.000Z") : fixture.expiresAt,
      autoRenew: true,
      locked: true,
      privacy: false,
      nameserversJson: JSON.stringify(fixture.nameservers ?? [{ host: "ns1.api.example" }]),
      flagsJson: JSON.stringify(
        fixture.nameserversKnown === false ? { nameserversKnown: false } : {},
      ),
      rawJson: "{}",
      lastSyncedAt: new Date("2026-12-25T00:00:00.000Z"),
    })
    .run();
}

let database: AppDatabase;
let app: FastifyInstance;
let cookie = "";
let csrf = "";
let now = START;
let lookupHandler: (domain: string, options: LookupOptions) => Promise<LookupResult>;
const lookupCalls: string[] = [];
let registryDomains: RegistryDomainService;

function authHeaders(): Record<string, string> {
  return { cookie, "x-csrf-token": csrf };
}

beforeAll(async () => {
  mkdirSync(config.accountsDirectory, { recursive: true });
  database = openDatabase(config.dbPath);
  runMigrations(database);
  addDomain(database, {
    id: "dom-fallback",
    name: "fallback.com",
    provider: "wix",
    expiresAt: null,
    nameserversKnown: false,
    nameservers: [],
  });
  addDomain(database, {
    id: "dom-healthy",
    name: "healthy.com",
    provider: "spaceship",
    nameservers: [{ host: "ns1.api.example" }, { host: "ns2.api.example" }],
  });
  addDomain(database, {
    id: "dom-old",
    name: "old.com",
    provider: "ultahost",
    nameserversKnown: false,
    nameservers: [],
  });
  addDomain(database, {
    id: "dom-fail",
    name: "fail.com",
    provider: "wix",
    expiresAt: null,
    nameserversKnown: false,
    nameservers: [],
  });
  addDomain(database, {
    id: "dom-tool",
    name: "tool.com",
    provider: "spaceship",
  });

  const whoisService = new WhoisService({
    lookupFn: async (domain, options) => {
      lookupCalls.push(domain);
      return lookupHandler(domain, options);
    },
    fetchBootstrap: async () => BOOTSTRAP,
    cacheTtlMs: 0,
    now: () => now,
  });
  registryDomains = new RegistryDomainService(database, whoisService, { now: () => now });
  app = await buildApp({
    config,
    database,
    seed: false,
    staticRoot: null,
    whoisService,
    registryDomainService: registryDomains,
  });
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
  closeDatabase(database);
  rmSync(dir, { recursive: true, force: true });
});

beforeEach(() => {
  lookupCalls.length = 0;
  now = START;
  lookupHandler = async (domain) => registeredResult(domain);
  database.db.delete(registryDomainCache).run();
  database.db.delete(registryNameserverCache).run();
});

describe("registry snapshot routes", () => {
  it("reads new snapshots and old cache as partial snapshots without registry lookups", async () => {
    database.db
      .insert(registryNameserverCache)
      .values({
        domain: "old.com",
        kind: "available",
        nameserversJson: JSON.stringify(["ns1.old.example", "ns2.old.example"]),
        source: "rdap",
        fetchedAt: new Date("2026-12-24T09:00:00.000Z"),
        updatedAt: new Date("2026-12-24T09:00:00.000Z"),
      })
      .run();
    const full = await app.inject({
      method: "POST",
      url: "/api/v1/domains/dom-healthy/whois",
      headers: authHeaders(),
      payload: {},
    });
    expect(full.statusCode).toBe(200);
    expect(lookupCalls).toEqual(["healthy.com"]);
    lookupCalls.length = 0;

    const list = await app.inject({
      method: "GET",
      url: "/api/v1/domains?bucket=all&pageSize=50",
      headers: { cookie },
    });
    expect(list.statusCode).toBe(200);
    const items = list.json().items as Array<Record<string, unknown>>;
    const healthy = items.find((item) => item.id === "dom-healthy");
    const old = items.find((item) => item.id === "dom-old");
    const fallback = items.find((item) => item.id === "dom-fallback");
    expect(healthy).not.toHaveProperty("registryNameservers");
    expect(healthy?.registryDomain).toMatchObject({
      status: "registered",
      partial: false,
      registrar: "Example Registrar",
      nameservers: ["ns1.registry.example", "ns2.registry.example"],
    });
    expect(old?.registryDomain).toMatchObject({
      status: "registered",
      partial: true,
      nameservers: ["ns1.old.example", "ns2.old.example"],
      expiresAt: null,
    });
    expect(fallback?.registryDomain).toBeNull();
    expect(lookupCalls).toEqual([]);

    const healthyDetail = await app.inject({
      method: "GET",
      url: "/api/v1/domains/dom-healthy",
      headers: { cookie },
    });
    expect(healthyDetail.statusCode).toBe(200);
    const healthyBody = healthyDetail.json();
    expect(healthyBody.registryDomain).toMatchObject({
      domain: "healthy.com",
      status: "registered",
      partial: false,
      registrar: "Example Registrar",
      transferLock: true,
      nameservers: ["ns1.registry.example", "ns2.registry.example"],
    });
    expect(healthyBody.registryDomain).not.toHaveProperty("raw");
    expect(healthyBody.registryDomain).not.toHaveProperty("cached");
    expect(healthyBody.registryDomain.raw).toBeUndefined();

    const oldDetail = await app.inject({
      method: "GET",
      url: "/api/v1/domains/dom-old",
      headers: { cookie },
    });
    expect(oldDetail.json().registryDomain).toMatchObject({
      status: "registered",
      partial: true,
      nameservers: ["ns1.old.example", "ns2.old.example"],
    });
    expect(lookupCalls).toEqual([]);
  });

  it("validates batch resolve requests and backs only fallback objects without snapshots", async () => {
    database.db
      .insert(registryNameserverCache)
      .values({
        domain: "old.com",
        kind: "available",
        nameserversJson: JSON.stringify(["ns1.old.example"]),
        source: "rdap",
        fetchedAt: new Date("2026-12-24T09:00:00.000Z"),
        updatedAt: new Date("2026-12-24T09:00:00.000Z"),
      })
      .run();
    for (const payload of [
      {},
      { domainIds: [] },
      { domainIds: [123] },
      { domainIds: Array.from({ length: 201 }, (_, index) => `id-${index}`) },
    ]) {
      const invalid = await app.inject({
        method: "POST",
        url: "/api/v1/domains/registry-snapshots",
        headers: authHeaders(),
        payload,
      });
      expect(invalid.statusCode).toBe(400);
      expect(invalid.json().error.code).toBe("VALIDATION_ERROR");
    }
    expect(lookupCalls).toEqual([]);

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/domains/registry-snapshots",
      headers: authHeaders(),
      payload: {
        domainIds: ["missing-id", "dom-healthy", "dom-old", "dom-fallback", "dom-fallback"],
      },
    });
    expect(response.statusCode).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    const body = response.json() as {
      items: Array<{
        domainId: string;
        registryDomain: Record<string, unknown> | null;
        errorCode: string | null;
      }>;
    };
    expect(body.items.map((item) => item.domainId)).toEqual(["dom-old", "dom-fallback"]);
    expect(body.items[0]?.registryDomain).toMatchObject({
      partial: true,
      nameservers: ["ns1.old.example"],
    });
    expect(body.items[1]).toMatchObject({
      domainId: "dom-fallback",
      errorCode: null,
      registryDomain: {
        status: "registered",
        partial: false,
        registrar: "Example Registrar",
      },
    });
    expect(lookupCalls).toEqual(["fallback.com"]);

    const stored = database.db.select().from(registryDomainCache).all();
    expect(stored).toHaveLength(1);
    expect(stored[0]?.domain).toBe("fallback.com");
    expect(stored[0]?.snapshotJson).not.toContain("must not persist");
    const persisted = JSON.parse(stored[0]?.snapshotJson ?? "{}") as Record<string, unknown>;
    expect(persisted).not.toHaveProperty("raw");
    expect(persisted).not.toHaveProperty("cached");

    const again = await app.inject({
      method: "POST",
      url: "/api/v1/domains/registry-snapshots",
      headers: authHeaders(),
      payload: { domainIds: ["dom-fallback"] },
    });
    expect(again.statusCode).toBe(200);
    expect(again.json().items[0]).toMatchObject({
      domainId: "dom-fallback",
      errorCode: null,
      registryDomain: { status: "registered" },
    });
    expect(lookupCalls).toEqual(["fallback.com"]);

    const detail = await app.inject({
      method: "GET",
      url: "/api/v1/domains/dom-fallback",
      headers: { cookie },
    });
    expect(detail.json().registryDomain).toMatchObject({
      status: "registered",
      partial: false,
      registrar: "Example Registrar",
    });
    expect(detail.json().registryDomain).not.toHaveProperty("raw");
  });

  it("returns per-item failure codes, enforces cooldown and recovers after 30 minutes", async () => {
    lookupHandler = async (domain) => failedResult(domain, "timeout");
    const failed = await app.inject({
      method: "POST",
      url: "/api/v1/domains/registry-snapshots",
      headers: authHeaders(),
      payload: { domainIds: ["dom-fail"] },
    });
    expect(failed.statusCode).toBe(200);
    expect(failed.json().items).toEqual([
      { domainId: "dom-fail", registryDomain: null, errorCode: "timeout" },
    ]);
    expect(lookupCalls).toEqual(["fail.com"]);
    expect(
      database.db
        .select()
        .from(registryDomainCache)
        .where(eq(registryDomainCache.domain, "fail.com"))
        .get(),
    ).toMatchObject({ snapshotJson: null, lastErrorCode: "timeout" });

    const cooling = await app.inject({
      method: "POST",
      url: "/api/v1/domains/registry-snapshots",
      headers: authHeaders(),
      payload: { domainIds: ["dom-fail"] },
    });
    expect(cooling.statusCode).toBe(200);
    expect(cooling.json().items).toEqual([
      { domainId: "dom-fail", registryDomain: null, errorCode: "REGISTRY_AUTO_COOLDOWN" },
    ]);
    expect(lookupCalls).toEqual(["fail.com"]);

    now += 31 * 60 * 1000;
    lookupHandler = async (domain) => registeredResult(domain);
    const recovered = await app.inject({
      method: "POST",
      url: "/api/v1/domains/registry-snapshots",
      headers: authHeaders(),
      payload: { domainIds: ["dom-fail"] },
    });
    expect(recovered.statusCode).toBe(200);
    expect(recovered.json().items[0]).toMatchObject({
      domainId: "dom-fail",
      errorCode: null,
      registryDomain: {
        status: "registered",
        fetchedAt: new Date(now).toISOString(),
      },
    });
    expect(lookupCalls).toEqual(["fail.com", "fail.com"]);
  });

  it("writes full snapshots from detail whois for any local domain, preserves on failure and skips tool lookup", async () => {
    const before = await app.inject({
      method: "GET",
      url: "/api/v1/domains/dom-healthy",
      headers: { cookie },
    });
    expect(before.json().registryDomain).toBeNull();
    const mainFields = {
      name: before.json().name,
      expiresAt: before.json().expiresAt,
      nameservers: before.json().nameservers,
      locked: before.json().locked,
      privacy: before.json().privacy,
      statusNorm: before.json().statusNorm,
    };

    const detailLookup = await app.inject({
      method: "POST",
      url: "/api/v1/domains/dom-healthy/whois",
      headers: authHeaders(),
      payload: {},
    });
    expect(detailLookup.statusCode).toBe(200);
    expect(detailLookup.json()).toMatchObject({
      status: "registered",
      cached: false,
      raw: { format: "rdap_json", text: expect.stringContaining("healthy.com") },
    });
    const saved = registryDomains.getSnapshot("healthy.com");
    expect(saved?.partial).toBe(false);
    expect(saved?.registrar).toBe("Example Registrar");
    expect(lookupCalls).toEqual(["healthy.com"]);

    lookupHandler = async (domain) => failedResult(domain, "timeout");
    now += 60_000;
    const refresh = await app.inject({
      method: "POST",
      url: "/api/v1/domains/dom-healthy/whois",
      headers: authHeaders(),
      payload: { refresh: true },
    });
    expect(refresh.statusCode).toBe(200);
    expect(refresh.json()).toMatchObject({ status: "timeout", raw: null });
    expect(registryDomains.getSnapshot("healthy.com")).toEqual(saved);
    expect(lookupCalls).toEqual(["healthy.com", "healthy.com"]);

    const after = await app.inject({
      method: "GET",
      url: "/api/v1/domains/dom-healthy",
      headers: { cookie },
    });
    expect(after.json().registryDomain).toEqual(saved);
    expect(after.json().registryDomain).not.toHaveProperty("raw");
    expect(after.json().registryDomain).not.toHaveProperty("cached");
    expect({
      name: after.json().name,
      expiresAt: after.json().expiresAt,
      nameservers: after.json().nameservers,
      locked: after.json().locked,
      privacy: after.json().privacy,
      statusNorm: after.json().statusNorm,
    }).toEqual(mainFields);

    lookupHandler = async (domain) => registeredResult(domain);
    const tool = await app.inject({
      method: "POST",
      url: "/api/v1/whois/lookup",
      headers: authHeaders(),
      payload: { domain: "tool.com" },
    });
    expect(tool.statusCode).toBe(200);
    expect(tool.json()).toMatchObject({
      domain: "tool.com",
      status: "registered",
      raw: { format: "rdap_json" },
    });
    expect(registryDomains.getSnapshot("tool.com")).toBeNull();
    const toolDetail = await app.inject({
      method: "GET",
      url: "/api/v1/domains/dom-tool",
      headers: { cookie },
    });
    expect(toolDetail.json().registryDomain).toBeNull();
  });
});
