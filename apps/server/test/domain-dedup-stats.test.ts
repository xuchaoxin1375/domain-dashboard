import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { DomainListQuery, ProviderId } from "@domain-dashboard/shared";
import { domainListQuerySchema, statsSummarySchema } from "@domain-dashboard/shared";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type AppDatabase, closeDatabase, openDatabase } from "../src/db/client.js";
import { runMigrations } from "../src/db/migrations.js";
import { domains, providerAccounts } from "../src/db/schema.js";
import {
  countDomainBuckets,
  countDomainsByAccount,
  getDomainFacets,
  getStats,
  listDomains,
} from "../src/domains/query.js";
import { updateSettings } from "../src/settings/service.js";

const dir = mkdtempSync(path.join(tmpdir(), "domain-dashboard-dedup-stats-"));
let database: AppDatabase;
const DAY = 86_400_000;
const BASE_NOW = Date.now();
const AT = (timestamp: string) => new Date(timestamp);

function insertAccount(input: {
  id: string;
  label: string;
  providerId: ProviderId;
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
      lastErrorAt: input.lastErrorCode ? AT("2026-12-25T00:00:00.000Z") : null,
      lastCheckedAt: AT("2026-12-25T00:00:00.000Z"),
      lastListSyncAt: AT("2026-12-25T00:00:00.000Z"),
      createdAt: AT("2026-12-25T00:00:00.000Z"),
      updatedAt: AT("2026-12-25T00:00:00.000Z"),
    })
    .run();
}

function insertDomain(input: {
  id: string;
  accountId: string;
  providerId: ProviderId;
  name: string;
  tld?: string;
  statusNorm: string;
  expiresInDays?: number | null;
  lastSyncedAt: string;
  autoRenew?: boolean;
  locked?: boolean;
  privacy?: boolean;
  flagsJson?: string;
}) {
  const tld = input.tld ?? input.name.trim().toLowerCase().split(".").pop() ?? "com";
  const expiresInDays = input.expiresInDays === undefined ? 200 : input.expiresInDays;
  database.db
    .insert(domains)
    .values({
      id: input.id,
      accountId: input.accountId,
      providerId: input.providerId,
      name: input.name,
      tld,
      statusRaw: input.statusNorm,
      statusNorm: input.statusNorm,
      expiresAt: expiresInDays === null ? null : new Date(BASE_NOW + expiresInDays * DAY),
      autoRenew: input.autoRenew ?? true,
      locked: input.locked ?? true,
      privacy: input.privacy ?? true,
      nameserversJson: "[]",
      flagsJson: input.flagsJson ?? "{}",
      rawJson: "{}",
      lastSyncedAt: AT(input.lastSyncedAt),
      detailSyncedAt: AT(input.lastSyncedAt),
    })
    .run();
}

function query(values: Record<string, unknown> = {}): DomainListQuery {
  return domainListQuerySchema.parse(values);
}

beforeAll(() => {
  database = openDatabase(path.join(dir, "dedup-stats.sqlite"));
  runMigrations(database);

  insertAccount({
    id: "a-alpha",
    label: "Alpha Host",
    providerId: "spaceship",
    status: "connected",
    lastErrorCode: null,
  });
  insertAccount({
    id: "a-beta",
    label: "Beta Host",
    providerId: "namesilo",
    status: "connected",
    lastErrorCode: null,
  });
  insertAccount({
    id: "a-blocked",
    label: "Blocked Host",
    providerId: "hostinger",
    status: "error",
    lastErrorCode: "PROVIDER_AUTH",
  });
  insertAccount({
    id: "a-error",
    label: "Error Host",
    providerId: "openprovider",
    status: "error",
    lastErrorCode: "PROVIDER_ERROR",
  });
  insertAccount({
    id: "a-unknown",
    label: "Unknown Host",
    providerId: "wix",
    status: "unknown",
    lastErrorCode: null,
  });
  insertAccount({
    id: "a-tie-a",
    label: "Tie Host",
    providerId: "spaceship",
    status: "connected",
    lastErrorCode: null,
  });
  insertAccount({
    id: "a-tie-b",
    label: "Tie Host",
    providerId: "spaceship",
    status: "connected",
    lastErrorCode: null,
  });

  // 同为已连接活跃账号：已连接同层级，取 lastSyncedAt 较新的 Beta。
  insertDomain({
    id: "d-shared-alpha",
    accountId: "a-alpha",
    providerId: "spaceship",
    name: "shared-move.com",
    statusNorm: "active",
    expiresInDays: 200,
    lastSyncedAt: "2026-12-06T00:00:00.000Z",
    autoRenew: false,
    locked: false,
    privacy: false,
  });
  insertDomain({
    id: "d-shared-beta",
    accountId: "a-beta",
    providerId: "namesilo",
    name: "shared-move.com",
    statusNorm: "expiring",
    expiresInDays: 3,
    lastSyncedAt: "2026-12-22T00:00:00.000Z",
  });

  // 活跃账号旧记录优先于同步时间更新的认证失败账号记录。
  insertDomain({
    id: "d-blocked-active-blocked",
    accountId: "a-blocked",
    providerId: "hostinger",
    name: "blocked-and-active.com",
    statusNorm: "suspended",
    lastSyncedAt: "2026-12-25T00:00:00.000Z",
  });
  insertDomain({
    id: "d-blocked-active-alpha",
    accountId: "a-alpha",
    providerId: "spaceship",
    name: "blocked-and-active.com",
    statusNorm: "active",
    expiresInDays: 200,
    lastSyncedAt: "2026-12-10T00:00:00.000Z",
    autoRenew: false,
    locked: false,
    privacy: false,
  });

  // 仅存在于认证失败账号的证书解析域名：全局归属 accountBlocked，默认忽略开启时不计入活跃口径。
  insertDomain({
    id: "d-blocked-only",
    accountId: "a-blocked",
    providerId: "hostinger",
    name: "blocked-only.com",
    statusNorm: "suspended",
    lastSyncedAt: "2026-12-25T00:00:00.000Z",
  });

  // 非认证失败账号优先于同步更新的认证失败账号；再按 connected/error/unknown 层级。
  insertDomain({
    id: "d-blocked-error-blocked",
    accountId: "a-blocked",
    providerId: "hostinger",
    name: "blocked-and-error.com",
    statusNorm: "suspended",
    lastSyncedAt: "2026-12-24T00:00:00.000Z",
  });
  insertDomain({
    id: "d-blocked-error-error",
    accountId: "a-error",
    providerId: "openprovider",
    name: "blocked-and-error.com",
    statusNorm: "expired",
    expiresInDays: -5,
    lastSyncedAt: "2026-12-11T00:00:00.000Z",
    autoRenew: false,
    locked: false,
    privacy: false,
  });

  // connected 优先于同步更新的非认证失败 error 账号。
  insertDomain({
    id: "d-connected-error-alpha",
    accountId: "a-alpha",
    providerId: "spaceship",
    name: "connected-vs-error.com",
    statusNorm: "grace",
    lastSyncedAt: "2026-12-12T00:00:00.000Z",
    privacy: false,
  });
  insertDomain({
    id: "d-connected-error-error",
    accountId: "a-error",
    providerId: "openprovider",
    name: "connected-vs-error.com",
    statusNorm: "active",
    lastSyncedAt: "2026-12-23T00:00:00.000Z",
  });

  // connected 优先于同步更新的 unknown 账号。
  insertDomain({
    id: "d-connected-unknown-beta",
    accountId: "a-beta",
    providerId: "namesilo",
    name: "connected-vs-unknown.com",
    statusNorm: "pending_verification",
    expiresInDays: 20,
    lastSyncedAt: "2026-12-08T00:00:00.000Z",
    autoRenew: false,
  });
  insertDomain({
    id: "d-connected-unknown-unknown",
    accountId: "a-unknown",
    providerId: "wix",
    name: "connected-vs-unknown.com",
    statusNorm: "active",
    lastSyncedAt: "2026-12-23T00:00:00.000Z",
  });

  // 同账号质量层级：取 lastSyncedAt 较新的 Beta。
  insertDomain({
    id: "d-same-tier-alpha",
    accountId: "a-alpha",
    providerId: "spaceship",
    name: "same-tier-newest.com",
    statusNorm: "active",
    lastSyncedAt: "2026-12-05T00:00:00.000Z",
  });
  insertDomain({
    id: "d-same-tier-beta",
    accountId: "a-beta",
    providerId: "namesilo",
    name: "same-tier-newest.com",
    statusNorm: "redemption",
    lastSyncedAt: "2026-12-21T00:00:00.000Z",
  });

  // 同标签、同状态、同同步时间：按账号 ID 稳定兜底，a-tie-a 优先于 a-tie-b。
  insertDomain({
    id: "d-tie-a",
    accountId: "a-tie-a",
    providerId: "spaceship",
    name: "tie-label.com",
    statusNorm: "active",
    expiresInDays: 60,
    lastSyncedAt: "2026-12-15T00:00:00.000Z",
  });
  insertDomain({
    id: "d-tie-b",
    accountId: "a-tie-b",
    providerId: "spaceship",
    name: "tie-label.com",
    statusNorm: "transferring",
    lastSyncedAt: "2026-12-15T00:00:00.000Z",
  });

  // 大小写与首尾空白归一：Beta 较新 Pending 记录优先。
  insertDomain({
    id: "d-case-alpha",
    accountId: "a-alpha",
    providerId: "spaceship",
    name: " Case-Dedup.ORG ",
    tld: "org",
    statusNorm: "unknown",
    expiresInDays: null,
    lastSyncedAt: "2026-12-07T00:00:00.000Z",
  });
  insertDomain({
    id: "d-case-beta",
    accountId: "a-beta",
    providerId: "namesilo",
    name: "case-dedup.org",
    tld: "org",
    statusNorm: "active",
    expiresInDays: 15,
    lastSyncedAt: "2026-12-20T00:00:00.000Z",
  });

  insertDomain({
    id: "d-unique-active",
    accountId: "a-alpha",
    providerId: "spaceship",
    name: "unique-active.com",
    statusNorm: "active",
    expiresInDays: 45,
    lastSyncedAt: "2026-12-18T00:00:00.000Z",
    autoRenew: false,
    locked: false,
    privacy: false,
  });
  insertDomain({
    id: "d-unique-unknown",
    accountId: "a-beta",
    providerId: "namesilo",
    name: "unique-unknown.com",
    statusNorm: "unknown",
    expiresInDays: null,
    lastSyncedAt: "2026-12-09T00:00:00.000Z",
    autoRenew: false,
    locked: false,
    privacy: false,
  });
  insertDomain({
    id: "d-unique-suspended",
    accountId: "a-alpha",
    providerId: "spaceship",
    name: "unique-suspended.com",
    statusNorm: "suspended",
    expiresInDays: 200,
    lastSyncedAt: "2026-12-19T00:00:00.000Z",
    autoRenew: false,
    locked: false,
    privacy: false,
  });
});

afterAll(() => {
  if (database) closeDatabase(database);
  rmSync(dir, { recursive: true, force: true });
});

const ALL_DUPLICATE_ACCOUNT_IDS = [
  "a-alpha",
  "a-beta",
  "a-blocked",
  "a-error",
  "a-tie-a",
  "a-tie-b",
  "a-unknown",
];

describe("deduplicated domain stats", () => {
  it("deduplicates top-level stats by representative priority and keeps distribution sums", () => {
    const stats = statsSummarySchema.parse(getStats(database, query()));

    expect(stats.total).toBe(11);
    expect(stats.active).toBe(4);
    expect(stats.expiring7).toBe(1);
    expect(stats.expiring14).toBe(1);
    expect(stats.expiring30).toBe(1);
    expect(stats.expired).toBe(1);
    expect(stats.grace).toBe(1);
    expect(stats.redemption).toBe(1);
    expect(stats.suspended).toBe(1);
    expect(stats.pendingVerification).toBe(1);
    expect(stats.transferring).toBe(0);
    expect(stats.unknown).toBe(1);
    expect(stats.autoRenewOff).toBe(6);
    expect(stats.lockOff).toBe(5);
    expect(stats.privacyOff).toBe(6);

    expect(stats.buckets).toEqual({
      active: 11,
      accountBlocked: 1,
      stopped: 1,
      total: 12,
    });
    expect(stats.buckets.active + stats.buckets.accountBlocked).toBe(stats.buckets.total);
    expect(stats.duplicateDomains).toBe(8);
    expect(stats.duplicateAccountIds).toEqual(ALL_DUPLICATE_ACCOUNT_IDS);

    const byProvider = Object.fromEntries(
      stats.byProvider.map((item) => [item.provider, item.count]),
    );
    expect(byProvider).toEqual({
      spaceship: 5,
      namesilo: 5,
      openprovider: 1,
    });
    expect(stats.byProvider.reduce((sum, item) => sum + item.count, 0)).toBe(stats.total);

    const byAccount = Object.fromEntries(
      stats.byAccount.map((item) => [item.accountId, item.count]),
    );
    expect(byAccount).toEqual({
      "a-alpha": 4,
      "a-beta": 5,
      "a-blocked": 0,
      "a-error": 1,
      "a-unknown": 0,
      "a-tie-a": 1,
      "a-tie-b": 0,
    });
    expect(stats.byAccount.reduce((sum, item) => sum + item.count, 0)).toBe(stats.total);

    const byTld = Object.fromEntries(stats.byTld.map((item) => [item.tld, item.count]));
    expect(byTld).toEqual({ com: 10, org: 1 });
    expect(stats.byTld.reduce((sum, item) => sum + item.count, 0)).toBe(stats.total);

    expect(stats.expiringBuckets).toEqual({
      expired: 3,
      within7: 1,
      within14: 0,
      within30: 2,
      within90: 2,
      beyond90: 2,
      unknown: 1,
    });
    expect(Object.values(stats.expiringBuckets).reduce((sum, value) => sum + value, 0)).toBe(
      stats.total,
    );
    // latestSyncedAt 取匹配原始记录最大值：unknown 账号上的重复记录也参与时间比较。
    expect(stats.latestSyncedAt).toBe("2026-12-23T00:00:00.000Z");
    expect(stats.generatedAt).toBeTruthy();
  });

  it("applies dedup after query filters while keeping global buckets and duplicate KPIs invariant", () => {
    const all = statsSummarySchema.parse(getStats(database, query({ bucket: "all" })));
    expect(all.total).toBe(12);
    expect(all.suspended).toBe(2);
    expect(all.buckets).toEqual({ active: 11, accountBlocked: 1, stopped: 1, total: 12 });
    expect(all.duplicateDomains).toBe(8);
    expect(all.duplicateAccountIds).toEqual(ALL_DUPLICATE_ACCOUNT_IDS);
    expect(all.latestSyncedAt).toBe("2026-12-25T00:00:00.000Z");

    const blocked = statsSummarySchema.parse(
      getStats(database, query({ bucket: "account_blocked" })),
    );
    expect(blocked.total).toBe(3);
    expect(blocked.suspended).toBe(3);
    expect(blocked.byProvider).toEqual([{ provider: "hostinger", count: 3 }]);
    expect(blocked.buckets).toEqual({ active: 11, accountBlocked: 1, stopped: 1, total: 12 });
    expect(blocked.duplicateDomains).toBe(8);
    expect(blocked.duplicateAccountIds).toEqual(ALL_DUPLICATE_ACCOUNT_IDS);

    const namesilo = statsSummarySchema.parse(
      getStats(database, query({ bucket: "all", provider: "namesilo" })),
    );
    expect(namesilo.total).toBe(5);
    expect(namesilo.byProvider).toEqual([{ provider: "namesilo", count: 5 }]);
    expect(namesilo.duplicateDomains).toBe(8);
    expect(namesilo.buckets.total).toBe(12);

    const alpha = statsSummarySchema.parse(
      getStats(database, query({ bucket: "all", accountId: "a-alpha" })),
    );
    expect(alpha.total).toBe(7);
    expect(alpha.byAccount.find((item) => item.accountId === "a-alpha")?.count).toBe(7);
    expect(alpha.byProvider).toEqual([{ provider: "spaceship", count: 7 }]);
    expect(alpha.duplicateDomains).toBe(8);

    const empty = statsSummarySchema.parse(getStats(database, query({ q: "no-such-domain" })));
    expect(empty.total).toBe(0);
    expect(empty.byProvider).toEqual([]);
    expect(empty.byTld).toEqual([]);
    expect(empty.byAccount.every((item) => item.count === 0)).toBe(true);
    expect(Object.values(empty.expiringBuckets).every((value) => value === 0)).toBe(true);
    expect(empty.latestSyncedAt).toBeNull();
    expect(empty.buckets).toEqual({ active: 11, accountBlocked: 1, stopped: 1, total: 12 });
    expect(empty.duplicateDomains).toBe(8);
    expect(empty.duplicateAccountIds).toEqual(ALL_DUPLICATE_ACCOUNT_IDS);
  });

  it("follows ignoreAuthFailedAccounts for default scope and the stopped bucket", () => {
    expect(countDomainBuckets(database)).toEqual({
      active: 11,
      accountBlocked: 1,
      stopped: 1,
      total: 12,
    });
    updateSettings(
      database,
      { domains: { ignoreAuthFailedAccounts: false } },
      path.join(dir, "domain_accounts"),
    );
    try {
      expect(countDomainBuckets(database)).toEqual({
        active: 11,
        accountBlocked: 1,
        stopped: 2,
        total: 12,
      });
      const stats = statsSummarySchema.parse(getStats(database, query()));
      expect(stats.total).toBe(12);
      expect(stats.suspended).toBe(2);
      expect(stats.buckets).toEqual({ active: 11, accountBlocked: 1, stopped: 2, total: 12 });
      expect(stats.duplicateDomains).toBe(8);
      expect(stats.duplicateAccountIds).toEqual(ALL_DUPLICATE_ACCOUNT_IDS);
    } finally {
      updateSettings(
        database,
        { domains: { ignoreAuthFailedAccounts: true } },
        path.join(dir, "domain_accounts"),
      );
    }
  });

  it("keeps list, facets, account domain counts and raw records on the account-domain record scope", () => {
    const rawList = listDomains(database, query({ bucket: "all", pageSize: 200 }));
    expect(rawList.total).toBe(20);
    expect(rawList.items).toHaveLength(20);
    expect(
      rawList.items.filter((item) => item.name.toLowerCase().trim() === "shared-move.com"),
    ).toHaveLength(2);
    expect(
      rawList.items.filter((item) => item.name.toLowerCase().trim() === "case-dedup.org"),
    ).toHaveLength(2);

    expect(Object.fromEntries(countDomainsByAccount(database))).toEqual({
      "a-alpha": 7,
      "a-beta": 5,
      "a-blocked": 3,
      "a-error": 2,
      "a-unknown": 1,
      "a-tie-a": 1,
      "a-tie-b": 1,
    });

    const facets = getDomainFacets(database, query({ bucket: "all" }));
    expect(Object.fromEntries(facets.provider.map((item) => [item.value, item.count]))).toEqual({
      spaceship: 9,
      namesilo: 5,
      hostinger: 3,
      openprovider: 2,
      wix: 1,
    });

    // 认证状态变化后全局 bucket 自动迁移，KPI 不需要手工标记陈旧记录。
    database.db
      .update(providerAccounts)
      .set({ status: "connected", lastErrorCode: null })
      .where(eq(providerAccounts.id, "a-blocked"))
      .run();
    try {
      expect(countDomainBuckets(database)).toEqual({
        active: 12,
        accountBlocked: 0,
        stopped: 4,
        total: 12,
      });
    } finally {
      database.db
        .update(providerAccounts)
        .set({ status: "error", lastErrorCode: "PROVIDER_AUTH" })
        .where(eq(providerAccounts.id, "a-blocked"))
        .run();
    }
  });
});
