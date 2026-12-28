import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  domainFacetsResponseSchema,
  domainFilterQuerySchema,
  domainListQuerySchema,
} from "@domain-dashboard/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type AppDatabase, closeDatabase, openDatabase } from "../src/db/client.js";
import { runMigrations } from "../src/db/migrations.js";
import { domains, providerAccounts } from "../src/db/schema.js";
import {
  getDomainFacets,
  getStats,
  listAllDomainsForExport,
  listDomains,
} from "../src/domains/query.js";

const dir = mkdtempSync(path.join(tmpdir(), "domain-dashboard-search-"));
let database: AppDatabase;
const NOW = new Date();

function insertAccount() {
  database.db
    .insert(providerAccounts)
    .values({
      id: "a-search",
      providerId: "spaceship",
      kind: "live",
      label: "Search Account",
      mode: "read_write",
      credentialsCiphertext: "test",
      capabilitiesJson: "{}",
      status: "connected",
      syncPaused: false,
      lastErrorCode: null,
      lastErrorMessage: null,
      lastErrorAt: null,
      lastCheckedAt: NOW,
      lastListSyncAt: NOW,
      createdAt: NOW,
      updatedAt: NOW,
    })
    .run();
}

function insertDomain(input: { id: string; name: string; tld?: string; unicodeName?: string }) {
  database.db
    .insert(domains)
    .values({
      id: input.id,
      accountId: "a-search",
      providerId: "spaceship",
      name: input.name,
      unicodeName: input.unicodeName ?? null,
      tld: input.tld ?? "com",
      statusRaw: "active",
      statusNorm: "active",
      expiresAt: new Date(NOW.getTime() + 365 * 86_400_000),
      autoRenew: true,
      locked: true,
      privacy: true,
      nameserversJson: "[]",
      flagsJson: "{}",
      rawJson: "{}",
      lastSyncedAt: NOW,
      detailSyncedAt: NOW,
    })
    .run();
}

function list(values: Record<string, string | number | string[]> = {}) {
  return listDomains(
    database,
    domainListQuerySchema.parse({ bucket: "all", pageSize: 200, ...values }),
  );
}

function ids(values: Record<string, string | number | string[]> = {}): string[] {
  return list(values)
    .items.map((item) => item.id)
    .sort();
}

beforeAll(() => {
  database = openDatabase(path.join(dir, "search.sqlite"));
  runMigrations(database);
  insertAccount();
  insertDomain({ id: "d-baidu", name: "baidu.com" });
  insertDomain({ id: "d-www-baidu", name: "www.baidu.com" });
  insertDomain({ id: "d-api-baidu", name: "api.baidu.com" });
  insertDomain({
    id: "d-unicode",
    name: "xn--fsqu00a.xn--0zwm56d",
    tld: "xn--0zwm56d",
    unicodeName: "例子.测试",
  });
  insertDomain({ id: "d-example", name: "example.com" });
});

afterAll(() => {
  if (database) closeDatabase(database);
  rmSync(dir, { recursive: true, force: true });
});

describe("domain search normalization", () => {
  it("normalizes top-level q across list, facets, stats and filtered export", () => {
    const result = list({ q: "https://www.baidu.com/path?x=1" });
    expect(result.total).toBe(3);
    expect(result.items.map((item) => item.id).sort()).toEqual([
      "d-api-baidu",
      "d-baidu",
      "d-www-baidu",
    ]);

    const facets = domainFacetsResponseSchema.parse(
      getDomainFacets(
        database,
        domainFilterQuerySchema.parse({
          bucket: "all",
          q: "https://www.baidu.com/path?x=1",
        }),
      ),
    );
    expect(facets.status).toEqual([{ value: "active", count: 3 }]);
    expect(facets.provider).toEqual([{ value: "spaceship", count: 3 }]);

    const stats = getStats(
      database,
      domainListQuerySchema.parse({ bucket: "all", q: "https://www.baidu.com/path?x=1" }),
    );
    expect(stats.total).toBe(3);
    expect(stats.byProvider).toEqual([{ provider: "spaceship", count: 3 }]);

    const exported = listAllDomainsForExport(
      database,
      domainListQuerySchema.parse({ bucket: "all", q: "https://www.baidu.com/path?x=1" }),
    );
    expect(exported.map((record) => record.domain.id).sort()).toEqual([
      "d-api-baidu",
      "d-baidu",
      "d-www-baidu",
    ]);
  });

  it("matches both name and unicodeName, while keeping invalid and wildcard input literal", () => {
    expect(ids({ q: "例子" })).toEqual(["d-unicode"]);
    expect(ids({ q: "https://例子.测试/path" })).toEqual(["d-unicode"]);
    expect(ids({ q: "xn--fsqu00a.xn--0zwm56d" })).toEqual(["d-unicode"]);
    expect(ids({ q: "BAIDU.COM" })).toEqual(["d-api-baidu", "d-baidu", "d-www-baidu"]);
    expect(ids({ q: "www.com" })).toEqual([]);
    expect(ids({ q: "https://" })).toEqual([]);
    expect(ids({ q: "%" })).toEqual([]);
    expect(ids({ q: "_" })).toEqual([]);
  });

  it("normalizes domain conditions for all operators and leaves other fields unchanged", () => {
    expect(ids({ condition: ["domain:equals:https://www.baidu.com/path"] })).toEqual(["d-baidu"]);
    expect(ids({ condition: ["domain:startsWith:HTTPS://WWW.BAIDU.COM:443/"] })).toEqual([
      "d-baidu",
    ]);
    expect(
      ids({
        condition: ["domain:contains:https://baidu.com/"],
      }),
    ).toEqual(["d-api-baidu", "d-baidu", "d-www-baidu"]);
    expect(ids({ condition: ["domain:endsWith:https://www.baidu.com/"] })).toEqual([
      "d-api-baidu",
      "d-baidu",
      "d-www-baidu",
    ]);
    expect(ids({ condition: ["domain:contains:https://例子.测试/"] })).toEqual(["d-unicode"]);
    expect(ids({ condition: ["domain:contains:https://"] })).toEqual([]);
    expect(
      ids({
        condition: ["domain:equals:https://www.baidu.com/", "provider:equals:spaceship"],
        match: "all",
      }),
    ).toEqual(["d-baidu"]);
    expect(
      ids({
        q: "https://www.baidu.com/path",
        condition: ["domain:equals:https://api.baidu.com/"],
      }),
    ).toEqual(["d-api-baidu"]);
    expect(ids({ condition: ["provider:equals:hostinger"] })).toEqual([]);

    const normalizedCondition = "domain:equals:https://www.baidu.com/path";
    const facets = domainFacetsResponseSchema.parse(
      getDomainFacets(
        database,
        domainFilterQuerySchema.parse({ bucket: "all", condition: [normalizedCondition] }),
      ),
    );
    expect(facets.status).toEqual([{ value: "active", count: 1 }]);
    expect(facets.provider).toEqual([{ value: "spaceship", count: 1 }]);
    const stats = getStats(
      database,
      domainListQuerySchema.parse({ bucket: "all", condition: [normalizedCondition] }),
    );
    expect(stats.total).toBe(1);
    const exported = listAllDomainsForExport(
      database,
      domainListQuerySchema.parse({
        bucket: "all",
        condition: ["domain:contains:https://baidu.com/"],
      }),
    );
    expect(exported.map((record) => record.domain.id).sort()).toEqual([
      "d-api-baidu",
      "d-baidu",
      "d-www-baidu",
    ]);
  });
});
