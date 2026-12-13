import type { DomainSummary, domainListQuerySchema, ProviderId } from "@domain-dashboard/shared";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import type { AppDatabase } from "../db/client.js";
import { domains, operationItems, operations, providerAccounts } from "../db/schema.js";

export type DomainListQuery = ReturnType<typeof domainListQuerySchema.parse>;
export type DomainRow = typeof domains.$inferSelect & { accountLabel: string };

const DAY_MS = 24 * 60 * 60 * 1000;

function isoOrNull(value: Date | number | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function parseNameservers(value: string): DomainSummary["nameservers"] {
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (entry): entry is { host: string; provider?: string } =>
          Boolean(entry) && typeof entry === "object",
      )
      .map((entry) => ({
        host: String((entry as { host?: unknown }).host ?? ""),
        provider:
          typeof (entry as { provider?: unknown }).provider === "string"
            ? (entry as { provider: string }).provider
            : undefined,
      }))
      .filter((entry) => entry.host.length > 0);
  } catch {
    return [];
  }
}

export function buildFilterConditions(query: DomainListQuery, now = Date.now()) {
  const conditions = [];
  if (query.q) {
    const needle = query.q.toLowerCase();
    conditions.push(
      sql`(instr(lower(${domains.name}), ${needle}) > 0 OR instr(lower(coalesce(${domains.unicodeName}, '')), ${needle}) > 0)`,
    );
  }
  if (query.provider) {
    conditions.push(eq(domains.providerId, query.provider as ProviderId));
  }
  if (query.accountId) {
    conditions.push(eq(domains.accountId, query.accountId));
  }
  if (query.status) {
    conditions.push(eq(domains.statusNorm, query.status));
  }
  if (query.expiry === "30d" || query.expiry === "14d" || query.expiry === "7d") {
    const days = query.expiry === "30d" ? 30 : query.expiry === "14d" ? 14 : 7;
    conditions.push(sql`${domains.expiresAt} BETWEEN ${now} AND ${now + days * DAY_MS}`);
  } else if (query.expiry === "expired") {
    conditions.push(sql`${domains.expiresAt} IS NOT NULL AND ${domains.expiresAt} < ${now}`);
  } else if (query.expiry === "grace") {
    conditions.push(eq(domains.statusNorm, "grace"));
  } else if (query.expiry === "redemption") {
    conditions.push(eq(domains.statusNorm, "redemption"));
  }
  return conditions;
}

function sortExpression(sort: DomainListQuery["sort"]) {
  switch (sort) {
    case "expiresAt":
      return sql`${domains.expiresAt} ASC NULLS LAST`;
    case "status":
      return sql`${domains.statusNorm} ASC, ${domains.name} ASC`;
    case "provider":
      return sql`${domains.providerId} ASC, ${domains.name} ASC`;
    case "recent":
      return sql`${domains.lastSyncedAt} DESC, ${domains.name} ASC`;
    default:
      return asc(domains.name);
  }
}

function mapRow(row: DomainRow): DomainSummary {
  return {
    id: row.id,
    accountId: row.accountId,
    accountLabel: row.accountLabel,
    provider: row.providerId as DomainSummary["provider"],
    name: row.name,
    unicodeName: row.unicodeName ?? null,
    tld: row.tld,
    statusRaw: row.statusRaw,
    statusNorm: row.statusNorm as DomainSummary["statusNorm"],
    lifecycle: row.lifecycle ?? null,
    expiresAt: isoOrNull(row.expiresAt),
    renewalAt: isoOrNull(row.renewalAt),
    autoRenew: row.autoRenew,
    locked: row.locked,
    privacy: row.privacy,
    nameservers: parseNameservers(row.nameserversJson),
    lastSyncedAt: isoOrNull(row.lastSyncedAt) ?? new Date(0).toISOString(),
    detailSyncedAt: isoOrNull(row.detailSyncedAt),
    syncError: row.syncError,
  };
}

const domainColumns = {
  id: domains.id,
  accountId: domains.accountId,
  providerId: domains.providerId,
  name: domains.name,
  unicodeName: domains.unicodeName,
  tld: domains.tld,
  statusRaw: domains.statusRaw,
  statusNorm: domains.statusNorm,
  lifecycle: domains.lifecycle,
  expiresAt: domains.expiresAt,
  renewalAt: domains.renewalAt,
  autoRenew: domains.autoRenew,
  locked: domains.locked,
  privacy: domains.privacy,
  nameserversJson: domains.nameserversJson,
  flagsJson: domains.flagsJson,
  rawJson: domains.rawJson,
  lastSyncedAt: domains.lastSyncedAt,
  detailSyncedAt: domains.detailSyncedAt,
  syncError: domains.syncError,
  accountLabel: providerAccounts.label,
};

const domainJoin = (query: DomainListQuery) => {
  const conditions = buildFilterConditions(query);
  return {
    where: conditions.length > 0 ? and(...conditions) : undefined,
    orderBy: sortExpression(query.sort),
  };
};

export function listDomains(
  database: AppDatabase,
  query: DomainListQuery,
): {
  items: DomainSummary[];
  total: number;
} {
  const { where, orderBy } = domainJoin(query);
  const rows = database.db
    .select(domainColumns)
    .from(domains)
    .innerJoin(providerAccounts, eq(domains.accountId, providerAccounts.id))
    .where(where)
    .orderBy(orderBy)
    .limit(query.pageSize)
    .offset((query.page - 1) * query.pageSize)
    .all();

  const countRow = database.db
    .select({ total: sql<number>`count(*)` })
    .from(domains)
    .innerJoin(providerAccounts, eq(domains.accountId, providerAccounts.id))
    .where(where)
    .get();

  return { items: rows.map(mapRow), total: countRow?.total ?? 0 };
}

export function getDomainDetail(database: AppDatabase, id: string): DomainSummary | null {
  const row = database.db
    .select(domainColumns)
    .from(domains)
    .innerJoin(providerAccounts, eq(domains.accountId, providerAccounts.id))
    .where(eq(domains.id, id))
    .get();
  return row ? mapRow(row) : null;
}

export function getDomainRaw(
  database: AppDatabase,
  id: string,
): {
  flags: Record<string, unknown>;
  raw: Record<string, unknown>;
} | null {
  const row = database.db
    .select({ flagsJson: domains.flagsJson, rawJson: domains.rawJson })
    .from(domains)
    .where(eq(domains.id, id))
    .get();
  if (!row) return null;
  try {
    return {
      flags: JSON.parse(row.flagsJson) as Record<string, unknown>,
      raw: JSON.parse(row.rawJson) as Record<string, unknown>,
    };
  } catch {
    return { flags: {}, raw: {} };
  }
}

export function getRecentOperations(
  database: AppDatabase,
  domainId: string,
): Array<{
  id: string;
  action: string;
  status: string;
  createdAt: string;
}> {
  const operationAlias = alias(operations, "o");
  const itemAlias = alias(operationItems, "oi");
  const rows = database.db
    .select({
      id: operationAlias.id,
      action: operationAlias.action,
      status: operationAlias.status,
      createdAt: operationAlias.createdAt,
    })
    .from(operationAlias)
    .innerJoin(itemAlias, eq(itemAlias.operationId, operationAlias.id))
    .where(eq(itemAlias.domainId, domainId))
    .orderBy(desc(operationAlias.createdAt))
    .limit(5)
    .all();
  return rows.map((row) => ({
    id: row.id,
    action: row.action,
    status: row.status,
    createdAt: isoOrNull(row.createdAt) ?? new Date(0).toISOString(),
  }));
}

export function getStats(
  database: AppDatabase,
  query: DomainListQuery,
): {
  total: number;
  statusCounts: Record<string, number>;
  expiring30: number;
  expiring14: number;
  expiring7: number;
  autoRenewOff: number;
  lockOff: number;
  privacyOff: number;
  byProvider: Array<{ provider: string; count: number }>;
  byAccount: Array<{ accountId: string; label: string; count: number }>;
  byTld: Array<{ tld: string; count: number }>;
  latestSyncAt: string | null;
} {
  const now = Date.now();
  const where = (() => {
    const conditions = buildFilterConditions(query, now);
    return conditions.length > 0 ? and(...conditions) : undefined;
  })();
  const base = () => {
    return database.db
      .select({ total: sql<number>`count(*)` })
      .from(domains)
      .innerJoin(providerAccounts, eq(domains.accountId, providerAccounts.id))
      .where(where);
  };

  const statusRows = database.db
    .select({ statusNorm: domains.statusNorm, count: sql<number>`count(*)` })
    .from(domains)
    .innerJoin(providerAccounts, eq(domains.accountId, providerAccounts.id))
    .where(where)
    .groupBy(domains.statusNorm)
    .all();
  const statusCounts = Object.fromEntries(statusRows.map((row) => [row.statusNorm, row.count]));

  const expiring = (days: number) =>
    database.db
      .select({ total: sql<number>`count(*)` })
      .from(domains)
      .innerJoin(providerAccounts, eq(domains.accountId, providerAccounts.id))
      .where(and(where, sql`${domains.expiresAt} BETWEEN ${now} AND ${now + days * DAY_MS}`))
      .get()?.total ?? 0;

  const byProvider = database.db
    .select({ provider: domains.providerId, count: sql<number>`count(*)` })
    .from(domains)
    .innerJoin(providerAccounts, eq(domains.accountId, providerAccounts.id))
    .where(where)
    .groupBy(domains.providerId)
    .orderBy(desc(sql`count(*)`))
    .all();

  const byAccount = database.db
    .select({
      accountId: domains.accountId,
      label: providerAccounts.label,
      count: sql<number>`count(*)`,
    })
    .from(domains)
    .innerJoin(providerAccounts, eq(domains.accountId, providerAccounts.id))
    .where(where)
    .groupBy(domains.accountId, providerAccounts.label)
    .orderBy(desc(sql`count(*)`))
    .all();

  const byTld = database.db
    .select({ tld: domains.tld, count: sql<number>`count(*)` })
    .from(domains)
    .innerJoin(providerAccounts, eq(domains.accountId, providerAccounts.id))
    .where(where)
    .groupBy(domains.tld)
    .orderBy(desc(sql`count(*)`))
    .limit(10)
    .all();

  const autoRenewOff =
    database.db
      .select({ total: sql<number>`count(*)` })
      .from(domains)
      .innerJoin(providerAccounts, eq(domains.accountId, providerAccounts.id))
      .where(and(where, eq(domains.autoRenew, false)))
      .get()?.total ?? 0;
  const lockOff =
    database.db
      .select({ total: sql<number>`count(*)` })
      .from(domains)
      .innerJoin(providerAccounts, eq(domains.accountId, providerAccounts.id))
      .where(and(where, eq(domains.locked, false)))
      .get()?.total ?? 0;
  const privacyOff =
    database.db
      .select({ total: sql<number>`count(*)` })
      .from(domains)
      .innerJoin(providerAccounts, eq(domains.accountId, providerAccounts.id))
      .where(and(where, eq(domains.privacy, false)))
      .get()?.total ?? 0;

  const latest = database.db
    .select({ latest: sql<number>`max(${domains.lastSyncedAt})` })
    .from(domains)
    .innerJoin(providerAccounts, eq(domains.accountId, providerAccounts.id))
    .where(where)
    .get();

  return {
    total: base().get()?.total ?? 0,
    statusCounts,
    expiring30: expiring(30),
    expiring14: expiring(14),
    expiring7: expiring(7),
    autoRenewOff,
    lockOff,
    privacyOff,
    byProvider,
    byAccount,
    byTld,
    latestSyncAt: isoOrNull(latest?.latest ?? null),
  };
}

export function countDomainsByAccount(database: AppDatabase): Map<string, number> {
  const rows = database.db
    .select({ accountId: domains.accountId, count: sql<number>`count(*)` })
    .from(domains)
    .groupBy(domains.accountId)
    .all();
  return new Map(rows.map((row) => [row.accountId, row.count]));
}
