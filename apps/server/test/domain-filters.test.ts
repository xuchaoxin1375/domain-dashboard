import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  type DomainFilterQuery,
  type DomainListQuery,
  domainFacetsResponseSchema,
  domainFilterQuerySchema,
  domainListQuerySchema,
} from "@domain-dashboard/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type AppDatabase, closeDatabase, openDatabase } from "../src/db/client.js";
import { runMigrations } from "../src/db/migrations.js";
import { domains, providerAccounts } from "../src/db/schema.js";
import { getDomainFacets, listAllDomainsForExport, listDomains } from "../src/domains/query.js";

const dir = mkdtempSync(path.join(tmpdir(), "domain-dashboard-filters-"));
let database: AppDatabase;
const NOW = new Date();

function insertAccount(input: {
  id: string;
  providerId: string;
  label: string;
  status: string;
  lastErrorCode: string | null;
}) {
  database.db
    .insert(providerAccounts)
    .values({
      id: input.id,
      providerId: input.providerId,
      kind: "live",
      label: input.label,
      mode: "read_write",
      credentialsCiphertext: "test",
      capabilitiesJson: "{}",
      status: input.status,
      syncPaused: false,
      lastErrorCode: input.lastErrorCode,
      lastErrorMessage: input.lastErrorCode ? "request not authorized" : null,
      lastErrorAt: input.lastErrorCode ? NOW : null,
      lastCheckedAt: NOW,
      lastListSyncAt: NOW,
      createdAt: NOW,
      updatedAt: NOW,
    })
    .run();
}

function insertDomain(input: {
  id: string;
  accountId: string;
  providerId: string;
  name: string;
  statusNorm: string;
  expiresAt: Date | null;
}) {
  database.db
    .insert(domains)
    .values({
      id: input.id,
      accountId: input.accountId,
      providerId: input.providerId,
      name: input.name,
      tld: "com",
      statusRaw: input.statusNorm,
      statusNorm: input.statusNorm,
      expiresAt: input.expiresAt,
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

function listQuery(values: Record<string, string | string[] | number> = {}): DomainListQuery {
  return domainListQuerySchema.parse(values);
}

function facetQuery(values: Record<string, string | string[] | number> = {}): DomainFilterQuery {
  return domainFilterQuerySchema.parse(values);
}

function daysFromNow(days: number): Date {
  return new Date(NOW.getTime() + days * 86_400_000);
}

beforeAll(() => {
  database = openDatabase(path.join(dir, "filters.sqlite"));
  runMigrations(database);

  insertAccount({
    id: "a-spaceship-normal",
    providerId: "spaceship",
    label: "Spaceship Normal",
    status: "connected",
    lastErrorCode: null,
  });
  insertAccount({
    id: "a-hostinger-normal",
    providerId: "hostinger",
    label: "Hostinger Normal",
    status: "connected",
    lastErrorCode: null,
  });
  insertAccount({
    id: "a-spaceship-blocked",
    providerId: "spaceship",
    label: "Spaceship Blocked",
    status: "error",
    lastErrorCode: "PROVIDER_AUTH",
  });
  insertAccount({
    id: "a-hostinger-error",
    providerId: "hostinger",
    label: "Hostinger Error",
    status: "error",
    lastErrorCode: "PROVIDER_ERROR",
  });

  insertDomain({
    id: "d-active",
    accountId: "a-spaceship-normal",
    providerId: "spaceship",
    name: "active.com",
    statusNorm: "active",
    expiresAt: daysFromNow(365),
  });
  insertDomain({
    id: "d-expired",
    accountId: "a-spaceship-normal",
    providerId: "spaceship",
    name: "expired.com",
    statusNorm: "expired",
    expiresAt: daysFromNow(-1),
  });
  insertDomain({
    id: "d-expiring-5d",
    accountId: "a-hostinger-normal",
    providerId: "hostinger",
    name: "expiring-5d.com",
    statusNorm: "expiring",
    expiresAt: daysFromNow(5),
  });
  insertDomain({
    id: "d-expiring-20d",
    accountId: "a-hostinger-error",
    providerId: "hostinger",
    name: "expiring-20d.com",
    statusNorm: "expiring",
    expiresAt: daysFromNow(20),
  });
  insertDomain({
    id: "d-blocked-active",
    accountId: "a-spaceship-blocked",
    providerId: "spaceship",
    name: "blocked-active.com",
    statusNorm: "active",
    expiresAt: daysFromNow(365),
  });
  insertDomain({
    id: "d-blocked-grace",
    accountId: "a-spaceship-blocked",
    providerId: "spaceship",
    name: "blocked-grace.com",
    statusNorm: "grace",
    expiresAt: daysFromNow(-1),
  });
});

afterAll(() => {
  if (database) closeDatabase(database);
  rmSync(dir, { recursive: true, force: true });
});

describe("domain multi-value filters", () => {
  it("combines values with OR inside a field and AND across fields", () => {
    const statuses = listDomains(
      database,
      listQuery({ status: ["active", "expired"], pageSize: 200 }),
    );
    expect(statuses.items.map((item) => item.id).sort()).toEqual(["d-active", "d-expired"]);

    const both = listDomains(
      database,
      listQuery({
        status: ["active", "expired"],
        provider: ["spaceship"],
        pageSize: 200,
      }),
    );
    expect(both.items.map((item) => item.id).sort()).toEqual(["d-active", "d-expired"]);

    const hostinger = listDomains(
      database,
      listQuery({
        status: ["active", "expired", "expiring"],
        provider: ["hostinger"],
        pageSize: 200,
      }),
    );
    expect(hostinger.items.map((item) => item.id).sort()).toEqual([
      "d-expiring-20d",
      "d-expiring-5d",
    ]);

    const accounts = listDomains(
      database,
      listQuery({
        accountDisplayStatus: ["normal", "error"],
        bucket: "all",
        pageSize: 200,
      }),
    );
    expect(accounts.items.map((item) => item.id).sort()).toEqual([
      "d-active",
      "d-expired",
      "d-expiring-20d",
      "d-expiring-5d",
    ]);

    const expiry = listDomains(database, listQuery({ expiry: ["expired", "7d"], pageSize: 200 }));
    expect(expiry.items.map((item) => item.id).sort()).toEqual(["d-expired", "d-expiring-5d"]);
  });

  it("keeps export filtering on the same multi-value semantics", () => {
    const exported = listAllDomainsForExport(
      database,
      listQuery({
        status: ["active", "expired"],
        provider: ["spaceship"],
        pageSize: 200,
      }),
    );
    expect(exported.map((record) => record.domain.id).sort()).toEqual(["d-active", "d-expired"]);
  });

  it("applies Cloudflare condition layers with text/enum/expiry semantics and AND/OR", () => {
    const domainsFor = (overrides: Parameters<typeof listQuery>[0]) =>
      listDomains(database, listQuery({ bucket: "all", pageSize: 200, ...overrides }))
        .items.map((item) => item.id)
        .sort();

    expect(
      domainsFor({
        condition: ["domain:startsWith:ACTIVE", "provider:equals:spaceship"],
        match: "all",
      }),
    ).toEqual(["d-active"]);
    expect(
      domainsFor({
        condition: ["domain:endsWith:BLOCKED-ACTIVE.COM"],
        match: "all",
      }),
    ).toEqual(["d-blocked-active"]);
    expect(
      domainsFor({
        condition: ["domain:contains:EXPIRING", "status:equals:expired"],
        match: "any",
      }),
    ).toEqual(["d-expired", "d-expiring-20d", "d-expiring-5d"]);
    expect(
      domainsFor({
        condition: ["accountStatus:equals:auth_failed"],
      }),
    ).toEqual(["d-blocked-active", "d-blocked-grace"]);
    expect(
      domainsFor({
        condition: ["account:equals:a-hostinger-error", "expiry:equals:30d"],
        match: "all",
      }),
    ).toEqual(["d-expiring-20d"]);
    expect(
      domainsFor({
        condition: ["expiry:equals:7d"],
      }),
    ).toEqual(["d-expiring-5d"]);
  });

  it("intersects Excel column filters with Cloudflare conditions and keeps both layers", () => {
    const active = listDomains(
      database,
      listQuery({
        status: ["active"],
        provider: ["spaceship"],
        condition: ["domain:contains:blocked"],
        bucket: "all",
        pageSize: 200,
      }),
    );
    expect(active.items.map((item) => item.id)).toEqual(["d-blocked-active"]);

    const emptyIntersection = listDomains(
      database,
      listQuery({
        expiry: ["7d"],
        condition: ["expiry:equals:expired"],
        bucket: "all",
        pageSize: 200,
      }),
    );
    expect(emptyIntersection.items).toEqual([]);

    const exported = listAllDomainsForExport(
      database,
      listQuery({
        provider: ["hostinger"],
        condition: ["domain:contains:expiring", "status:equals:expiring"],
        match: "all",
        pageSize: 200,
      }),
    );
    expect(exported.map((record) => record.domain.id).sort()).toEqual([
      "d-expiring-20d",
      "d-expiring-5d",
    ]);
  });
});

describe("domain facets", () => {
  it("counts each field under other filters while excluding its own field", () => {
    const facets = domainFacetsResponseSchema.parse(
      getDomainFacets(database, facetQuery({ provider: ["spaceship"] })),
    );

    // 注册商计数排除 provider 自身，因此仍能看到另一个可追加的注册商。
    expect(facets.provider).toEqual([
      { value: "spaceship", count: 2 },
      { value: "hostinger", count: 2 },
    ]);
    // 其他字段遵循 provider=spaceship 与默认 active 分类（排除认证失败账号）。
    expect(facets.status).toEqual([
      { value: "active", count: 1 },
      { value: "expired", count: 1 },
    ]);
    expect(facets.accountDisplayStatus).toEqual([{ value: "normal", count: 2 }]);
    expect(facets.accountId).toEqual([{ value: "a-spaceship-normal", count: 2 }]);
    expect(facets.expiry).toEqual([{ value: "expired", count: 1 }]);
  });

  it("keeps all options for the filtered field visible when that field is applied", () => {
    const facets = domainFacetsResponseSchema.parse(
      getDomainFacets(database, facetQuery({ status: ["expired"], provider: ["spaceship"] })),
    );
    // status 计数排除 status 自身，但遵循 provider=spaceship：已选 expired 仍可见，也可追加 active。
    expect(facets.status).toEqual([
      { value: "active", count: 1 },
      { value: "expired", count: 1 },
    ]);
    // 其他字段遵循 status=expired 与 provider=spaceship。
    expect(facets.provider).toEqual([{ value: "spaceship", count: 1 }]);
  });

  it("handles overlapping expiry windows and account display status under bucket=all", () => {
    const expiryFacets = domainFacetsResponseSchema.parse(
      getDomainFacets(database, facetQuery({ expiry: ["expired"] })),
    );
    // expiry 计数排除自身，故仍保留所有可追加窗口；7d 同时落入 14d/30d，20 天后到期仅落入 30d。
    expect(expiryFacets.expiry).toEqual([
      { value: "expired", count: 1 },
      { value: "7d", count: 1 },
      { value: "14d", count: 1 },
      { value: "30d", count: 2 },
    ]);

    const accountFacets = domainFacetsResponseSchema.parse(
      getDomainFacets(database, facetQuery({ bucket: "all" })),
    );
    expect(accountFacets.accountDisplayStatus).toEqual([
      { value: "normal", count: 3 },
      { value: "auth_failed", count: 2 },
      { value: "error", count: 1 },
    ]);
  });

  it("counts facets under Cloudflare conditions and excludes only the current Excel field", () => {
    const conditionOnly = domainFacetsResponseSchema.parse(
      getDomainFacets(
        database,
        facetQuery({
          condition: ["status:equals:active"],
          bucket: "all",
        }),
      ),
    );
    expect(conditionOnly.status).toEqual([{ value: "active", count: 2 }]);
    expect(conditionOnly.provider).toEqual([{ value: "spaceship", count: 2 }]);
    expect(conditionOnly.accountDisplayStatus).toEqual([
      { value: "normal", count: 1 },
      { value: "auth_failed", count: 1 },
    ]);

    const layered = domainFacetsResponseSchema.parse(
      getDomainFacets(
        database,
        facetQuery({
          provider: ["spaceship"],
          condition: ["status:equals:active"],
          bucket: "all",
        }),
      ),
    );
    // provider 分面排除 Excel provider 自身，但条件层 status=active 始终保留。
    expect(layered.provider).toEqual([{ value: "spaceship", count: 2 }]);
    // status 分面没有 Excel status 选择；两层同时生效（provider=spaceship + status=active）。
    expect(layered.status).toEqual([{ value: "active", count: 2 }]);
    expect(layered.accountDisplayStatus).toEqual([
      { value: "normal", count: 1 },
      { value: "auth_failed", count: 1 },
    ]);
  });
});
