import {
  type DomainSummary,
  isRegistryFallbackCandidate,
  type RegistryDomainResolveItem,
  type RegistryDomainSnapshot,
  type RegistryDomainSummary,
  registryDomainSnapshotFromLookup,
  registryDomainSnapshotSchema,
  registryDomainSummaryFromSnapshot,
  type WhoisLookupResult,
} from "@domain-dashboard/shared";
import { eq, inArray } from "drizzle-orm";
import type { AppDatabase } from "../db/client.js";
import { registryDomainCache, registryNameserverCache } from "../db/schema.js";
import type { WhoisService } from "../whois/lookup.js";
import { listDomainsByIds } from "./query.js";

const DEFAULT_RESOLVE_CONCURRENCY = 2;
export const DEFAULT_REGISTRY_COOLDOWN_MS = 30 * 60 * 1000;
export const REGISTRY_AUTO_COOLDOWN_CODE = "REGISTRY_AUTO_COOLDOWN";

type WhoisResolver = Pick<WhoisService, "lookup">;

interface SnapshotRow {
  domain: string;
  snapshotJson: string | null;
  status: string | null;
  source: string | null;
  fetchedAt: Date | null;
  lastAttemptAt: Date | null;
  lastErrorCode: string | null;
  updatedAt: Date;
}

interface OldNameserverRow {
  domain: string;
  kind: string;
  nameserversJson: string;
  source: string | null;
  fetchedAt: Date;
  updatedAt: Date;
}

interface ResolveOutcome {
  summary: RegistryDomainSummary | null;
  errorCode: string | null;
}

export interface RegistryDomainServiceOptions {
  concurrency?: number;
  cooldownMs?: number;
  now?: () => number;
}

function normalizeCacheDomain(domain: string): string {
  return domain.trim().toLowerCase();
}

function parseSource(value: string | null): "rdap" | "whois" | null {
  return value === "rdap" || value === "whois" ? value : null;
}

function parseNameservers(value: string): string[] {
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return [];
    return [
      ...new Set(
        parsed.filter((item): item is string => typeof item === "string" && item.length > 0),
      ),
    ];
  } catch {
    return [];
  }
}

function parseSnapshotRow(row: SnapshotRow): RegistryDomainSnapshot | null {
  if (!row.snapshotJson) return null;
  try {
    const parsed = registryDomainSnapshotSchema.safeParse(JSON.parse(row.snapshotJson));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** 旧 `registry_nameserver_cache` 行转换为仅名称服务器的部分快照。 */
function oldNameserverRowToSnapshot(row: OldNameserverRow): RegistryDomainSnapshot | null {
  const nameservers = parseNameservers(row.nameserversJson);
  const status = row.kind === "not_registered" ? "not_registered" : "registered";
  const parsed = registryDomainSnapshotSchema.safeParse({
    domain: row.domain,
    status,
    source: parseSource(row.source),
    tld: null,
    unicodeName: null,
    punycodeName: null,
    registry: null,
    reseller: null,
    registrar: null,
    registrarIanaId: null,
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
    nameservers,
    nameserverDetails: nameservers.map((host) => ({ host, ipv4: [], ipv6: [] })),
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
    fetchedAt: row.fetchedAt.toISOString(),
    durationMs: 0,
    partial: true,
  });
  return parsed.success ? parsed.data : null;
}

function failureCodeForStatus(status: WhoisLookupResult["status"]): string {
  if (status === "timeout" || status === "invalid") return status;
  return "REGISTRY_DOMAIN_UNAVAILABLE";
}

function withValidFetchedAt(
  snapshot: RegistryDomainSnapshot,
  nowMs: number,
): RegistryDomainSnapshot {
  return Number.isNaN(Date.parse(snapshot.fetchedAt))
    ? { ...snapshot, fetchedAt: new Date(nowMs).toISOString() }
    : snapshot;
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const runnerCount = Math.min(Math.max(1, concurrency), items.length);
  const runners = Array.from({ length: runnerCount }, async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await worker(items[index] as T, index);
    }
  });
  await Promise.all(runners);
  return results;
}

/**
 * 域名注册局基本信息长期快照缓存。
 *
 * - 列表/详情只读本地快照：新表优先；新表无快照时回退旧名称服务器缓存为 partial 快照。
 * - 确定性查询结果（registered/not_registered）长期保存；失败只记录尝试与错误码，不覆盖旧快照。
 * - 批量补齐只处理当前页兜底对象与无快照域名，并发受限、同域名去重、失败后冷却。
 */
export class RegistryDomainService {
  private readonly database: AppDatabase;
  private readonly whois: WhoisResolver;
  private readonly concurrency: number;
  private readonly cooldownMs: number;
  private readonly now: () => number;
  private readonly inFlight = new Map<string, Promise<ResolveOutcome>>();
  private activeLookups = 0;
  private readonly lookupWaiters: Array<() => void> = [];

  constructor(
    database: AppDatabase,
    whois: WhoisResolver,
    options: RegistryDomainServiceOptions = {},
  ) {
    this.database = database;
    this.whois = whois;
    this.concurrency = Math.max(1, options.concurrency ?? DEFAULT_RESOLVE_CONCURRENCY);
    this.cooldownMs = Math.max(0, options.cooldownMs ?? DEFAULT_REGISTRY_COOLDOWN_MS);
    this.now = options.now ?? Date.now;
  }

  /** 读取单个域名的完整快照；新表无快照时回退旧名称服务器缓存（partial=true）。 */
  getSnapshot(domain: string): RegistryDomainSnapshot | null {
    const key = normalizeCacheDomain(domain);
    if (!key) return null;
    return this.getSnapshots([key]).get(key) ?? null;
  }

  getSummary(domain: string): RegistryDomainSummary | null {
    const snapshot = this.getSnapshot(domain);
    return snapshot ? registryDomainSummaryFromSnapshot(snapshot) : null;
  }

  /** 批量读取完整快照，返回值以规范化后的域名为键。 */
  getSnapshots(domainNames: string[]): Map<string, RegistryDomainSnapshot> {
    const keys = [...new Set(domainNames.map(normalizeCacheDomain).filter(Boolean))];
    const result = new Map<string, RegistryDomainSnapshot>();
    if (keys.length === 0) return result;
    const chunkSize = 500;
    for (let index = 0; index < keys.length; index += chunkSize) {
      const chunk = keys.slice(index, index + chunkSize);
      const rows = this.database.db
        .select()
        .from(registryDomainCache)
        .where(inArray(registryDomainCache.domain, chunk))
        .all() as SnapshotRow[];
      for (const row of rows) {
        const snapshot = parseSnapshotRow(row);
        if (snapshot) result.set(row.domain, snapshot);
      }
    }
    const fallbackKeys = keys.filter((key) => !result.has(key));
    if (fallbackKeys.length > 0) {
      for (let index = 0; index < fallbackKeys.length; index += chunkSize) {
        const chunk = fallbackKeys.slice(index, index + chunkSize);
        const oldRows = this.database.db
          .select()
          .from(registryNameserverCache)
          .where(inArray(registryNameserverCache.domain, chunk))
          .all() as OldNameserverRow[];
        for (const row of oldRows) {
          const snapshot = oldNameserverRowToSnapshot(row);
          if (snapshot) result.set(row.domain, snapshot);
        }
      }
    }
    return result;
  }

  /** 批量读取列表/批量补齐使用的紧凑摘要。 */
  getSummaries(domainNames: string[]): Map<string, RegistryDomainSummary> {
    const snapshots = this.getSnapshots(domainNames);
    const result = new Map<string, RegistryDomainSummary>();
    for (const [key, snapshot] of snapshots) {
      result.set(key, registryDomainSummaryFromSnapshot(snapshot));
    }
    return result;
  }

  /**
   * 把 WHOIS 查询结果写入长期快照：
   * - 确定性结果写入/覆盖完整快照；
   * - 非确定性结果只更新尝试时间与错误码，不覆盖旧快照。
   */
  rememberLookup(domain: string, result: WhoisLookupResult): RegistryDomainSnapshot | null {
    const key = normalizeCacheDomain(domain);
    if (!key) return null;
    const snapshot = registryDomainSnapshotFromLookup(result);
    if (!snapshot) {
      this.recordAttempt(key, result.errorCode ?? failureCodeForStatus(result.status));
      return null;
    }
    const normalized = withValidFetchedAt(snapshot, this.now());
    this.persistSnapshot(key, normalized);
    return normalized;
  }

  /**
   * 为当前页兜底对象补齐注册局快照：
   * - 未知 ID 与非兜底对象忽略；
   * - 已有快照（含旧缓存部分快照）直接返回摘要，不访问注册局；
   * - 无快照但处于失败冷却中返回 REGISTRY_AUTO_COOLDOWN，不访问注册局；
   * - 仅缺失域名调用 WhoisService（并发受限、同域名去重）。
   */
  async resolve(domainIds: string[]): Promise<RegistryDomainResolveItem[]> {
    const uniqueIds = [...new Set(domainIds)];
    if (uniqueIds.length === 0) return [];
    const domainsById = new Map(
      listDomainsByIds(this.database, uniqueIds).map((item) => [item.id, item] as const),
    );
    const eligible: DomainSummary[] = [];
    for (const id of uniqueIds) {
      const item = domainsById.get(id);
      if (item && isRegistryFallbackCandidate(item)) eligible.push(item);
    }
    if (eligible.length === 0) return [];

    const snapshots = this.getSnapshots(eligible.map((item) => item.name));
    const items: RegistryDomainResolveItem[] = new Array(eligible.length);
    const missing: Array<{ index: number; domainId: string; domain: string }> = [];
    eligible.forEach((domain, index) => {
      const key = normalizeCacheDomain(domain.name);
      const snapshot = snapshots.get(key);
      if (snapshot) {
        items[index] = {
          domainId: domain.id,
          registryDomain: registryDomainSummaryFromSnapshot(snapshot),
          errorCode: null,
        };
        return;
      }
      if (this.isCoolingDown(key)) {
        items[index] = {
          domainId: domain.id,
          registryDomain: null,
          errorCode: REGISTRY_AUTO_COOLDOWN_CODE,
        };
        return;
      }
      missing.push({ index, domainId: domain.id, domain: key });
    });

    await mapWithConcurrency(missing, this.concurrency, async (entry) => {
      const outcome = await this.resolveOne(entry.domain);
      items[entry.index] = {
        domainId: entry.domainId,
        registryDomain: outcome.summary,
        errorCode: outcome.errorCode,
      };
    });
    return items;
  }

  private resolveOne(domain: string): Promise<ResolveOutcome> {
    const existing = this.inFlight.get(domain);
    if (existing) return existing;
    const task = (async (): Promise<ResolveOutcome> => {
      const snapshot = this.getSnapshot(domain);
      if (snapshot) {
        return { summary: registryDomainSummaryFromSnapshot(snapshot), errorCode: null };
      }
      if (this.isCoolingDown(domain)) {
        return { summary: null, errorCode: REGISTRY_AUTO_COOLDOWN_CODE };
      }
      let result: WhoisLookupResult;
      await this.acquireLookupSlot();
      try {
        result = await this.whois.lookup(domain);
      } catch {
        const errorCode = "REGISTRY_DOMAIN_LOOKUP_FAILED";
        try {
          this.recordAttempt(domain, errorCode);
        } catch {
          // 记录失败尝试不阻断响应。
        }
        return { summary: null, errorCode };
      } finally {
        this.releaseLookupSlot();
      }
      const lookupSnapshot = registryDomainSnapshotFromLookup(result);
      if (!lookupSnapshot) {
        const errorCode = result.errorCode ?? failureCodeForStatus(result.status);
        try {
          this.recordAttempt(domain, errorCode);
        } catch {
          // 记录失败尝试不阻断响应。
        }
        return { summary: null, errorCode };
      }
      const normalized = withValidFetchedAt(lookupSnapshot, this.now());
      try {
        this.persistSnapshot(domain, normalized);
      } catch {
        // 缓存落库失败时仍返回本次确定性摘要；下次访问再尝试落库。
      }
      return { summary: registryDomainSummaryFromSnapshot(normalized), errorCode: null };
    })();
    this.inFlight.set(domain, task);
    void task.finally(() => {
      if (this.inFlight.get(domain) === task) this.inFlight.delete(domain);
    });
    return task;
  }

  private acquireLookupSlot(): Promise<void> {
    if (this.activeLookups < this.concurrency) {
      this.activeLookups += 1;
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      this.lookupWaiters.push(resolve);
    });
  }

  private releaseLookupSlot(): void {
    this.activeLookups = Math.max(0, this.activeLookups - 1);
    if (this.activeLookups >= this.concurrency) return;
    const next = this.lookupWaiters.shift();
    if (!next) return;
    this.activeLookups += 1;
    next();
  }

  private isCoolingDown(domain: string): boolean {
    const row = this.database.db
      .select({
        lastAttemptAt: registryDomainCache.lastAttemptAt,
        lastErrorCode: registryDomainCache.lastErrorCode,
      })
      .from(registryDomainCache)
      .where(eq(registryDomainCache.domain, domain))
      .get();
    if (!row?.lastAttemptAt || row.lastErrorCode === null) return false;
    return this.now() - row.lastAttemptAt.getTime() < this.cooldownMs;
  }

  private persistSnapshot(domain: string, snapshot: RegistryDomainSnapshot): void {
    const now = new Date(this.now());
    const fetchedAt = new Date(snapshot.fetchedAt);
    const snapshotJson = JSON.stringify(snapshot);
    this.database.db
      .insert(registryDomainCache)
      .values({
        domain,
        snapshotJson,
        status: snapshot.status,
        source: snapshot.source,
        fetchedAt,
        lastAttemptAt: now,
        lastErrorCode: null,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: registryDomainCache.domain,
        set: {
          snapshotJson,
          status: snapshot.status,
          source: snapshot.source,
          fetchedAt,
          lastAttemptAt: now,
          lastErrorCode: null,
          updatedAt: now,
        },
      })
      .run();
  }

  private recordAttempt(domain: string, errorCode: string): void {
    const now = new Date(this.now());
    this.database.db
      .insert(registryDomainCache)
      .values({
        domain,
        snapshotJson: null,
        status: null,
        source: null,
        fetchedAt: null,
        lastAttemptAt: now,
        lastErrorCode: errorCode,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: registryDomainCache.domain,
        set: {
          lastAttemptAt: now,
          lastErrorCode: errorCode,
          updatedAt: now,
        },
      })
      .run();
  }
}
