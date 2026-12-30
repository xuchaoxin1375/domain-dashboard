import {
  type AccountProfile,
  type AccountStatus,
  DOMAIN_ACCOUNT_DISPLAY_STATUSES,
  DOMAIN_EXPIRY_FILTERS,
  type DomainBucketFilter,
  type DomainDetail,
  type DomainExpiryFilter,
  type DomainFacetsResponse,
  type DomainFilterCondition,
  type DomainFilterQuery,
  type DomainListQuery,
  type DomainSummary,
  domainFilterStateFromQueryInput,
  isAutoRenewKnown,
  isNameserversKnown,
  matchesDomainExpiry,
  type Nameserver,
  NORMALIZED_STATUSES,
  type NormalizedStatus,
  normalizeDomainName,
  normalizeDomainSearch,
  type PROVIDER_AUTO_RENEW_KNOWN,
  PROVIDER_DNSSEC_SUPPORTED,
  PROVIDER_LOCK_KNOWN,
  PROVIDERS,
  resolveDomainAccountDisplayStatus,
  resolveDomainDnssecStatus,
  STATUS_ORDER,
  type StatsSummary,
} from "@domain-dashboard/shared";
import { and, asc, count, desc, eq, gte, inArray, lt, lte, or, type SQL, sql } from "drizzle-orm";
import { profileFromColumns } from "../accounts/profile.js";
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

type DomainFilterField = "provider" | "accountId" | "accountDisplayStatus" | "status" | "expiry";

function effectiveBucket(
  query: DomainFilterQuery,
  ignoreAuthFailedAccounts: boolean,
): DomainBucketFilter {
  return query.bucket ?? (ignoreAuthFailedAccounts ? "active" : "all");
}

function accountDisplayStatusSql(status: (typeof DOMAIN_ACCOUNT_DISPLAY_STATUSES)[number]): SQL {
  if (status === "auth_failed") return accountBlockedSql();
  if (status === "normal") return eq(providerAccounts.status, "connected");
  if (status === "error") {
    return sql`${providerAccounts.status} = 'error' AND NOT ${accountBlockedSql()}`;
  }
  return eq(providerAccounts.status, "unknown");
}

function expirySql(value: DomainExpiryFilter, now: Date): SQL {
  if (value === "expired") {
    return or(eq(domains.statusNorm, "expired"), lt(domains.expiresAt, now)) as SQL;
  }
  if (value === "grace" || value === "redemption") {
    return eq(domains.statusNorm, value);
  }
  const days = Number.parseInt(value, 10);
  return and(
    eq(domains.statusNorm, "expiring"),
    gte(domains.expiresAt, now),
    lte(domains.expiresAt, new Date(now.getTime() + days * DAY)),
  ) as SQL;
}

function domainTextConditionSql(
  column: typeof domains.name | typeof domains.unicodeName,
  operator: DomainFilterCondition["operator"],
  needle: string,
): SQL {
  const lowered = sql`lower(${column})`;
  switch (operator) {
    case "equals":
      return sql`${lowered} = ${needle}`;
    case "contains":
      return sql`instr(${lowered}, ${needle}) > 0`;
    case "startsWith":
      return sql`substr(${lowered}, 1, length(${needle})) = ${needle}`;
    case "endsWith":
      return sql`substr(${lowered}, -length(${needle})) = ${needle}`;
  }
}

function domainConditionSql(condition: DomainFilterCondition, now: Date): SQL {
  switch (condition.field) {
    case "domain": {
      const needle = normalizeDomainSearch(condition.value).term;
      if (!needle) return sql`0 = 1`;
      return or(
        domainTextConditionSql(domains.name, condition.operator, needle),
        domainTextConditionSql(domains.unicodeName, condition.operator, needle),
      ) as SQL;
    }
    case "status":
      return eq(domains.statusNorm, condition.value);
    case "accountStatus":
      return accountDisplayStatusSql(
        condition.value as (typeof DOMAIN_ACCOUNT_DISPLAY_STATUSES)[number],
      );
    case "provider":
      return eq(domains.providerId, condition.value);
    case "account":
      return eq(domains.accountId, condition.value);
    case "expiry":
      return expirySql(condition.value as DomainExpiryFilter, now);
  }
}

function orSql(conditions: SQL[]): SQL | undefined {
  if (conditions.length === 0) return undefined;
  if (conditions.length === 1) return conditions[0];
  return or(...conditions) as SQL;
}

function domainWhere(
  query: DomainFilterQuery,
  ignoreAuthFailedAccounts: boolean,
  exclude?: DomainFilterField,
): SQL | undefined {
  const conditions: SQL[] = [];
  const now = new Date();

  const searchTerm = query.q ? normalizeDomainSearch(query.q).term : "";
  if (searchTerm) {
    conditions.push(
      or(
        domainTextConditionSql(domains.name, "contains", searchTerm),
        domainTextConditionSql(domains.unicodeName, "contains", searchTerm),
      ) as SQL,
    );
  }
  if (exclude !== "provider" && query.provider && query.provider.length > 0) {
    conditions.push(inArray(domains.providerId, query.provider));
  }
  if (exclude !== "accountId" && query.accountId && query.accountId.length > 0) {
    conditions.push(inArray(domains.accountId, query.accountId));
  }
  if (
    exclude !== "accountDisplayStatus" &&
    query.accountDisplayStatus &&
    query.accountDisplayStatus.length > 0
  ) {
    const statusConditions = query.accountDisplayStatus.map(accountDisplayStatusSql);
    const combined = orSql(statusConditions);
    if (combined) conditions.push(combined);
  }
  if (exclude !== "status" && query.status && query.status.length > 0) {
    conditions.push(inArray(domains.statusNorm, query.status));
  }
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

  if (exclude !== "expiry" && query.expiry && query.expiry.length > 0) {
    const expiryConditions = query.expiry.map((value) => expirySql(value, now));
    const combined = orSql(expiryConditions);
    if (combined) conditions.push(combined);
  }

  const conditionState = domainFilterStateFromQueryInput({
    condition: query.condition,
    match: query.match,
  });
  if (conditionState.conditions.length > 0) {
    const conditionSqls = conditionState.conditions.map((condition) =>
      domainConditionSql(condition, now),
    );
    if (conditionState.match === "any" && conditionSqls.length > 1) {
      conditions.push(or(...conditionSqls) as SQL);
    } else {
      const combined = and(...conditionSqls);
      if (combined) conditions.push(combined);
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
  flagsJson: domains.flagsJson,
  lastSyncedAt: domains.lastSyncedAt,
  detailSyncedAt: domains.detailSyncedAt,
  syncError: domains.syncError,
};

type DomainRow = {
  id: string;
  accountId: string;
  accountLabel: string;
  accountKind: string;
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
  flagsJson: string;
  lastSyncedAt: Date;
  detailSyncedAt: Date | null;
  syncError: string | null;
};

export interface DomainExportRecord {
  domain: DomainSummary;
  accountProfile: AccountProfile;
  flags: Record<string, unknown>;
  raw: Record<string, unknown>;
}

function toSummary(row: DomainRow): DomainSummary {
  return {
    id: row.id,
    accountId: row.accountId,
    accountLabel: row.accountLabel,
    accountKind: row.accountKind as DomainSummary["accountKind"],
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
    autoRenewKnown: isAutoRenewKnown(
      row.provider as DomainSummary["provider"],
      parseRecord(row.flagsJson),
    ),
    locked: row.locked,
    privacy: row.privacy,
    nameservers: parseNameservers(row.nameserversJson),
    nameserversKnown: isNameserversKnown(parseRecord(row.flagsJson)),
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

const DOMAIN_ID_BATCH_SIZE = 500;

export function listDomainsByIds(database: AppDatabase, ids: string[]): DomainSummary[] {
  const uniqueIds = [...new Set(ids)];
  if (uniqueIds.length === 0) return [];
  const rows: DomainRow[] = [];
  for (let index = 0; index < uniqueIds.length; index += DOMAIN_ID_BATCH_SIZE) {
    const batch = uniqueIds.slice(index, index + DOMAIN_ID_BATCH_SIZE);
    rows.push(
      ...(database.db
        .select(selectDomain)
        .from(domains)
        .innerJoin(providerAccounts, eq(domains.accountId, providerAccounts.id))
        .where(inArray(domains.id, batch))
        .all() as DomainRow[]),
    );
  }
  const items = rows.map(toSummary);
  items.sort((left, right) => {
    if (left.name < right.name) return -1;
    if (left.name > right.name) return 1;
    return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
  });
  return items;
}

const selectExportAccountProfile = {
  accountLoginName: providerAccounts.loginName,
  accountProfileEmail: providerAccounts.profileEmail,
  accountProfileName: providerAccounts.profileName,
  accountExternalId: providerAccounts.externalId,
};

type DomainExportRow = DomainRow & {
  flagsJson: string;
  rawJson: string;
  accountLoginName: string | null;
  accountProfileEmail: string | null;
  accountProfileName: string | null;
  accountExternalId: string | null;
};

function toExportRecord(row: DomainExportRow): DomainExportRecord {
  return {
    domain: toSummary(row),
    accountProfile: profileFromColumns({
      loginName: row.accountLoginName,
      profileEmail: row.accountProfileEmail,
      profileName: row.accountProfileName,
      externalId: row.accountExternalId,
    }),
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
    .select({
      ...selectDomain,
      ...selectExportAccountProfile,
      flagsJson: domains.flagsJson,
      rawJson: domains.rawJson,
    })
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
    .select({
      ...selectDomain,
      ...selectExportAccountProfile,
      flagsJson: domains.flagsJson,
      rawJson: domains.rawJson,
    })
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
      canDisable: supported && dnssecStatus === "enabled",
    },
    registryDomain: null,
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

type StatsSourceRow = {
  id: string;
  accountId: string;
  accountLabel: string;
  accountStatus: string;
  accountLastErrorCode: string | null;
  provider: string;
  name: string;
  tld: string;
  statusNorm: string;
  expiresAt: Date | null;
  autoRenew: boolean;
  flagsJson: string;
  locked: boolean;
  privacy: boolean;
  lastSyncedAt: Date;
};

function readStatsSourceRows(database: AppDatabase, where?: SQL): StatsSourceRow[] {
  const base = database.db
    .select({
      id: domains.id,
      accountId: domains.accountId,
      accountLabel: providerAccounts.label,
      accountStatus: providerAccounts.status,
      accountLastErrorCode: providerAccounts.lastErrorCode,
      provider: domains.providerId,
      name: domains.name,
      tld: domains.tld,
      statusNorm: domains.statusNorm,
      expiresAt: domains.expiresAt,
      autoRenew: domains.autoRenew,
      flagsJson: domains.flagsJson,
      locked: domains.locked,
      privacy: domains.privacy,
      lastSyncedAt: domains.lastSyncedAt,
    })
    .from(domains)
    .innerJoin(providerAccounts, eq(domains.accountId, providerAccounts.id));
  return (where ? base.where(where) : base).all();
}

function dedupDomainKey(name: string): string {
  return name.trim().toLowerCase();
}

function isStatsRowBlocked(row: StatsSourceRow): boolean {
  return row.accountStatus === "error" && row.accountLastErrorCode === "PROVIDER_AUTH";
}

const ACCOUNT_STATUS_SORT_RANK: Record<string, number> = {
  connected: 0,
  error: 1,
  unknown: 2,
};

function compareStatsSourceRows(left: StatsSourceRow, right: StatsSourceRow): number {
  const blockedDiff = Number(isStatsRowBlocked(left)) - Number(isStatsRowBlocked(right));
  if (blockedDiff !== 0) return blockedDiff;
  const statusDiff =
    (ACCOUNT_STATUS_SORT_RANK[left.accountStatus] ?? 3) -
    (ACCOUNT_STATUS_SORT_RANK[right.accountStatus] ?? 3);
  if (statusDiff !== 0) return statusDiff;
  const syncDiff = right.lastSyncedAt.getTime() - left.lastSyncedAt.getTime();
  if (syncDiff !== 0) return syncDiff;
  const labelDiff = left.accountLabel.localeCompare(right.accountLabel, "zh-CN", {
    numeric: true,
    sensitivity: "base",
  });
  if (labelDiff !== 0) return labelDiff;
  const accountDiff = left.accountId.localeCompare(right.accountId);
  if (accountDiff !== 0) return accountDiff;
  return left.id.localeCompare(right.id);
}

function dedupeStatsSourceRows(rows: readonly StatsSourceRow[]): {
  rows: StatsSourceRow[];
  duplicateDomains: number;
  duplicateAccountIds: string[];
} {
  const byKey = new Map<
    string,
    { row: StatsSourceRow; recordCount: number; accountIds: Set<string> }
  >();
  for (const row of rows) {
    const key = dedupDomainKey(row.name);
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, { row, recordCount: 1, accountIds: new Set([row.accountId]) });
      continue;
    }
    existing.recordCount += 1;
    existing.accountIds.add(row.accountId);
    if (compareStatsSourceRows(row, existing.row) < 0) existing.row = row;
  }
  const deduped: StatsSourceRow[] = [];
  let duplicateDomains = 0;
  const duplicateAccounts = new Set<string>();
  for (const entry of byKey.values()) {
    deduped.push(entry.row);
    if (entry.recordCount >= 2) {
      duplicateDomains += 1;
      for (const accountId of entry.accountIds) duplicateAccounts.add(accountId);
    }
  }
  return {
    rows: deduped,
    duplicateDomains,
    duplicateAccountIds: [...duplicateAccounts].sort(),
  };
}

function summarizeGlobalDedup(
  rows: readonly StatsSourceRow[],
  ignoreAuthFailedAccounts: boolean,
): {
  buckets: StatsSummary["buckets"];
  duplicateDomains: number;
  duplicateAccountIds: string[];
} {
  const deduped = dedupeStatsSourceRows(rows);
  const buckets = { active: 0, accountBlocked: 0, stopped: 0, total: deduped.rows.length };
  for (const row of deduped.rows) {
    const accountBlocked = isStatsRowBlocked(row);
    if (accountBlocked) buckets.accountBlocked += 1;
    else buckets.active += 1;
    if (row.statusNorm === "suspended" && (!ignoreAuthFailedAccounts || !accountBlocked)) {
      buckets.stopped += 1;
    }
  }
  return {
    buckets,
    duplicateDomains: deduped.duplicateDomains,
    duplicateAccountIds: deduped.duplicateAccountIds,
  };
}

export function countDomainBuckets(
  database: AppDatabase,
  ignoreAuthFailedAccounts = readIgnoreAuthFailedAccounts(database),
): StatsSummary["buckets"] {
  return summarizeGlobalDedup(readStatsSourceRows(database), ignoreAuthFailedAccounts).buckets;
}

export function getStats(database: AppDatabase, query: DomainListQuery): StatsSummary {
  const ignoreAuthFailedAccounts = readIgnoreAuthFailedAccounts(database);
  const where = domainWhere(query, ignoreAuthFailedAccounts);
  const allRows = readStatsSourceRows(database);
  const globalDedup = summarizeGlobalDedup(allRows, ignoreAuthFailedAccounts);
  const matchedRows = where ? readStatsSourceRows(database, where) : allRows;
  const rows = dedupeStatsSourceRows(matchedRows).rows;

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

  for (const row of matchedRows) {
    if (!latestSyncedAt || row.lastSyncedAt > latestSyncedAt) latestSyncedAt = row.lastSyncedAt;
  }

  for (const row of rows) {
    statusCounts.set(row.statusNorm, (statusCounts.get(row.statusNorm) ?? 0) + 1);
    providerCounts.set(row.provider, (providerCounts.get(row.provider) ?? 0) + 1);
    accountCounts.set(row.accountId, (accountCounts.get(row.accountId) ?? 0) + 1);
    tldCounts.set(row.tld, (tldCounts.get(row.tld) ?? 0) + 1);
    const providerKey = row.provider as keyof typeof PROVIDER_AUTO_RENEW_KNOWN;
    if (isAutoRenewKnown(providerKey, parseRecord(row.flagsJson)) && !row.autoRenew)
      autoRenewOff += 1;
    if (PROVIDER_LOCK_KNOWN[providerKey] && !row.locked) lockOff += 1;
    if (!row.privacy) privacyOff += 1;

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
    buckets: globalDedup.buckets,
    duplicateDomains: globalDedup.duplicateDomains,
    duplicateAccountIds: globalDedup.duplicateAccountIds,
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

type DomainFacetRow = {
  providerId: string;
  accountId: string;
  statusNorm: string;
  accountStatus: string;
  accountLastErrorCode: string | null;
  expiresAt: Date | null;
};

function readFacetRows(
  database: AppDatabase,
  query: DomainFilterQuery,
  ignoreAuthFailedAccounts: boolean,
  exclude: DomainFilterField,
): DomainFacetRow[] {
  const base = database.db
    .select({
      providerId: domains.providerId,
      accountId: domains.accountId,
      statusNorm: domains.statusNorm,
      accountStatus: providerAccounts.status,
      accountLastErrorCode: providerAccounts.lastErrorCode,
      expiresAt: domains.expiresAt,
    })
    .from(domains)
    .innerJoin(providerAccounts, eq(domains.accountId, providerAccounts.id));
  const where = domainWhere(query, ignoreAuthFailedAccounts, exclude);
  return (where ? base.where(where) : base).all() as DomainFacetRow[];
}

/**
 * 列头多选筛选的出现次数：每个字段在当前其他条件（含搜索/分类/忽略设置/其他筛选字段）下统计，
 * 排除该字段自身的筛选值，仅返回 count > 0 的选项；语义与列表/导出 domainWhere 一致。
 */
export function getDomainFacets(
  database: AppDatabase,
  query: DomainFilterQuery,
): DomainFacetsResponse {
  const ignoreAuthFailedAccounts = readIgnoreAuthFailedAccounts(database);
  const now = Date.now();

  const providerCounts = new Map<string, number>();
  for (const row of readFacetRows(database, query, ignoreAuthFailedAccounts, "provider")) {
    providerCounts.set(row.providerId, (providerCounts.get(row.providerId) ?? 0) + 1);
  }
  const provider = PROVIDERS.filter((value) => (providerCounts.get(value) ?? 0) > 0).map(
    (value) => ({ value, count: providerCounts.get(value) ?? 0 }),
  );

  const accountCounts = new Map<string, number>();
  for (const row of readFacetRows(database, query, ignoreAuthFailedAccounts, "accountId")) {
    accountCounts.set(row.accountId, (accountCounts.get(row.accountId) ?? 0) + 1);
  }
  const accountId = [...accountCounts.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((left, right) => left.value.localeCompare(right.value));

  const accountDisplayCounts = new Map<string, number>();
  for (const row of readFacetRows(
    database,
    query,
    ignoreAuthFailedAccounts,
    "accountDisplayStatus",
  )) {
    const accountStatus = row.accountStatus as AccountStatus;
    const blocked = accountStatus === "error" && row.accountLastErrorCode === "PROVIDER_AUTH";
    const displayStatus = resolveDomainAccountDisplayStatus(accountStatus, blocked);
    accountDisplayCounts.set(displayStatus, (accountDisplayCounts.get(displayStatus) ?? 0) + 1);
  }
  const accountDisplayStatus = DOMAIN_ACCOUNT_DISPLAY_STATUSES.filter(
    (value) => (accountDisplayCounts.get(value) ?? 0) > 0,
  ).map((value) => ({ value, count: accountDisplayCounts.get(value) ?? 0 }));

  const statusCounts = new Map<string, number>();
  for (const row of readFacetRows(database, query, ignoreAuthFailedAccounts, "status")) {
    statusCounts.set(row.statusNorm, (statusCounts.get(row.statusNorm) ?? 0) + 1);
  }
  const status = NORMALIZED_STATUSES.filter((value) => (statusCounts.get(value) ?? 0) > 0).map(
    (value) => ({ value, count: statusCounts.get(value) ?? 0 }),
  );

  const expiryRows = readFacetRows(database, query, ignoreAuthFailedAccounts, "expiry");
  const expiry = DOMAIN_EXPIRY_FILTERS.map((value) => {
    let count = 0;
    for (const row of expiryRows) {
      if (matchesDomainExpiry(row.statusNorm as NormalizedStatus, row.expiresAt, value, now)) {
        count += 1;
      }
    }
    return { value, count };
  }).filter((entry) => entry.count > 0);

  return {
    provider,
    accountId,
    accountDisplayStatus,
    status,
    expiry,
  };
}
