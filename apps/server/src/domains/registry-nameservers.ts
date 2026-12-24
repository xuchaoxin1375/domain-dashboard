import {
  isNameserversKnown,
  type RegistryNameserverKind,
  type RegistryNameserverResolveItem,
  type RegistryNameservers,
  type WhoisLookupResult,
} from "@domain-dashboard/shared";
import { eq, inArray } from "drizzle-orm";
import type { AppDatabase } from "../db/client.js";
import { domains, registryNameserverCache } from "../db/schema.js";
import type { WhoisService } from "../whois/lookup.js";

const DEFAULT_RESOLVE_CONCURRENCY = 2;

type WhoisResolver = Pick<WhoisService, "lookup">;

interface CachedRow {
  domain: string;
  kind: string;
  nameserversJson: string;
  source: string | null;
  fetchedAt: Date;
}

interface CachedRecord {
  domain: string;
  reference: RegistryNameservers;
}

interface ResolveOutcome {
  record: CachedRecord | null;
  errorCode: string | null;
}

export interface RegistryNameserverServiceOptions {
  concurrency?: number;
  now?: () => number;
}

function normalizeCacheDomain(domain: string): string {
  return domain.trim().toLowerCase();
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

function toRegistryNameservers(row: CachedRow): RegistryNameservers {
  const source = row.source === "rdap" || row.source === "whois" ? row.source : null;
  return {
    kind: row.kind as RegistryNameserverKind,
    nameservers: parseNameservers(row.nameserversJson),
    source,
    fetchedAt: row.fetchedAt.toISOString(),
  };
}

function registryNameserversFromLookup(result: WhoisLookupResult): RegistryNameservers | null {
  const fetchedAt = Number.isNaN(Date.parse(result.fetchedAt))
    ? new Date().toISOString()
    : result.fetchedAt;
  if (result.status === "registered") {
    const hosts = [
      ...new Set(
        (result.nameserverDetails.length > 0
          ? result.nameserverDetails.map((detail) => detail.host)
          : result.nameservers
        ).filter((host) => typeof host === "string" && host.length > 0),
      ),
    ];
    return {
      kind: hosts.length > 0 ? "available" : "empty",
      nameservers: hosts,
      source: result.source,
      fetchedAt,
    };
  }
  if (result.status === "not_registered") {
    return { kind: "not_registered", nameservers: [], source: result.source, fetchedAt };
  }
  return null;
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

function parseFlags(value: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(value) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/**
 * 域名列表的注册局名称服务器兜底缓存。
 *
 * 缓存长期有效，只保存确定性结论；列表读取只查本地 SQLite，缺失项由批量接口按需补齐。
 * 已有缓存不会自动刷新，只有域名详情 WHOIS 查询（含用户手动刷新）成功后才覆盖。
 */
export class RegistryNameserverService {
  private readonly database: AppDatabase;
  private readonly whois: WhoisResolver;
  private readonly concurrency: number;
  private readonly now: () => number;
  private readonly inFlight = new Map<string, Promise<ResolveOutcome>>();

  constructor(
    database: AppDatabase,
    whois: WhoisResolver,
    options: RegistryNameserverServiceOptions = {},
  ) {
    this.database = database;
    this.whois = whois;
    this.concurrency = Math.max(1, options.concurrency ?? DEFAULT_RESOLVE_CONCURRENCY);
    this.now = options.now ?? Date.now;
  }

  /** 读取单个域名的缓存；未命中返回 null。 */
  get(domain: string): RegistryNameservers | null {
    return this.readRecord(domain)?.reference ?? null;
  }

  /** 批量读取缓存，返回值以规范化后的域名为键。 */
  getMany(domainNames: string[]): Map<string, RegistryNameservers> {
    const keys = [...new Set(domainNames.map(normalizeCacheDomain).filter(Boolean))];
    const result = new Map<string, RegistryNameservers>();
    if (keys.length === 0) return result;
    const rows = this.database.db
      .select()
      .from(registryNameserverCache)
      .where(inArray(registryNameserverCache.domain, keys))
      .all() as CachedRow[];
    for (const row of rows) {
      result.set(row.domain, toRegistryNameservers(row));
    }
    return result;
  }

  /**
   * 把 WHOIS 查询结果中的确定性结论写入/覆盖长期缓存。
   * 超时、失败、无效等非确定性结果返回 null 且不触碰旧缓存。
   */
  rememberLookup(domain: string, result: WhoisLookupResult): RegistryNameservers | null {
    const key = normalizeCacheDomain(domain);
    if (!key) return null;
    const reference = registryNameserversFromLookup(result);
    if (!reference) return null;
    const fetchedAtMs = Date.parse(reference.fetchedAt);
    const fetchedAt = new Date(Number.isNaN(fetchedAtMs) ? this.now() : fetchedAtMs);
    const updatedAt = new Date(this.now());
    this.database.db
      .insert(registryNameserverCache)
      .values({
        domain: key,
        kind: reference.kind,
        nameserversJson: JSON.stringify(reference.nameservers),
        source: reference.source,
        fetchedAt,
        updatedAt,
      })
      .onConflictDoUpdate({
        target: registryNameserverCache.domain,
        set: {
          kind: reference.kind,
          nameserversJson: JSON.stringify(reference.nameservers),
          source: reference.source,
          fetchedAt,
          updatedAt,
        },
      })
      .run();
    return reference;
  }

  /**
   * 为当前页面上 NS 回读受限的域名补齐缓存：
   * - 未知 ID 与 nameserversKnown=true 的域名直接忽略；
   * - 已有缓存的域名直接返回，不访问注册局；
   * - 仅缺失缓存的域名调用 WhoisService（并发受限、同域名去重）。
   */
  async resolve(domainIds: string[]): Promise<RegistryNameserverResolveItem[]> {
    const uniqueIds = [...new Set(domainIds)];
    if (uniqueIds.length === 0) return [];
    const rows = this.database.db
      .select({ id: domains.id, name: domains.name, flagsJson: domains.flagsJson })
      .from(domains)
      .where(inArray(domains.id, uniqueIds))
      .all();
    const eligibleById = new Map<string, string>();
    for (const row of rows) {
      if (!isNameserversKnown(parseFlags(row.flagsJson))) {
        eligibleById.set(row.id, normalizeCacheDomain(row.name));
      }
    }
    const eligibleIds = uniqueIds.filter((id) => eligibleById.has(id));
    if (eligibleIds.length === 0) return [];

    const cached = this.getMany(eligibleIds.map((id) => eligibleById.get(id) as string));
    const items = new Array<RegistryNameserverResolveItem>(eligibleIds.length);
    const missing: Array<{ index: number; domainId: string; domain: string }> = [];
    eligibleIds.forEach((domainId, index) => {
      const domain = eligibleById.get(domainId) as string;
      const reference = cached.get(domain) ?? null;
      if (reference) {
        items[index] = { domainId, registryNameservers: reference, errorCode: null };
      } else {
        missing.push({ index, domainId, domain });
      }
    });

    await mapWithConcurrency(missing, this.concurrency, async (entry) => {
      const outcome = await this.resolveOne(entry.domain);
      items[entry.index] = {
        domainId: entry.domainId,
        registryNameservers: outcome.record?.reference ?? null,
        errorCode: outcome.errorCode,
      };
    });
    return items;
  }

  private resolveOne(domain: string): Promise<ResolveOutcome> {
    const existing = this.inFlight.get(domain);
    if (existing) return existing;
    const task = (async (): Promise<ResolveOutcome> => {
      const cached = this.readRecord(domain);
      if (cached) return { record: cached, errorCode: null };
      try {
        const result = await this.whois.lookup(domain);
        const reference = this.rememberLookup(domain, result);
        if (!reference) {
          return {
            record: null,
            errorCode: result.errorCode ?? "REGISTRY_NAMESERVER_UNAVAILABLE",
          };
        }
        return { record: { domain, reference }, errorCode: null };
      } catch {
        return { record: null, errorCode: "REGISTRY_NAMESERVER_LOOKUP_FAILED" };
      }
    })();
    this.inFlight.set(domain, task);
    void task.finally(() => {
      if (this.inFlight.get(domain) === task) this.inFlight.delete(domain);
    });
    return task;
  }

  private readRecord(domain: string): CachedRecord | null {
    const key = normalizeCacheDomain(domain);
    if (!key) return null;
    const row = this.database.db
      .select()
      .from(registryNameserverCache)
      .where(eq(registryNameserverCache.domain, key))
      .get() as CachedRow | undefined;
    if (!row) return null;
    return { domain: row.domain, reference: toRegistryNameservers(row) };
  }
}
