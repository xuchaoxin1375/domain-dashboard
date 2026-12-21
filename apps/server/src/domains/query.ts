import {
  type DomainBucketFilter,
  type DomainDetail,
  type DomainListQuery,
  type DomainSummary,
  type Nameserver,
  normalizeDomainName,
  PROVIDER_AUTO_RENEW_KNOWN,
  PROVIDER_DNSSEC_SUPPORTED,
  PROVIDER_LOCK_KNOWN,
  resolveDomainDnssecStatus,
  STATUS_ORDER,
  type StatsSummary,
} from "@domain-dashboard/shared";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
  like,
  lt,
  lte,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import type { AppDatabase } from "../db/client.js";
import { domains, operationItems, operations, providerAccounts } from "../db/schema.js";
import { readIgnoreAuthFailedAccounts } from "../settings/service.js";

const DAY = 86_400_000;

function iso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

function parseNameservers(value: string): Nameserver[] {
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is { host?: unknown; provider?: unknown } =>
          !!item && typeof item === "object",
      )
      .filter((item) => typeof item.host === "string")
      .map((item) => ({
        host: item.host as string,
        ...(typeof item.provider === "string" ? { provider: item.provider } : {}),
      }));
  } catch {
    return [];
  }
}

function parseRecord(value: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(value) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function accountBlockedSql(): SQL {
  return sql`(${providerAccounts.status} = 'error' AND COALESCE(${providerAccounts.lastErrorCode}, '') = 'PROVIDER_AUTH')`;
}

function effectiveBucket(
  query: DomainListQuery,
  ignoreAuthFailedAccounts: boolean,
): DomainBucketFilter {
  return query.bucket ?? (ignoreAuthFailedAccounts ? "active" : "all");
}

function domainWhere(query: DomainListQuery, ignoreAuthFailedAccounts: boolean): SQL | undefined {
  const conditions: SQL[] = [];
  const now = new Date();

  if (query.q) conditions.push(like(domains.name, `%${query.q}%`));
  if (query.provider) conditions.push(eq(domains.providerId, query.provider));
  if (query.accountId) conditions.push(eq(domains.accountId, query.accountId));
  if (query.accountDisplayStatus === "auth_failed") {
    conditions.push(accountBlockedSql());
  } else if (query.accountDisplayStatus === "normal") {
    conditions.push(eq(providerAccounts.status, "connected"));
  } else if (query.accountDisplayStatus === "error") {
    conditions.push(sql`${providerAccounts.status} = 'error' AND NOT ${accountBlockedSql()}`);
  } else if (query.accountDisplayStatus === "unknown") {
    conditions.push(eq(providerAccounts.status, "unknown"));
  }
  if (query.status) conditions.push(eq(domains.statusNorm, query.status));
  if (query.attention) {
    conditions.push(
      inArray(domains.statusNorm, [
        "expired",
        "expiring",
        "suspended",
        "redemption",
        "grace",
        "pending_verification",
      ]),
    );
  }
  const bucket = effectiveBucket(query, ignoreAuthFailedAccounts);
  if (bucket === "stopped") {
    conditions.push(eq(domains.statusNorm, "suspended"));
    if (ignoreAuthFailedAccounts) conditions.push(sql`NOT ${accountBlockedSql()}`);
  } else if (bucket === "account_blocked") {
    conditions.push(accountBlockedSql());
  } else if (bucket === "active") {
    conditions.push(sql`NOT ${accountBlockedSql()}`);
  }

  if (query.expiry) {
    if (query.expiry === "expired") {
      conditions.push(or(eq(domains.statusNorm, "expired"), lt(domains.expiresAt, now)) as SQL);
    } else if (query.expiry === "grace" || query.expiry === "redemption") {
      conditions.push(eq(domains.statusNorm, query.expiry));
    } else {
      const days = Number.parseInt(query.expiry, 10);
      conditions.push(eq(domains.statusNorm, "expiring"));
      conditions.push(gte(domains.expiresAt, now));
      conditions.push(lte(domains.expiresAt, new Date(now.getTime() + days * DAY)));
    }
  }

  return conditions.length > 0 ? and(...conditions) : undefined;
}

function orderBy(query: DomainListQuery): SQL[] {
  const direction = query.order === "desc" ? desc : asc;
  if (query.sort === "expiresAt") return [direction(domains.expiresAt), asc(domains.name)];
  if (query.sort === "provider") return [direction(domains.providerId), asc(domains.name)];
  if (query.sort === "updatedAt") return [direction(domains.lastSyncedAt), asc(domains.name)];
  if (query.sort === "status") {
    const cases = Object.entries(STATUS_ORDER)
      .map(([status, order]) => `WHEN '${status}' THEN ${order}`)
      .join(" ");
    return [
      direction(sql.raw(`CASE ${domains.statusNorm.name} ${cases} ELSE 99 END`)),
      asc(domains.name),
    ];
  }
  return [direction(domains.name)];
}

const selectDomain = {
  id: domains.id,
  accountId: domains.accountId,
  accountLabel: providerAccounts.label,
  accountKind: providerAccounts.kind,
  accountMode: providerAccounts.mode,
  accountStatus: providerAccounts.status,
  accountLastErrorCode: providerAccounts.lastErrorCode,
  provider: domains.providerId,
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
  lastSyncedAt: domains.lastSyncedAt,
  detailSyncedAt: domains.detailSyncedAt,
  syncError: domains.syncError,
};

type DomainRow = {
  id: string;
  accountId: string;
  accountLabel: string;
  accountKind: string;
  accountMode: string;
  accountStatus: string;
  accountLastErrorCode: string | null;
  provider: string;
  name: string;
  unicodeName: string | null;
  tld: string;
  statusRaw: string;
  statusNorm: string;
  lifecycle: string | null;
  expiresAt: Date | null;
  renewalAt: Date | null;
  autoRenew: boolean;
  locked: boolean;
  privacy: boolean;
  nameserversJson: string;
  lastSyncedAt: Date;
  detailSyncedAt: Date | null;
  syncError: string | null;
};

export interface DomainExportRecord {
  domain: DomainSummary;
  flags: Record<string, unknown>;
  raw: Record<string, unknown>;
}

function toSummary(row: DomainRow): DomainSummary {
  return {
    id: row.id,
    accountId: row.accountId,
    accountLabel: row.accountLabel,
    accountKind: row.accountKind as DomainSummary["accountKind"],
    accountMode: row.accountMode as DomainSummary["accountMode"],
    accountStatus: row.accountStatus as DomainSummary["accountStatus"],
    accountBlocked: row.accountStatus === "error" && row.accountLastErrorCode === "PROVIDER_AUTH",
    stopped: row.statusNorm === "suspended",
    provider: row.provider as DomainSummary["provider"],
    name: row.name,
    unicodeName: row.unicodeName,
    tld: row.tld,
    statusRaw: row.statusRaw,
    statusNorm: row.statusNorm as DomainSummary["statusNorm"],
    lifecycle: row.lifecycle,
    expiresAt: iso(row.expiresAt),
    renewalAt: iso(row.renewalAt),
    autoRenew: row.autoRenew,
    locked: row.locked,
    privacy: row.privacy,
    nameservers: parseNameservers(row.nameserversJson),
    lastSyncedAt: row.lastSyncedAt.toISOString(),
    detailSyncedAt: iso(row.detailSyncedAt),
    syncError: row.syncError,
  };
}

export function listDomains(database: AppDatabase, query: DomainListQuery) {
  const ignoreAuthFailedAccounts = readIgnoreAuthFailedAccounts(database);
  const where = domainWhere(query, ignoreAuthFailedAccounts);
  const base = database.db
    .select(selectDomain)
    .from(domains)
    .innerJoin(providerAccounts, eq(domains.accountId, providerAccounts.id));
  const rows = (where ? base.where(where) : base)
    .orderBy(...orderBy(query))
    .limit(query.pageSize)
    .offset((query.page - 1) * query.pageSize)
    .all() as DomainRow[];

  const countBase = database.db
    .select({ value: count() })
    .from(domains)
    .innerJoin(providerAccounts, eq(domains.accountId, providerAccounts.id));
  const total = (where ? countBase.where(where) : countBase).get()?.value ?? 0;

  return { items: rows.map(toSummary), total };
}

export function listAllDomains(database: AppDatabase, query: DomainListQuery): DomainSummary[] {
  const ignoreAuthFailedAccounts = readIgnoreAuthFailedAccounts(database);
  const where = domainWhere(query, ignoreAuthFailedAccounts);
  const base = database.db
    .select(selectDomain)
    .from(domains)
    .innerJoin(providerAccounts, eq(domains.accountId, providerAccounts.id));
  const rows = (where ? base.where(where) : base).orderBy(...orderBy(query)).all() as DomainRow[];
  return rows.map(toSummary);
}

export function listDomainsByIds(database: AppDatabase, ids: string[]): DomainSummary[] {
  if (ids.length === 0) return [];
  const rows = database.db
    .select(selectDomain)
    .from(domains)
    .innerJoin(providerAccounts, eq(domains.accountId, providerAccounts.id))
    .where(inArray(domains.id, ids))
    .orderBy(asc(domains.name))
    .all() as DomainRow[];
  return rows.map(toSummary);
}

type DomainExportRow = DomainRow & { flagsJson: string; rawJson: string };

function toExportRecord(row: DomainExportRow): DomainExportRecord {
  return {
    domain: toSummary(row),
    flags: parseRecord(row.flagsJson),
    raw: parseRecord(row.rawJson),
  };
}

export function listAllDomainsForExport(
  database: AppDatabase,
  query: DomainListQuery,
): DomainExportRecord[] {
  const ignoreAuthFailedAccounts = readIgnoreAuthFailedAccounts(database);
  const where = domainWhere(query, ignoreAuthFailedAccounts);
  const base = database.db
    .select({ ...selectDomain, flagsJson: domains.flagsJson, rawJson: domains.rawJson })
    .from(domains)
    .innerJoin(providerAccounts, eq(domains.accountId, providerAccounts.id));
  const rows = (where ? base.where(where) : base)
    .orderBy(...orderBy(query))
    .all() as DomainExportRow[];
  return rows.map(toExportRecord);
}

export function listDomainsByIdsForExport(
  database: AppDatabase,
  ids: string[],
): DomainExportRecord[] {
  if (ids.length === 0) return [];
  const rows = database.db
    .select({ ...selectDomain, flagsJson: domains.flagsJson, rawJson: domains.rawJson })
    .from(domains)
    .innerJoin(providerAccounts, eq(domains.accountId, providerAccounts.id))
    .where(inArray(domains.id, ids))
    .orderBy(asc(domains.name))
    .all() as DomainExportRow[];
  return rows.map(toExportRecord);
}

export function matchDomains(
  database: AppDatabase,
  values: string[],
  normalize = true,
): { items: DomainSummary[]; missing: string[] } {
  const names = normalize
    ? [
        ...new Set(
          values
            .map(normalizeDomainName)
            .filter((name): name is string => typeof name === "string" && name.length > 0),
        ),
      ]
    : [...new Set(values)];
  if (names.length === 0) return { items: [], missing: [] };

  const rows = database.db
    .select(selectDomain)
    .from(domains)
    .innerJoin(providerAccounts, eq(domains.accountId, providerAccounts.id))
    .where(or(inArray(domains.name, names), inArray(domains.unicodeName, names)))
    .orderBy(asc(domains.name))
    .all() as DomainRow[];

  const matched = new Set<string>();
  for (const row of rows) {
    if (!normalize) {
      matched.add(row.name);
      if (row.unicodeName) matched.add(row.unicodeName);
      continue;
    }
    const name = normalizeDomainName(row.name);
    if (name) matched.add(name);
    const unicode = row.unicodeName ? normalizeDomainName(row.unicodeName) : null;
    if (unicode) matched.add(unicode);
  }

  return {
    items: rows.map(toSummary),
    missing: names.filter((name) => !matched.has(name)),
  };
}

export function getDomainDetail(database: AppDatabase, id: string): DomainDetail | null {
  const row = database.db
    .select({
      ...selectDomain,
      flagsJson: domains.flagsJson,
      rawJson: domains.rawJson,
    })
    .from(domains)
    .innerJoin(providerAccounts, eq(domains.accountId, providerAccounts.id))
    .where(eq(domains.id, id))
    .get() as (DomainRow & { flagsJson: string; rawJson: string }) | undefined;

  if (!row) return null;
  const flags = parseRecord(row.flagsJson);
  const provider = row.provider as DomainSummary["provider"];
  const supported = PROVIDER_DNSSEC_SUPPORTED[provider] && row.accountKind === "live";
  const dnssecStatus = supported ? resolveDomainDnssecStatus(provider, flags) : "unknown";
  const recent = database.db
    .select({
      id: operations.id,
      action: operations.action,
      status: operations.status,
      createdAt: operations.createdAt,
    })
    .from(operationItems)
    .innerJoin(operations, eq(operationItems.operationId, operations.id))
    .where(eq(operationItems.domainId, id))
    .orderBy(desc(operations.createdAt))
    .limit(3)
    .all();

  return {
    ...toSummary(row),
    flags,
    rawStatus: row.statusRaw,
    recentOperations: recent.map((item) => ({
      id: item.id,
      action:
        item.action === "dnssec.disable"
          ? ("dnssec.disable" as const)
          : ("nameservers.update" as const),
      status: item.status as DomainDetail["recentOperations"][number]["status"],
      createdAt: item.createdAt.toISOString(),
    })),
    dnssec: {
      status: dnssecStatus,
      supported,
      canDisable: supported && dnssecStatus === "enabled" && row.accountMode === "read_write",
    },
  };
}

export function countDomainsByAccount(database: AppDatabase): Map<string, number> {
  const rows = database.db
    .select({ accountId: domains.accountId, value: count() })
    .from(domains)
    .groupBy(domains.accountId)
    .all();
  return new Map(rows.map((row) => [row.accountId, row.value]));
}

export function countDomainBuckets(
  database: AppDatabase,
  ignoreAuthFailedAccounts = readIgnoreAuthFailedAccounts(database),
): StatsSummary["buckets"] {
  const rows = database.db
    .select({
      statusNorm: domains.statusNorm,
      accountStatus: providerAccounts.status,
      lastErrorCode: providerAccounts.lastErrorCode,
    })
    .from(domains)
    .innerJoin(providerAccounts, eq(domains.accountId, providerAccounts.id))
    .all();
  const buckets = { active: 0, accountBlocked: 0, stopped: 0, total: rows.length };
  for (const row of rows) {
    const accountBlocked = row.accountStatus === "error" && row.lastErrorCode === "PROVIDER_AUTH";
    const stopped = row.statusNorm === "suspended";
    if (accountBlocked) buckets.accountBlocked += 1;
    else buckets.active += 1;
    if (stopped && (!ignoreAuthFailedAccounts || !accountBlocked)) buckets.stopped += 1;
  }
  return buckets;
}

export function getStats(database: AppDatabase, query: DomainListQuery): StatsSummary {
  const ignoreAuthFailedAccounts = readIgnoreAuthFailedAccounts(database);
  const where = domainWhere(query, ignoreAuthFailedAccounts);
  const base = database.db
    .select({
      provider: domains.providerId,
      accountId: domains.accountId,
      tld: domains.tld,
      statusNorm: domains.statusNorm,
      expiresAt: domains.expiresAt,
      autoRenew: domains.autoRenew,
      locked: domains.locked,
      privacy: domains.privacy,
      lastSyncedAt: domains.lastSyncedAt,
    })
    .from(domains)
    .innerJoin(providerAccounts, eq(domains.accountId, providerAccounts.id));
  const rows = (where ? base.where(where) : base).all();

  const accounts = database.db
    .select({ id: providerAccounts.id, label: providerAccounts.label })
    .from(providerAccounts)
    .orderBy(asc(providerAccounts.providerId), asc(providerAccounts.label))
    .all();

  const statusCounts = new Map<string, number>();
  const providerCounts = new Map<string, number>();
  const accountCounts = new Map<string, number>();
  const tldCounts = new Map<string, number>();
  const buckets = {
    expired: 0,
    within7: 0,
    within14: 0,
    within30: 0,
    within90: 0,
    beyond90: 0,
    unknown: 0,
  };
  let autoRenewOff = 0;
  let lockOff = 0;
  let privacyOff = 0;
  let latestSyncedAt: Date | null = null;
  const now = Date.now();

  for (const row of rows) {
    statusCounts.set(row.statusNorm, (statusCounts.get(row.statusNorm) ?? 0) + 1);
    providerCounts.set(row.provider, (providerCounts.get(row.provider) ?? 0) + 1);
    accountCounts.set(row.accountId, (accountCounts.get(row.accountId) ?? 0) + 1);
    tldCounts.set(row.tld, (tldCounts.get(row.tld) ?? 0) + 1);
    const providerKey = row.provider as keyof typeof PROVIDER_AUTO_RENEW_KNOWN;
    if (PROVIDER_AUTO_RENEW_KNOWN[providerKey] && !row.autoRenew) autoRenewOff += 1;
    if (PROVIDER_LOCK_KNOWN[providerKey] && !row.locked) lockOff += 1;
    if (!row.privacy) privacyOff += 1;
    if (!latestSyncedAt || row.lastSyncedAt > latestSyncedAt) latestSyncedAt = row.lastSyncedAt;

    if (!row.expiresAt) buckets.unknown += 1;
    else {
      const days = Math.ceil((row.expiresAt.getTime() - now) / DAY);
      if (days < 0 || ["expired", "grace", "redemption"].includes(row.statusNorm))
        buckets.expired += 1;
      else if (days <= 7) buckets.within7 += 1;
      else if (days <= 14) buckets.within14 += 1;
      else if (days <= 30) buckets.within30 += 1;
      else if (days <= 90) buckets.within90 += 1;
      else buckets.beyond90 += 1;
    }
  }

  const expiringWithin = (limit: number) =>
    rows.filter((row) => {
      if (row.statusNorm !== "expiring" || !row.expiresAt) return false;
      const days = Math.ceil((row.expiresAt.getTime() - now) / DAY);
      return days >= 0 && days <= limit;
    }).length;

  return {
    total: rows.length,
    active: statusCounts.get("active") ?? 0,
    expiring7: expiringWithin(7),
    expiring14: expiringWithin(14),
    expiring30: expiringWithin(30),
    expired: statusCounts.get("expired") ?? 0,
    grace: statusCounts.get("grace") ?? 0,
    redemption: statusCounts.get("redemption") ?? 0,
    suspended: statusCounts.get("suspended") ?? 0,
    pendingVerification: statusCounts.get("pending_verification") ?? 0,
    transferring: statusCounts.get("transferring") ?? 0,
    unknown: statusCounts.get("unknown") ?? 0,
    autoRenewOff,
    lockOff,
    privacyOff,
    buckets: countDomainBuckets(database, ignoreAuthFailedAccounts),
    byProvider: [...providerCounts.entries()].map(([provider, value]) => ({
      provider: provider as StatsSummary["byProvider"][number]["provider"],
      count: value,
    })),
    byAccount: accounts.map((account) => ({
      accountId: account.id,
      label: account.label,
      count: accountCounts.get(account.id) ?? 0,
    })),
    byTld: [...tldCounts.entries()]
      .map(([tld, value]) => ({ tld, count: value }))
      .sort((a, b) => b.count - a.count),
    expiringBuckets: buckets,
    latestSyncedAt: latestSyncedAt ? latestSyncedAt.toISOString() : null,
    generatedAt: new Date().toISOString(),
  };
}
