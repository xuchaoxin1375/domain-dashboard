import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { WhoisLookupResult } from "@domain-dashboard/shared";
import { afterAll, describe, expect, it, vi } from "vitest";
import { closeDatabase, openDatabase } from "../src/db/client.js";
import { runMigrations } from "../src/db/migrations.js";
import { domains, providerAccounts } from "../src/db/schema.js";
import { RegistryNameserverService } from "../src/domains/registry-nameservers.js";

const dir = mkdtempSync(path.join(tmpdir(), "domain-dashboard-registry-ns-"));
let dbCounter = 0;
const NOW = Date.parse("2026-12-24T10:00:00.000Z");

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

function openTestDatabase() {
  const database = openDatabase(path.join(dir, `registry-ns-${++dbCounter}.sqlite`));
  runMigrations(database);
  return database;
}

function whoisResult(overrides: Partial<WhoisLookupResult> = {}): WhoisLookupResult {
  return {
    domain: "example.com",
    status: "registered",
    source: "rdap",
    tld: "com",
    unicodeName: null,
    punycodeName: null,
    registry: "Example Registry",
    reseller: null,
    registrar: "Example Registrar",
    registrarIanaId: "1234",
    registrarUrl: null,
    registrarEmail: null,
    registrarPhone: null,
    registrarAddress: null,
    statuses: [],
    statusDetails: [],
    holdStatuses: [],
    createdAt: null,
    updatedAt: null,
    expiresAt: null,
    deletionDate: null,
    transferLock: null,
    nameservers: [],
    nameserverDetails: [],
    dnssec: null,
    dsRecords: [],
    privacyEnabled: null,
    abuseEmail: null,
    whoisServer: null,
    rdapServers: [],
    attempts: [],
    errorCode: null,
    errorMessage: null,
    warnings: [],
    fetchedAt: "2026-12-24T09:00:00.000Z",
    durationMs: 100,
    cached: false,
    raw: null,
    ...overrides,
  };
}

function availableResult(domain: string, hosts: string[]): WhoisLookupResult {
  return whoisResult({
    domain,
    nameservers: hosts,
    nameserverDetails: hosts.map((host) => ({ host, ipv4: [], ipv6: [] })),
  });
}

function seedDomain(
  database: ReturnType<typeof openTestDatabase>,
  input: {
    id: string;
    name: string;
    providerId: "wix" | "ultahost" | "spaceship";
    nameserversKnown: boolean;
  },
) {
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
    .onConflictDoNothing()
    .run();
  database.db
    .insert(domains)
    .values({
      id: input.id,
      accountId: "account-1",
      providerId: input.providerId,
      name: input.name,
      unicodeName: null,
      tld: input.name.split(".").pop() ?? "com",
      statusRaw: "ACTIVE",
      statusNorm: "active",
      lifecycle: null,
      expiresAt: null,
      renewalAt: null,
      autoRenew: false,
      locked: false,
      privacy: false,
      nameserversJson: "[]",
      flagsJson: JSON.stringify({ nameserversKnown: input.nameserversKnown }),
      rawJson: "{}",
      lastSyncedAt: new Date(NOW),
      detailSyncedAt: null,
      syncError: null,
    })
    .run();
}

function waitFor(check: () => boolean, attempts = 200): Promise<void> {
  return new Promise((resolve, reject) => {
    const tick = () => {
      if (check()) {
        resolve();
        return;
      }
      if (attempts <= 0) {
        reject(new Error("Timed out waiting for condition"));
        return;
      }
      attempts -= 1;
      setTimeout(tick, 2);
    };
    tick();
  });
}

describe("RegistryNameserverService cache", () => {
  it("stores deterministic results long-term across service instances and never stores failures", () => {
    const database = openTestDatabase();
    try {
      const lookup = vi.fn();
      const first = new RegistryNameserverService(database, { lookup } as never, {
        now: () => NOW,
      });
      expect(first.get("example.com")).toBeNull();
      expect(
        first.rememberLookup(
          "Example.COM",
          availableResult("example.com", ["ns1.example.net", "ns2.example.net", "ns1.example.net"]),
        ),
      ).toEqual({
        kind: "available",
        nameservers: ["ns1.example.net", "ns2.example.net"],
        source: "rdap",
        fetchedAt: "2026-12-24T09:00:00.000Z",
      });
      expect(
        first.rememberLookup(
          "empty.com",
          whoisResult({
            domain: "empty.com",
            source: "whois",
            nameservers: [],
            nameserverDetails: [],
          }),
        ),
      ).toMatchObject({ kind: "empty", nameservers: [], source: "whois" });
      expect(
        first.rememberLookup(
          "free.com",
          whoisResult({
            domain: "free.com",
            status: "not_registered",
            source: "whois",
            nameservers: [],
            nameserverDetails: [],
          }),
        ),
      ).toMatchObject({ kind: "not_registered", nameservers: [], source: "whois" });
      expect(
        first.rememberLookup(
          "example.com",
          whoisResult({ status: "timeout", errorCode: "WHOIS_TIMEOUT", source: null }),
        ),
      ).toBeNull();
      expect(first.get("example.com")).toMatchObject({
        kind: "available",
        nameservers: ["ns1.example.net", "ns2.example.net"],
      });

      // 一年后的新实例仍读取同一缓存，不发起外部查询，也不存在过期/刷新标记。
      const later = new RegistryNameserverService(database, { lookup } as never, {
        now: () => NOW + 365 * 86_400_000,
      });
      const cached = later.getMany(["example.com", "EMPTY.com", "missing.com"]);
      expect(cached.get("example.com")).toEqual({
        kind: "available",
        nameservers: ["ns1.example.net", "ns2.example.net"],
        source: "rdap",
        fetchedAt: "2026-12-24T09:00:00.000Z",
      });
      expect(cached.get("empty.com")?.kind).toBe("empty");
      expect(cached.has("missing.com")).toBe(false);
      expect(lookup).not.toHaveBeenCalled();

      const columns = (
        database.sqlite.prepare("PRAGMA table_info(registry_nameserver_cache)").all() as Array<{
          name: string;
        }>
      ).map((column) => column.name);
      expect(columns).toEqual([
        "domain",
        "kind",
        "nameservers_json",
        "source",
        "fetched_at",
        "updated_at",
      ]);
    } finally {
      closeDatabase(database);
    }
  });

  it("resolves only NS-unknown domains without a cache entry and reuses cache afterwards", async () => {
    const database = openTestDatabase();
    try {
      seedDomain(database, {
        id: "d-wix-1",
        name: "wix-one.com",
        providerId: "wix",
        nameserversKnown: false,
      });
      seedDomain(database, {
        id: "d-wix-2",
        name: "wix-two.com",
        providerId: "wix",
        nameserversKnown: false,
      });
      seedDomain(database, {
        id: "d-wix-3",
        name: "wix-three.com",
        providerId: "wix",
        nameserversKnown: false,
      });
      seedDomain(database, {
        id: "d-ultra",
        name: "ultra.com",
        providerId: "ultahost",
        nameserversKnown: false,
      });
      seedDomain(database, {
        id: "d-space",
        name: "space.com",
        providerId: "spaceship",
        nameserversKnown: true,
      });

      const lookup = vi.fn(async (domain: string) => {
        if (domain === "wix-two.com") return availableResult(domain, ["chuck.ns.cloudflare.com"]);
        if (domain === "wix-three.com") {
          return whoisResult({
            domain,
            status: "not_registered",
            nameservers: [],
            nameserverDetails: [],
          });
        }
        return whoisResult({ domain, status: "timeout", errorCode: "WHOIS_TIMEOUT", source: null });
      });
      const service = new RegistryNameserverService(database, { lookup } as never, {
        now: () => NOW,
        concurrency: 2,
      });
      service.rememberLookup(
        "wix-one.com",
        availableResult("wix-one.com", ["cloe.ns.cloudflare.com"]),
      );
      lookup.mockClear();

      const result = await service.resolve([
        "d-wix-1",
        "d-wix-2",
        "d-wix-3",
        "d-ultra",
        "d-space",
        "missing-id",
      ]);
      expect(result).toEqual([
        {
          domainId: "d-wix-1",
          registryNameservers: {
            kind: "available",
            nameservers: ["cloe.ns.cloudflare.com"],
            source: "rdap",
            fetchedAt: "2026-12-24T09:00:00.000Z",
          },
          errorCode: null,
        },
        {
          domainId: "d-wix-2",
          registryNameservers: {
            kind: "available",
            nameservers: ["chuck.ns.cloudflare.com"],
            source: "rdap",
            fetchedAt: "2026-12-24T09:00:00.000Z",
          },
          errorCode: null,
        },
        {
          domainId: "d-wix-3",
          registryNameservers: {
            kind: "not_registered",
            nameservers: [],
            source: "rdap",
            fetchedAt: "2026-12-24T09:00:00.000Z",
          },
          errorCode: null,
        },
        { domainId: "d-ultra", registryNameservers: null, errorCode: "WHOIS_TIMEOUT" },
      ]);
      expect(lookup.mock.calls.map(([domain]) => domain).sort()).toEqual([
        "ultra.com",
        "wix-three.com",
        "wix-two.com",
      ]);

      // 第二次：已缓存的 wix 域名不再查询；只有先前失败的 ultra.com 重试。
      const again = await service.resolve(["d-wix-1", "d-wix-2", "d-wix-3", "d-ultra", "d-space"]);
      expect(again).toHaveLength(4);
      expect(lookup).toHaveBeenCalledTimes(4);
      expect(lookup.mock.calls.at(-1)?.[0]).toBe("ultra.com");
      expect(again.find((item) => item.domainId === "d-wix-2")?.errorCode).toBeNull();
    } finally {
      closeDatabase(database);
    }
  });

  it("deduplicates concurrent lookups for the same domain and caps batch concurrency at 2", async () => {
    const database = openTestDatabase();
    try {
      seedDomain(database, {
        id: "d-a",
        name: "a.com",
        providerId: "wix",
        nameserversKnown: false,
      });
      seedDomain(database, {
        id: "d-b",
        name: "b.com",
        providerId: "wix",
        nameserversKnown: false,
      });
      seedDomain(database, {
        id: "d-c",
        name: "c.com",
        providerId: "wix",
        nameserversKnown: false,
      });
      seedDomain(database, {
        id: "d-d",
        name: "d.com",
        providerId: "wix",
        nameserversKnown: false,
      });

      const started: string[] = [];
      const releases = new Map<string, () => void>();
      let active = 0;
      let maxActive = 0;
      const lookup = vi.fn(async (domain: string) => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        started.push(domain);
        await new Promise<void>((resolve) => {
          releases.set(domain, resolve);
        });
        active -= 1;
        return availableResult(domain, [`ns1.${domain}`, `ns2.${domain}`]);
      });
      const service = new RegistryNameserverService(database, { lookup } as never, {
        now: () => NOW,
        concurrency: 2,
      });

      const first = service.resolve(["d-a", "d-b", "d-c", "d-d"]);
      const duplicate = service.resolve(["d-a"]);
      await waitFor(() => started.length === 2);
      expect(active).toBe(2);
      expect(maxActive).toBe(2);
      expect(lookup).toHaveBeenCalledTimes(2);

      releases.get("a.com")?.();
      releases.get("b.com")?.();
      await waitFor(() => started.length === 4);
      // a.com 的并发补齐复用了同一 in-flight 查询，没有被第二次调用。
      expect(lookup.mock.calls.filter(([domain]) => domain === "a.com")).toHaveLength(1);
      releases.get("c.com")?.();
      releases.get("d.com")?.();

      const [firstResult, duplicateResult] = await Promise.all([first, duplicate]);
      expect(firstResult.map((item) => item.domainId)).toEqual(["d-a", "d-b", "d-c", "d-d"]);
      expect(duplicateResult).toHaveLength(1);
      expect(duplicateResult[0]?.registryNameservers?.nameservers).toEqual([
        "ns1.a.com",
        "ns2.a.com",
      ]);
      expect(lookup).toHaveBeenCalledTimes(4);
      expect(maxActive).toBe(2);
    } finally {
      closeDatabase(database);
    }
  });
});
