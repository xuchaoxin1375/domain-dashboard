import {
  type DomainDetail,
  type DomainListItem,
  isAccountApiUnavailable,
  isRegistryFallbackCandidate,
  MAX_REGISTRY_NAMESERVER_BATCH,
  PROVIDER_DNSSEC_SUPPORTED,
  PROVIDER_LOCK_KNOWN,
  type RegistryDomainResolveResponse,
  type RegistryDomainSnapshot,
  type RegistryDomainSummary,
  type WhoisLookupResult,
  type WhoisSource,
} from "@domain-dashboard/shared";
import { formatDateLong, formatDateShort, formatDateTime } from "./format.js";

export type RegistryListFallbackField = "expiry" | "nameservers" | "locked";

export interface DomainListRegistryFallback {
  field: RegistryListFallbackField;
  status: "registered";
  source: WhoisSource | null;
  fetchedAt: string;
  partial: boolean;
  hosts: string[];
  primaryHost: string;
  extraCount: number;
  expiresAt: string | null;
  locked: boolean | null;
  title: string;
  ariaLabel: string;
  srText: string;
  cardText: string;
}

type RegistrySnapshotFields = Pick<
  RegistryDomainSummary,
  "status" | "source" | "fetchedAt" | "partial" | "expiresAt" | "transferLock" | "nameservers"
>;

type RegistryFallbackListDomain = Pick<
  DomainDetail,
  "accountStatus" | "accountBlocked" | "expiresAt" | "nameserversKnown" | "nameservers" | "provider"
> & { registryDomain: RegistrySnapshotFields | null };

function uniqueHosts(hosts: string[]): string[] {
  return [...new Set(hosts.map((host) => host.trim()).filter((host) => host.length > 0))];
}

function normalizeHostSet(hosts: string[]): string[] {
  return [
    ...new Set(
      hosts
        .map((host) => host.trim().toLowerCase().replace(/\.$/, ""))
        .filter((host) => host.length > 0),
    ),
  ].sort();
}

function sourceTextOf(source: WhoisSource | null): string {
  return source ? source.toUpperCase() : "注册局";
}

/**
 * 生成域名列表（表格与窄屏卡片）单列注册局兜底模型。
 * 仅当注册局快照为 registered 且字段有值，并且 API 字段缺失、未知或账号 API 不可用时返回。
 */
export function describeDomainListRegistryFallback(
  domain: RegistryFallbackListDomain,
  field: RegistryListFallbackField,
): DomainListRegistryFallback | null {
  const summary = domain.registryDomain;
  if (summary?.status !== "registered") return null;
  const accountUnavailable = isAccountApiUnavailable(domain);
  const sourceText = sourceTextOf(summary.source);
  const queriedAt = formatDateTime(summary.fetchedAt);
  const base = {
    field,
    status: "registered" as const,
    source: summary.source,
    fetchedAt: summary.fetchedAt,
    partial: summary.partial,
    hosts: [] as string[],
    primaryHost: "",
    extraCount: 0,
    expiresAt: null as string | null,
    locked: null as boolean | null,
  };

  if (field === "expiry") {
    if (domain.expiresAt != null && !accountUnavailable) return null;
    if (!summary.expiresAt) return null;
    const dateShort = formatDateShort(summary.expiresAt);
    if (dateShort === "—") return null;
    const dateLong = formatDateLong(summary.expiresAt);
    return {
      ...base,
      expiresAt: summary.expiresAt,
      title: `注册局参考（非注册商 API 返回）· 到期时间：${dateLong} · 来源：${sourceText} · 上次查询：${queriedAt} · 可能有延迟；点击查看详情或刷新。`,
      ariaLabel: `注册局参考（非注册商 API 返回），到期时间 ${dateLong}，来源 ${sourceText}，上次查询于 ${queriedAt}，可能有延迟`,
      srText: `注册局参考（非注册商 API 返回），到期时间 ${dateLong}，来源 ${sourceText}，上次查询于 ${queriedAt}，可能有延迟。`,
      cardText: `${dateShort}（注册局参考）`,
    };
  }

  if (field === "nameservers") {
    const missingInApi = !domain.nameserversKnown || domain.nameservers.length === 0;
    if (!missingInApi && !accountUnavailable) return null;
    const hosts = uniqueHosts(summary.nameservers);
    if (hosts.length === 0) return null;
    const hostList = hosts.join(", ");
    return {
      ...base,
      hosts,
      primaryHost: hosts[0] as string,
      extraCount: hosts.length - 1,
      title: `注册局参考（非注册商 API 返回）· 名称服务器：${hostList} · 来源：${sourceText} · 上次查询：${queriedAt} · 可能有延迟；点击查看详情或刷新。`,
      ariaLabel: `注册局参考（非注册商 API 返回），名称服务器 ${hostList}，来源 ${sourceText}，上次查询于 ${queriedAt}，可能有延迟`,
      srText: `注册局参考（非注册商 API 返回），名称服务器 ${hostList}，来源 ${sourceText}，上次查询于 ${queriedAt}，可能有延迟。`,
      cardText: `${hostList}（注册局参考）`,
    };
  }

  if (PROVIDER_LOCK_KNOWN[domain.provider] && !accountUnavailable) return null;
  if (typeof summary.transferLock !== "boolean") return null;
  const locked = summary.transferLock;
  const valueText = locked ? "已锁" : "未锁";
  return {
    ...base,
    locked,
    title: `注册局参考（非注册商 API 返回）· 转移锁：${valueText} · 来源：${sourceText} · 上次查询：${queriedAt} · 可能有延迟；点击查看详情或刷新。`,
    ariaLabel: `注册局参考（非注册商 API 返回），转移锁：${valueText}，来源 ${sourceText}，上次查询于 ${queriedAt}，可能有延迟`,
    srText: `注册局参考（非注册商 API 返回），转移锁：${valueText}，来源 ${sourceText}，上次查询于 ${queriedAt}，可能有延迟。`,
    cardText: `${valueText}（注册局参考）`,
  };
}

/** 当前页需要向批量接口请求补齐的域名 ID：仅无非快照的兜底对象。 */
export function pendingRegistrySnapshotDomainIds(items: DomainListItem[]): string[] {
  return items
    .filter((domain) => isRegistryFallbackCandidate(domain) && !domain.registryDomain)
    .slice(0, MAX_REGISTRY_NAMESERVER_BATCH)
    .map((domain) => domain.id);
}

/** 把批量补齐结果合并进当前列表项；已有快照或失败项保持原样。 */
export function mergeRegistrySnapshotResults(
  items: DomainListItem[],
  response: RegistryDomainResolveResponse,
): DomainListItem[] {
  const byId = new Map(response.items.map((item) => [item.domainId, item.registryDomain]));
  let changed = false;
  const merged = items.map((item) => {
    const summary = byId.get(item.id);
    if (!summary || item.registryDomain) return item;
    changed = true;
    return { ...item, registryDomain: summary };
  });
  return changed ? merged : items;
}

/** 详情抽屉是否应自动查询注册局：无快照且属于兜底对象时自动查询一次。 */
export function needsRegistryDomainAutoLookup(domain: RegistryFallbackListDomain): boolean {
  return !domain.registryDomain && isRegistryFallbackCandidate(domain);
}

/** 名称服务器区块是否显示紧凑的注册局参考块（API 不可用/NS 未知或为空）。 */
export function needsRegistryReferenceBlock(
  domain: Pick<
    DomainDetail,
    "accountStatus" | "accountBlocked" | "nameserversKnown" | "nameservers"
  >,
): boolean {
  return (
    isAccountApiUnavailable(domain) || !domain.nameserversKnown || domain.nameservers.length === 0
  );
}

export interface RegistryQueryFailure {
  message: string;
  errorCode: string | null;
}

/** 把非确定性 WHOIS 结果映射为详情错误提示；确定性结果返回 null。 */
export function registryFailureFromLookup(
  result: Pick<WhoisLookupResult, "status" | "errorMessage" | "errorCode">,
): RegistryQueryFailure | null {
  if (result.status === "registered" || result.status === "not_registered") return null;
  const message = result.errorMessage?.trim();
  if (message) return { message, errorCode: result.errorCode };
  if (result.status === "timeout") {
    return { message: "注册局查询超时，请稍后重试。", errorCode: result.errorCode };
  }
  if (result.status === "invalid") {
    return { message: "无法查询该域名的注册局数据。", errorCode: result.errorCode };
  }
  return { message: "注册局查询失败，请稍后重试。", errorCode: result.errorCode };
}

export type RegistryNameserverReferenceView =
  | {
      kind: "available";
      hosts: string[];
      source: WhoisSource | null;
      fetchedAt: string;
      partial: boolean;
    }
  | {
      kind: "empty" | "not_registered";
      hosts: [];
      source: WhoisSource | null;
      fetchedAt: string;
      partial: boolean;
    }
  | {
      kind: "unavailable";
      hosts: [];
      source: WhoisSource | null;
      fetchedAt: string | null;
      partial: boolean;
      message: string;
      errorCode: string | null;
    };

/** 把长期快照或刷新错误转换为名称服务器参考块的展示模型。 */
export function describeRegistryNameserverReference(
  snapshot: RegistryDomainSnapshot | null,
  errorMessage: string,
  errorCode: string | null = null,
): RegistryNameserverReferenceView | null {
  if (snapshot) {
    if (snapshot.status === "not_registered") {
      return {
        kind: "not_registered",
        hosts: [],
        source: snapshot.source,
        fetchedAt: snapshot.fetchedAt,
        partial: snapshot.partial,
      };
    }
    const hosts = uniqueHosts(
      snapshot.nameserverDetails.length > 0
        ? snapshot.nameserverDetails.map((detail) => detail.host)
        : snapshot.nameservers,
    );
    if (hosts.length > 0) {
      return {
        kind: "available",
        hosts,
        source: snapshot.source,
        fetchedAt: snapshot.fetchedAt,
        partial: snapshot.partial,
      };
    }
    return {
      kind: "empty",
      hosts: [],
      source: snapshot.source,
      fetchedAt: snapshot.fetchedAt,
      partial: snapshot.partial,
    };
  }
  if (errorMessage) {
    return {
      kind: "unavailable",
      hosts: [],
      source: null,
      fetchedAt: null,
      partial: false,
      message: errorMessage,
      errorCode,
    };
  }
  return null;
}

export const REGISTRY_COMPARISON_STATUSES = [
  "match",
  "diff",
  "registry_only",
  "api_only",
  "not_comparable",
] as const;
export type RegistryComparisonStatus = (typeof REGISTRY_COMPARISON_STATUSES)[number];

export const REGISTRY_COMPARISON_STATUS_LABELS: Record<RegistryComparisonStatus, string> = {
  match: "一致",
  diff: "有差异",
  registry_only: "仅注册局提供",
  api_only: "仅 API 提供",
  not_comparable: "不可比较",
};

export const REGISTRY_COMPARISON_FIELD_ORDER = [
  "expiry",
  "nameservers",
  "transferLock",
  "dnssec",
  "privacy",
] as const;
export type RegistryComparisonFieldKey = (typeof REGISTRY_COMPARISON_FIELD_ORDER)[number];

export interface RegistryFieldComparison {
  key: RegistryComparisonFieldKey;
  label: string;
  apiValue: string;
  registryValue: string;
  status: RegistryComparisonStatus;
  statusLabel: string;
}

export interface RegistryComparisonResult {
  items: RegistryFieldComparison[];
  counts: Record<RegistryComparisonStatus, number>;
}

const FIELD_LABELS: Record<RegistryComparisonFieldKey, string> = {
  expiry: "到期时间",
  nameservers: "名称服务器",
  transferLock: "转移锁",
  dnssec: "DNSSEC",
  privacy: "隐私保护",
};

function comparisonItem(
  key: RegistryComparisonFieldKey,
  apiValue: string,
  registryValue: string,
  status: RegistryComparisonStatus,
): RegistryFieldComparison {
  return {
    key,
    label: FIELD_LABELS[key],
    apiValue,
    registryValue,
    status,
    statusLabel: REGISTRY_COMPARISON_STATUS_LABELS[status],
  };
}

function utcDate(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10);
}

function compareKnown(
  key: RegistryComparisonFieldKey,
  apiKnown: boolean,
  registryKnown: boolean,
  equal: boolean,
  apiValue: string,
  registryValue: string,
): RegistryFieldComparison {
  let status: RegistryComparisonStatus;
  if (apiKnown && registryKnown) status = equal ? "match" : "diff";
  else if (registryKnown) status = "registry_only";
  else if (apiKnown) status = "api_only";
  else status = "not_comparable";
  return comparisonItem(key, apiValue, registryValue, status);
}

function setEquals(left: string[], right: string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

/**
 * 对比本地 API 详情与注册局快照。
 * 仅比较同一语义字段；域名状态、自动续费与注册商平台归属不参与差异判定。
 */
export function compareRegistryDomain(
  domain: DomainDetail,
  snapshot: RegistryDomainSnapshot,
): RegistryComparisonResult {
  const items: RegistryFieldComparison[] = [];

  const apiExpiry = utcDate(domain.expiresAt);
  const registryExpiry = utcDate(snapshot.expiresAt);
  items.push(
    compareKnown(
      "expiry",
      apiExpiry !== null,
      registryExpiry !== null,
      apiExpiry !== null && registryExpiry !== null && apiExpiry === registryExpiry,
      domain.expiresAt ? formatDateLong(domain.expiresAt) : "—",
      snapshot.expiresAt ? formatDateLong(snapshot.expiresAt) : "—",
    ),
  );

  const apiHosts = normalizeHostSet(
    domain.nameserversKnown ? domain.nameservers.map((ns) => ns.host) : [],
  );
  const registryHosts = normalizeHostSet(snapshot.nameservers);
  items.push(
    compareKnown(
      "nameservers",
      apiHosts.length > 0,
      registryHosts.length > 0,
      setEquals(apiHosts, registryHosts),
      apiHosts.length > 0 ? apiHosts.join(", ") : "—",
      registryHosts.length > 0 ? registryHosts.join(", ") : "—",
    ),
  );

  const apiLock = PROVIDER_LOCK_KNOWN[domain.provider] ? domain.locked : null;
  const registryLock = typeof snapshot.transferLock === "boolean" ? snapshot.transferLock : null;
  items.push(
    compareKnown(
      "transferLock",
      apiLock !== null,
      registryLock !== null,
      apiLock !== null && registryLock !== null && apiLock === registryLock,
      apiLock === null ? "—" : apiLock ? "已锁" : "未锁",
      registryLock === null ? "—" : registryLock ? "已锁" : "未锁",
    ),
  );

  const apiDnssec =
    PROVIDER_DNSSEC_SUPPORTED[domain.provider] && domain.dnssec.status !== "unknown"
      ? domain.dnssec.status === "enabled"
      : null;
  const registryDnssec = typeof snapshot.dnssec === "boolean" ? snapshot.dnssec : null;
  items.push(
    compareKnown(
      "dnssec",
      apiDnssec !== null,
      registryDnssec !== null,
      apiDnssec !== null && registryDnssec !== null && apiDnssec === registryDnssec,
      apiDnssec === null ? "—" : apiDnssec ? "已启用" : "未启用",
      registryDnssec === null ? "—" : registryDnssec ? "已启用" : "未启用",
    ),
  );

  const registryPrivacy =
    typeof snapshot.privacyEnabled === "boolean" ? snapshot.privacyEnabled : null;
  const apiPrivacyText = domain.privacy ? "开启" : "关闭";
  const registryPrivacyText = registryPrivacy === null ? "—" : registryPrivacy ? "开启" : "关闭";
  items.push(
    comparisonItem(
      "privacy",
      apiPrivacyText,
      registryPrivacyText,
      registryPrivacy === null
        ? "not_comparable"
        : domain.privacy === registryPrivacy
          ? "match"
          : "diff",
    ),
  );

  const counts: Record<RegistryComparisonStatus, number> = {
    match: 0,
    diff: 0,
    registry_only: 0,
    api_only: 0,
    not_comparable: 0,
  };
  for (const item of items) counts[item.status] += 1;
  return { items, counts };
}
