import type {
  DomainListItem,
  RegistryNameserverResolveResponse,
  RegistryNameservers,
  WhoisLookupResult,
  WhoisSource,
} from "@domain-dashboard/shared";
import { formatDateTime } from "./format.js";

interface RegistryReferenceMeta {
  source: WhoisSource | null;
  fetchedAt: string | null;
  cached: boolean;
}

export type RegistryNameserverReference =
  | (RegistryReferenceMeta & { kind: "available"; hosts: string[] })
  | (RegistryReferenceMeta & { kind: "empty" })
  | (RegistryReferenceMeta & { kind: "not_registered" })
  | (RegistryReferenceMeta & {
      kind: "unavailable";
      message: string;
      errorCode: string | null;
    });

export function needsRegistryNameserverReference(
  flags: Record<string, unknown> | null | undefined,
): boolean {
  return flags?.nameserversKnown === false;
}

/** 列表项是否可能使用注册局名称服务器兜底（NS 回读受限且 API 未返回 NS）。 */
export function canUseRegistryNameserverFallback(
  domain: Pick<DomainListItem, "nameservers" | "nameserversKnown">,
): boolean {
  return !domain.nameserversKnown && domain.nameservers.length === 0;
}

/** 当前页需要向批量接口请求补齐的域名 ID：仅 NS 回读受限且尚无缓存的项。 */
export function pendingRegistryNameserverDomainIds(items: DomainListItem[]): string[] {
  return items
    .filter((domain) => canUseRegistryNameserverFallback(domain) && !domain.registryNameservers)
    .map((domain) => domain.id);
}

export interface DomainListRegistryFallback {
  hosts: string[];
  primaryHost: string;
  extraCount: number;
  source: WhoisSource | null;
  fetchedAt: string;
  title: string;
  ariaLabel: string;
  srText: string;
  cardText: string;
}

/**
 * 生成域名列表（表格与卡片）的注册局兜底展示模型。
 * 仅在缓存为 available 且有 host 时返回；其余情况列表保持既有 `—` 与限制说明。
 */
export function describeDomainListRegistryFallback(
  domain: Pick<DomainListItem, "nameservers" | "nameserversKnown" | "registryNameservers">,
): DomainListRegistryFallback | null {
  if (!canUseRegistryNameserverFallback(domain)) return null;
  const reference = domain.registryNameservers;
  if (reference?.kind !== "available") return null;
  const hosts = [...new Set(reference.nameservers.filter(Boolean))];
  if (hosts.length === 0) return null;
  const source: WhoisSource | null = reference.source;
  const sourceLabel = source ? source.toUpperCase() : "注册局";
  const queriedAt = formatDateTime(reference.fetchedAt);
  const hostList = hosts.join(", ");
  const title = `注册局参考（非注册商 API 返回）· 来源：${sourceLabel} · 上次查询：${queriedAt} · 可能有延迟；点击查看详情或刷新。名称服务器：${hostList}`;
  const ariaLabel = `注册局参考（非注册商 API 返回），来源 ${sourceLabel}，上次查询于 ${queriedAt}，可能有延迟：${hostList}`;
  return {
    hosts,
    primaryHost: hosts[0] as string,
    extraCount: hosts.length - 1,
    source,
    fetchedAt: reference.fetchedAt,
    title,
    ariaLabel,
    srText: `注册局参考（非注册商 API 返回），来源 ${sourceLabel}，上次查询于 ${queriedAt}，可能有延迟。`,
    cardText: `${hostList}（注册局参考）`,
  };
}

/** 把批量补齐接口结果合并进当前列表项；无结果或失败项保持原样。 */
export function mergeRegistryNameserverResults(
  items: DomainListItem[],
  response: RegistryNameserverResolveResponse,
): DomainListItem[] {
  const byId = new Map(response.items.map((item) => [item.domainId, item]));
  let changed = false;
  const merged = items.map((item) => {
    const resolved = byId.get(item.id);
    if (!resolved?.registryNameservers || item.nameserversKnown) return item;
    changed = true;
    return { ...item, registryNameservers: resolved.registryNameservers };
  });
  return changed ? merged : items;
}

function defaultUnavailableMessage(status: WhoisLookupResult["status"]): string {
  switch (status) {
    case "timeout":
      return "注册局查询超时，请稍后重试。";
    case "invalid":
      return "无法查询该域名的注册局数据。";
    default:
      return "注册局查询失败，请稍后重试。";
  }
}

/**
 * 详情抽屉是否应自动查询注册局：仅 NS 回读受限且尚无长期缓存时自动查询一次。
 * 已有缓存的域名展示上次查询结果，只有用户主动点击“刷新参考”才重新访问注册局。
 */
export function needsRegistryNameserverAutoLookup(
  flags: Record<string, unknown> | null | undefined,
  cachedReference: RegistryNameservers | null | undefined,
): boolean {
  return needsRegistryNameserverReference(flags) && !cachedReference;
}

/** 把列表/详情共用的长期缓存结论转换为详情参考块的展示模型。 */
export function describeCachedRegistryNameserverReference(
  cached: RegistryNameservers | null | undefined,
): RegistryNameserverReference | null {
  if (!cached) return null;
  const meta: RegistryReferenceMeta = {
    source: cached.source,
    fetchedAt: cached.fetchedAt,
    cached: true,
  };
  if (cached.kind === "not_registered") return { kind: "not_registered", ...meta };
  const hosts = [...new Set(cached.nameservers.filter(Boolean))];
  if (cached.kind === "available" && hosts.length > 0) {
    return { kind: "available", hosts, ...meta };
  }
  return { kind: "empty", ...meta };
}

export function describeRegistryNameserverReference(
  result: WhoisLookupResult | null,
  errorMessage: string,
): RegistryNameserverReference | null {
  if (result) {
    const meta: RegistryReferenceMeta = {
      source: result.source,
      fetchedAt: result.fetchedAt,
      cached: result.cached,
    };
    if (result.status === "registered") {
      const hosts = [
        ...new Set(
          (result.nameserverDetails.length > 0
            ? result.nameserverDetails.map((detail) => detail.host)
            : result.nameservers
          ).filter(Boolean),
        ),
      ];
      return hosts.length > 0 ? { kind: "available", hosts, ...meta } : { kind: "empty", ...meta };
    }
    if (result.status === "not_registered") {
      return { kind: "not_registered", ...meta };
    }
    return {
      kind: "unavailable",
      ...meta,
      message: result.errorMessage ?? defaultUnavailableMessage(result.status),
      errorCode: result.errorCode,
    };
  }
  if (errorMessage) {
    return {
      kind: "unavailable",
      source: null,
      fetchedAt: null,
      cached: false,
      message: errorMessage,
      errorCode: null,
    };
  }
  return null;
}
