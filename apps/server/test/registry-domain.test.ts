import type {
  DomainSummary,
  RegistryDomainSnapshot,
  WhoisLookupResult,
} from "@domain-dashboard/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type AppDatabase, closeDatabase, openDatabase } from "../src/db/client.js";
import { runMigrations } from "../src/db/migrations.js";
import {
  domains,
  providerAccounts,
  registryDomainCache,
  registryNameserverCache,
} from "../src/db/schema.js";
import {
  REGISTRY_AUTO_COOLDOWN_CODE,
  RegistryDomainService,
} from "../src/domains/registry-domain.js";

const START = Date.parse("2026-12-26T09:00:00.000Z");

function lookupResult(overrides: Partial<WhoisLookupResult> = {}): WhoisLookupResult {
  return {
    domain: "example.com",
    status: "registered",
    source: "rdap",
    tld: "com",
    unicodeName: null,
    punycodeName: null,
    registry: "Verisign",
    reseller: null,
    registrar: "Example Registrar",
    registrarIanaId: "376",
    registrarUrl: "https://registrar.example",
    registrarEmail: "support@registrar.example",
    registrarPhone: null,
    registrarAddress: null,
    statuses: ["clientTransferProhibited"],
    statusDetails: [{ status: "clientTransferProhibited", description: "Locked", raw: "raw" }],
    holdStatuses: [],
    createdAt: "2020-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    expiresAt: "2027-01-01T00:00:00.000Z",
    deletionDate: null,
    transferLock: true,
    nameservers: ["ns1.registry.example", "ns2.registry.example"],
    nameserverDetails: [
      { host: "ns1.registry.example", ipv4: ["192.0.2.1"], ipv6: [] },
      { host: "ns2.registry.example", ipv4: [], ipv6: [] },
    ],
    dnssec: true,
    dsRecords: [],
    privacyEnabled: false,
    abuseEmail: null,
    whoisServer: null,
    rdapServers: ["https://rdap.verisign.com/com/v1/"],
    attempts: [],
    errorCode: null,
    errorMessage: null,
    warnings: [],
    fetchedAt: new Date(START).toISOString(),
    durationMs: 120,
    cached: false,
    raw: { format: "rdap_json", text: '{"secret":"must not persist"}' },
    ...overrides,
  };
}

function failedLookup(domain: string, status: WhoisLookupResult["status"]): WhoisLookupResult {
  return lookupResult({
    domain,
    status,
    source: null,
    tld: "com",
    registry: null,
    registrar: null,
    statuses: [],
    statusDetails: [],
    expiresAt: null,
    transferLock: null,
    nameservers: [],
    nameserverDetails: [],
    dnssec: null,
    privacyEnabled: null,
    raw: null,
    errorCode: status === "timeout" ? "timeout" : "failed",
    errorMessage: status === "timeout" ? "查询超时" : "查询失败",
  });
}

interface FixtureDomain {
  id: string;
  name: string;
  provider?: DomainSummary["provider"];
  expiresAt?: Date | null;
  nameservers?: Array<{ host: string }>;
  nameserversKnown?: boolean;
  accountStatus?: "connected" | "error" | "unknown";
  accountLastErrorCode?: string | null;
  accountId?: string;
}

function addDomain(database: AppDatabase, fixture: FixtureDomain): void {
  const accountId = fixture.accountId ?? `acc-${fixture.id}`;
  database.db
    .insert(providerAccounts)
    .values({
      id: accountId,
      providerId: fixture.provider ?? "spaceship",
      kind: "live",
      label: `Account ${accountId}`,
      mode: "live",
      credentialsCiphertext: "ciphertext",
      status: fixture.accountStatus ?? "connected",
      lastErrorCode: fixture.accountLastErrorCode ?? null,
      createdAt: new Date(START),
      updatedAt: new Date(START),
    })
    .onConflictDoNothing()
    .run();
  database.db
    .insert(domains)
    .values({
      id: fixture.id,
      accountId,
      providerId: fixture.provider ?? "spaceship",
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

describe("RegistryDomainService", () => {
  let database: AppDatabase;
  let now: number;

  beforeEach(() => {
    database = openDatabase(":memory:");
    runMigrations(database);
    now = START;
  });

  afterEach(() => {
    closeDatabase(database);
  });

  it("persists deterministic snapshots without raw or cached and re-reads across instances", () => {
    const service = new RegistryDomainService(
      database,
      { lookup: async () => lookupResult() },
      { now: () => now },
    );
    const saved = service.rememberLookup("Example.COM", lookupResult());
    expect(saved).toMatchObject({
      domain: "example.com",
      status: "registered",
      partial: false,
      fetchedAt: new Date(START).toISOString(),
    });
    expect(saved).not.toHaveProperty("raw");
    expect(saved).not.toHaveProperty("cached");

    const row = database.db.select().from(registryDomainCache).get();
    expect(row?.domain).toBe("example.com");
    expect(row?.snapshotJson).not.toContain("must not persist");
    const persisted = JSON.parse(row?.snapshotJson ?? "{}") as Record<string, unknown>;
    expect(persisted).not.toHaveProperty("raw");
    expect(persisted).not.toHaveProperty("cached");

    now = START + 365 * 24 * 60 * 60 * 1000;
    const restarted = new RegistryDomainService(
      database,
      { lookup: async () => Promise.reject(new Error("must not query")) },
      { now: () => now },
    );
    expect(restarted.getSnapshot("example.com")).toMatchObject({
      status: "registered",
      nameservers: ["ns1.registry.example", "ns2.registry.example"],
      fetchedAt: new Date(START).toISOString(),
    });
    expect(restarted.getSummary("EXAMPLE.COM")).toMatchObject({
      status: "registered",
      transferLock: true,
      dnssec: true,
    });
  });

  it("uses the old nameserver cache as a partial snapshot and prefers the new table", () => {
    database.db
      .insert(registryNameserverCache)
      .values({
        domain: "old.com",
        kind: "available",
        nameserversJson: JSON.stringify(["ns1.old.example", "ns2.old.example"]),
        source: "whois",
        fetchedAt: new Date("2026-12-20T00:00:00.000Z"),
        updatedAt: new Date("2026-12-20T00:00:00.000Z"),
      })
      .run();
    database.db
      .insert(registryNameserverCache)
      .values({
        domain: "notreg.com",
        kind: "not_registered",
        nameserversJson: "[]",
        source: "rdap",
        fetchedAt: new Date("2026-12-21T00:00:00.000Z"),
        updatedAt: new Date("2026-12-21T00:00:00.000Z"),
      })
      .run();
    const service = new RegistryDomainService(
      database,
      { lookup: async () => Promise.reject(new Error("must not query")) },
      { now: () => now },
    );
    expect(service.getSnapshot("old.com")).toMatchObject({
      status: "registered",
      partial: true,
      nameservers: ["ns1.old.example", "ns2.old.example"],
      source: "whois",
      registrar: null,
      expiresAt: null,
    });
    expect(service.getSnapshot("notreg.com")).toMatchObject({
      status: "not_registered",
      partial: true,
    });
    expect(service.getSummary("old.com")).toMatchObject({
      status: "registered",
      partial: true,
      nameservers: ["ns1.old.example", "ns2.old.example"],
    });

    service.rememberLookup("old.com", lookupResult({ domain: "old.com" }));
    const full = service.getSnapshot("old.com");
    expect(full?.partial).toBe(false);
    expect(full?.registrar).toBe("Example Registrar");
    expect(database.db.select().from(registryNameserverCache).all()).toHaveLength(2);
  });

  it("resolves only missing fallback candidates, reuses snapshots and dedupes concurrent domains", async () => {
    addDomain(database, { id: "d-fallback", name: "fallback.com", expiresAt: null });
    addDomain(database, { id: "d-cached", name: "cached.com", expiresAt: null });
    addDomain(database, { id: "d-healthy", name: "healthy.com" });
    addDomain(database, {
      id: "d-account",
      name: "account-error.com",
      accountStatus: "error",
      accountLastErrorCode: "PROVIDER_AUTH",
    });
    addDomain(database, {
      id: "d-dup-a",
      name: "dup.com",
      accountId: "acc-a",
      expiresAt: null,
    });
    addDomain(database, {
      id: "d-dup-b",
      name: "dup.com",
      accountId: "acc-b",
      expiresAt: null,
    });

    const calls: string[] = [];
    const lookup = vi.fn(async (domain: string) => {
      calls.push(domain);
      return lookupResult({ domain });
    });
    const service = new RegistryDomainService(database, { lookup }, { now: () => now });
    service.rememberLookup("cached.com", lookupResult({ domain: "cached.com" }));

    const items = await service.resolve([
      "missing-id",
      "d-healthy",
      "d-cached",
      "d-fallback",
      "d-account",
      "d-dup-a",
      "d-dup-b",
    ]);
    expect(calls.sort()).toEqual(["account-error.com", "dup.com", "fallback.com"]);
    expect(items.map((item) => item.domainId).sort()).toEqual(
      ["d-account", "d-cached", "d-dup-a", "d-dup-b", "d-fallback"].sort(),
    );
    const byId = new Map(items.map((item) => [item.domainId, item]));
    expect(byId.get("d-cached")).toMatchObject({
      errorCode: null,
      registryDomain: { status: "registered", registrar: "Example Registrar" },
    });
    expect(byId.get("d-fallback")).toMatchObject({
      errorCode: null,
      registryDomain: { status: "registered" },
    });
    expect(byId.get("d-account")).toMatchObject({ errorCode: null });
    expect(byId.get("d-dup-a")?.registryDomain).toEqual(byId.get("d-dup-b")?.registryDomain);
    expect(lookup).toHaveBeenCalledTimes(3);
    expect(lookup.mock.calls.filter(([domain]) => domain === "dup.com")).toHaveLength(1);
    expect(service.getSnapshot("healthy.com")).toBeNull();
    expect(service.getSnapshot("fallback.com")).not.toHaveProperty("raw");

    const again = await service.resolve(["d-fallback", "d-cached"]);
    expect(again.map((item) => item.errorCode)).toEqual([null, null]);
    expect(lookup).toHaveBeenCalledTimes(3);
  });

  it("limits external concurrency to two and dedupes in-flight calls for the same domain", async () => {
    for (const [index, name] of ["one.com", "two.com", "three.com", "four.com"].entries()) {
      addDomain(database, { id: `d-${index}`, name, expiresAt: null });
    }
    let active = 0;
    let maxActive = 0;
    const pending = new Map<string, () => void>();
    const lookup = vi.fn((domain: string) => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      return new Promise<WhoisLookupResult>((resolve) => {
        pending.set(domain, () => {
          pending.delete(domain);
          active -= 1;
          resolve(lookupResult({ domain }));
        });
      });
    });
    const service = new RegistryDomainService(
      database,
      { lookup },
      { now: () => now, concurrency: 2 },
    );
    const batch = service.resolve(["d-0", "d-1", "d-2", "d-3"]);
    const released = new Set<string>();
    while (released.size < 4) {
      await vi.waitFor(() => expect(pending.size).toBeGreaterThan(0));
      for (const domain of [...pending.keys()]) {
        released.add(domain);
        pending.get(domain)?.();
      }
    }
    const items = await batch;
    expect(items).toHaveLength(4);
    expect(lookup).toHaveBeenCalledTimes(4);
    expect(maxActive).toBe(2);

    addDomain(database, { id: "d-same", name: "same.com", expiresAt: null });
    const sameLookup = vi.fn(async (domain: string) => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      return lookupResult({ domain });
    });
    const sameService = new RegistryDomainService(
      database,
      { lookup: sameLookup },
      { now: () => now },
    );
    const [firstItems, secondItems] = await Promise.all([
      sameService.resolve(["d-same"]),
      sameService.resolve(["d-same"]),
    ]);
    expect(firstItems[0]?.registryDomain?.status).toBe("registered");
    expect(secondItems[0]?.registryDomain?.status).toBe("registered");
    expect(sameLookup).toHaveBeenCalledTimes(1);
  });

  it("records failures without overwriting snapshots and applies a 30 minute cooldown", async () => {
    addDomain(database, { id: "d-fail", name: "fail.com", expiresAt: null });
    addDomain(database, { id: "d-throw", name: "throw.com", expiresAt: null });
    let shouldFail = true;
    const lookup = vi.fn(async (domain: string) => {
      if (domain === "throw.com") throw new Error("network down");
      return shouldFail
        ? failedLookup(domain, "timeout")
        : lookupResult({ domain, fetchedAt: new Date(now).toISOString() });
    });
    const service = new RegistryDomainService(
      database,
      { lookup },
      { now: () => now, cooldownMs: 30 * 60 * 1000 },
    );

    const failed = await service.resolve(["d-fail", "d-throw"]);
    expect(failed).toEqual([
      { domainId: "d-fail", registryDomain: null, errorCode: "timeout" },
      { domainId: "d-throw", registryDomain: null, errorCode: "REGISTRY_DOMAIN_LOOKUP_FAILED" },
    ]);
    expect(service.getSnapshot("fail.com")).toBeNull();
    expect(lookup).toHaveBeenCalledTimes(2);

    now += 29 * 60 * 1000;
    const cooling = await service.resolve(["d-fail"]);
    expect(cooling).toEqual([
      { domainId: "d-fail", registryDomain: null, errorCode: REGISTRY_AUTO_COOLDOWN_CODE },
    ]);
    expect(lookup).toHaveBeenCalledTimes(2);

    now += 2 * 60 * 1000;
    shouldFail = false;
    const recovered = await service.resolve(["d-fail"]);
    expect(recovered[0]).toMatchObject({
      domainId: "d-fail",
      errorCode: null,
      registryDomain: { status: "registered" },
    });
    expect(lookup).toHaveBeenCalledTimes(3);

    const persisted = service.getSnapshot("fail.com");
    expect(persisted?.fetchedAt).toBe(new Date(now).toISOString());
    service.rememberLookup("fail.com", failedLookup("fail.com", "failed"));
    expect(service.getSnapshot("fail.com")).toEqual(persisted);
    expect(service.getSnapshot("fail.com")?.fetchedAt).toBe(persisted?.fetchedAt);
  });

  it("does not overwrite an existing snapshot with a failed manual lookup", () => {
    const service = new RegistryDomainService(
      database,
      { lookup: async () => failedLookup("example.com", "timeout") },
      { now: () => now },
    );
    const saved = service.rememberLookup("example.com", lookupResult());
    expect(saved).not.toBeNull();
    now += 60_000;
    expect(
      service.rememberLookup("example.com", failedLookup("example.com", "timeout")),
    ).toBeNull();
    const snapshot: RegistryDomainSnapshot | null = service.getSnapshot("example.com");
    expect(snapshot).toEqual(saved);
    expect(snapshot?.fetchedAt).toBe(new Date(START).toISOString());
  });
});
