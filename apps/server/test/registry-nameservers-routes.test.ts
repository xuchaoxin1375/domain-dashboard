import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import type { BootstrapData, LookupOptions, LookupResult } from "rdapper";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import type { AppConfig } from "../src/config.js";
import { type AppDatabase, closeDatabase, openDatabase } from "../src/db/client.js";
import { domains, providerAccounts } from "../src/db/schema.js";
import { WhoisService } from "../src/whois/lookup.js";

const dir = mkdtempSync(path.join(tmpdir(), "domain-dashboard-registry-ns-routes-"));
const NOW = Date.parse("2026-12-24T10:00:00.000Z");
let clock = NOW;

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
  accountsDirectory: path.join(dir, "domain_accounts"),
};

const BOOTSTRAP: BootstrapData = {
  version: "1.0",
  publication: "2026-12-02T00:00:00Z",
  services: [[["com"], ["https://rdap.example.test/com/"]]],
};

type LookupHandler = (domain: string, options: LookupOptions) => Promise<LookupResult>;
let handler: LookupHandler = async (domain) => registeredResult(domain, []);
const lookupFn = vi.fn((domain: string, options: LookupOptions) => handler(domain, options));

function registeredResult(domain: string, hosts: string[]): LookupResult {
  return {
    ok: true,
    record: {
      domain,
      tld: domain.split(".").pop() ?? "com",
      isRegistered: true,
      source: "rdap",
      registrar: { name: "Example Registrar", ianaId: "376" },
      nameservers: hosts.map((host) => ({ host })),
      rawRdap: { ldhName: domain },
    },
    attempts: [],
  };
}

function timeoutResult(domain: string): LookupResult {
  return {
    ok: false,
    errorCode: "timeout",
    error: `timeout for ${domain}`,
    attempts: [],
  };
}

const whoisService = new WhoisService({
  lookupFn,
  fetchBootstrap: async () => BOOTSTRAP,
  now: () => clock,
});

let database: AppDatabase;
let app: FastifyInstance;
let headers: Record<string, string>;

async function authHeaders(): Promise<Record<string, string>> {
  const status = await app.inject({ method: "GET", url: "/api/v1/auth/status" });
  expect(status.statusCode).toBe(200);
  const session = status.cookies.find((item) => item.name === "dd_session");
  return {
    cookie: `dd_session=${session?.value ?? ""}`,
    "x-csrf-token": status.json().csrfToken as string,
  };
}

function insertDomain(input: {
  id: string;
  name: string;
  providerId: "wix" | "ultahost" | "spaceship";
  nameserversKnown: boolean;
  nameserversJson?: string;
}) {
  database.db
    .insert(domains)
    .values({
      id: input.id,
      accountId: "account-1",
      providerId: input.providerId,
      name: input.name,
      unicodeName: null,
      tld: "com",
      statusRaw: "ACTIVE",
      statusNorm: "active",
      lifecycle: null,
      expiresAt: null,
      renewalAt: null,
      autoRenew: false,
      locked: false,
      privacy: false,
      nameserversJson: input.nameserversJson ?? "[]",
      flagsJson: JSON.stringify({ nameserversKnown: input.nameserversKnown }),
      rawJson: "{}",
      lastSyncedAt: new Date(NOW),
      detailSyncedAt: null,
      syncError: null,
    })
    .run();
}

beforeAll(async () => {
  database = openDatabase(config.dbPath);
  app = await buildApp({
    config,
    database,
    seed: false,
    staticRoot: null,
    whoisService,
  });
  database.db
    .insert(providerAccounts)
    .values({
      id: "account-1",
      providerId: "wix",
      kind: "live",
      origin: "config",
      label: "Wix Demo",
      mode: "writable",
      credentialsCiphertext: "test",
      status: "connected",
      createdAt: new Date(NOW),
      updatedAt: new Date(NOW),
    })
    .run();
  insertDomain({ id: "d-wix-1", name: "wix-one.com", providerId: "wix", nameserversKnown: false });
  insertDomain({ id: "d-wix-2", name: "wix-two.com", providerId: "wix", nameserversKnown: false });
  insertDomain({
    id: "d-space",
    name: "space-one.com",
    providerId: "spaceship",
    nameserversKnown: true,
    nameserversJson: JSON.stringify([{ host: "ns1.spaceship.example" }]),
  });
  headers = await authHeaders();
});

afterAll(async () => {
  await app.close();
  closeDatabase(database);
  rmSync(dir, { recursive: true, force: true });
});

describe("domain list registry nameserver routes", () => {
  it("lists only local cache, resolves missing entries lazily, and keeps cached values long-term", async () => {
    handler = async (domain) => {
      if (domain === "space-one.com") return registeredResult(domain, ["ns1.spaceship.example"]);
      return registeredResult(domain, ["chuck.ns.cloudflare.com", "cloe.ns.cloudflare.com"]);
    };
    lookupFn.mockClear();

    const before = await app.inject({
      method: "GET",
      url: "/api/v1/domains?bucket=all&pageSize=50&sort=name&order=asc",
      headers,
    });
    expect(before.statusCode).toBe(200);
    expect(lookupFn).not.toHaveBeenCalled();
    const beforeItems = before.json().items as Array<Record<string, unknown>>;
    expect(beforeItems.find((item) => item.id === "d-wix-1")).toMatchObject({
      nameservers: [],
      nameserversKnown: false,
      registryNameservers: null,
    });
    expect(beforeItems.find((item) => item.id === "d-space")).toMatchObject({
      nameserversKnown: true,
      registryNameservers: null,
    });

    const resolved = await app.inject({
      method: "POST",
      url: "/api/v1/domains/registry-nameservers",
      headers,
      payload: { domainIds: ["d-wix-1", "d-space", "missing-id"] },
    });
    expect(resolved.statusCode).toBe(200);
    expect(resolved.json()).toEqual({
      items: [
        {
          domainId: "d-wix-1",
          registryNameservers: {
            kind: "available",
            nameservers: ["chuck.ns.cloudflare.com", "cloe.ns.cloudflare.com"],
            source: "rdap",
            fetchedAt: new Date(NOW).toISOString(),
          },
          errorCode: null,
        },
      ],
    });
    expect(lookupFn).toHaveBeenCalledTimes(1);
    expect(lookupFn.mock.calls[0]?.[0]).toBe("wix-one.com");

    const after = await app.inject({
      method: "GET",
      url: "/api/v1/domains?bucket=all&pageSize=50&sort=name&order=asc",
      headers,
    });
    const afterItems = after.json().items as Array<Record<string, unknown>>;
    expect(afterItems.find((item) => item.id === "d-wix-1")?.registryNameservers).toEqual({
      kind: "available",
      nameservers: ["chuck.ns.cloudflare.com", "cloe.ns.cloudflare.com"],
      source: "rdap",
      fetchedAt: new Date(NOW).toISOString(),
    });
    expect(afterItems.find((item) => item.id === "d-space")?.registryNameservers).toBeNull();
    expect(lookupFn).toHaveBeenCalledTimes(1);

    const detail = await app.inject({
      method: "GET",
      url: "/api/v1/domains/d-wix-1",
      headers,
    });
    expect(detail.statusCode).toBe(200);
    expect(detail.json()).toMatchObject({
      id: "d-wix-1",
      nameserversKnown: false,
      registryNameservers: {
        kind: "available",
        nameservers: ["chuck.ns.cloudflare.com", "cloe.ns.cloudflare.com"],
        source: "rdap",
        fetchedAt: new Date(NOW).toISOString(),
      },
    });
    const knownDetail = await app.inject({
      method: "GET",
      url: "/api/v1/domains/d-space",
      headers,
    });
    expect(knownDetail.statusCode).toBe(200);
    expect(knownDetail.json()).toMatchObject({
      nameserversKnown: true,
      registryNameservers: null,
    });
    expect(lookupFn).toHaveBeenCalledTimes(1);

    // 再次补齐同一域名：直接命中长期缓存，不访问注册局。
    const again = await app.inject({
      method: "POST",
      url: "/api/v1/domains/registry-nameservers",
      headers,
      payload: { domainIds: ["d-wix-1"] },
    });
    expect(again.statusCode).toBe(200);
    expect(again.json().items[0]?.registryNameservers.nameservers).toEqual([
      "chuck.ns.cloudflare.com",
      "cloe.ns.cloudflare.com",
    ]);
    expect(lookupFn).toHaveBeenCalledTimes(1);
  });

  it("does not cache failures, updates cache on detail refresh, and keeps old cache when refresh fails", async () => {
    handler = async (domain) => timeoutResult(domain);
    const failed = await app.inject({
      method: "POST",
      url: "/api/v1/domains/registry-nameservers",
      headers,
      payload: { domainIds: ["d-wix-2"] },
    });
    expect(failed.statusCode).toBe(200);
    expect(failed.json()).toEqual({
      items: [{ domainId: "d-wix-2", registryNameservers: null, errorCode: "timeout" }],
    });
    const listAfterFailure = await app.inject({
      method: "GET",
      url: "/api/v1/domains?bucket=all&pageSize=50",
      headers,
    });
    expect(
      (listAfterFailure.json().items as Array<Record<string, unknown>>).find(
        (item) => item.id === "d-wix-2",
      )?.registryNameservers,
    ).toBeNull();

    // 手动刷新详情：新结果覆盖长期缓存并反映到列表。
    clock = NOW + 60_000;
    handler = async (domain) =>
      registeredResult(domain, ["alexa.ns.cloudflare.com", "lou.ns.cloudflare.com"]);
    const refreshed = await app.inject({
      method: "POST",
      url: "/api/v1/domains/d-wix-2/whois",
      headers,
      payload: { refresh: true },
    });
    expect(refreshed.statusCode).toBe(200);
    expect(refreshed.json()).toMatchObject({
      domain: "wix-two.com",
      status: "registered",
      nameservers: ["alexa.ns.cloudflare.com", "lou.ns.cloudflare.com"],
    });
    const listAfterRefresh = await app.inject({
      method: "GET",
      url: "/api/v1/domains?bucket=all&pageSize=50",
      headers,
    });
    expect(
      (listAfterRefresh.json().items as Array<Record<string, unknown>>).find(
        (item) => item.id === "d-wix-2",
      )?.registryNameservers,
    ).toEqual({
      kind: "available",
      nameservers: ["alexa.ns.cloudflare.com", "lou.ns.cloudflare.com"],
      source: "rdap",
      fetchedAt: new Date(clock).toISOString(),
    });

    // 刷新失败不覆盖旧缓存。
    clock = NOW + 120_000;
    handler = async (domain) => timeoutResult(domain);
    const failedRefresh = await app.inject({
      method: "POST",
      url: "/api/v1/domains/d-wix-2/whois",
      headers,
      payload: { refresh: true },
    });
    expect(failedRefresh.statusCode).toBe(200);
    expect(failedRefresh.json()).toMatchObject({ status: "timeout" });
    const listAfterFailedRefresh = await app.inject({
      method: "GET",
      url: "/api/v1/domains?bucket=all&pageSize=50",
      headers,
    });
    expect(
      (listAfterFailedRefresh.json().items as Array<Record<string, unknown>>).find(
        (item) => item.id === "d-wix-2",
      )?.registryNameservers,
    ).toEqual({
      kind: "available",
      nameservers: ["alexa.ns.cloudflare.com", "lou.ns.cloudflare.com"],
      source: "rdap",
      fetchedAt: new Date(NOW + 60_000).toISOString(),
    });
  });

  it("validates the batch request body", async () => {
    const empty = await app.inject({
      method: "POST",
      url: "/api/v1/domains/registry-nameservers",
      headers,
      payload: { domainIds: [] },
    });
    expect(empty.statusCode).toBe(400);
    const tooMany = await app.inject({
      method: "POST",
      url: "/api/v1/domains/registry-nameservers",
      headers,
      payload: { domainIds: Array.from({ length: 201 }, (_, index) => `id-${index}`) },
    });
    expect(tooMany.statusCode).toBe(400);
  });
});
