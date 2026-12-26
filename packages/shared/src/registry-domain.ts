import {
  type DomainSummary,
  type RegistryDomainSnapshot,
  type RegistryDomainSummary,
  registryDomainSnapshotSchema,
  registryDomainSummarySchema,
} from "./schemas.js";
import { PROVIDER_LOCK_KNOWN } from "./status.js";
import type { WhoisLookupResult } from "./whois.js";

export type RegistryFallbackDomain = Pick<
  DomainSummary,
  "accountStatus" | "accountBlocked" | "expiresAt" | "nameserversKnown" | "nameservers" | "provider"
>;

/** 账号 API 暂不可用（账号错误或认证失败）；此时本地字段为上次同步结果。 */
export function isAccountApiUnavailable(
  domain: Pick<DomainSummary, "accountStatus" | "accountBlocked">,
): boolean {
  return domain.accountStatus === "error" || domain.accountBlocked === true;
}

/**
 * 是否需要注册局基本信息参考：账号 API 不可用、到期缺失、名称服务器未知/为空，
 * 或注册商不提供转移锁。前后端与服务端批量补齐共用同一口径。
 */
export function isRegistryFallbackCandidate(domain: RegistryFallbackDomain): boolean {
  return (
    isAccountApiUnavailable(domain) ||
    domain.expiresAt == null ||
    !domain.nameserversKnown ||
    domain.nameservers.length === 0 ||
    !PROVIDER_LOCK_KNOWN[domain.provider]
  );
}

/**
 * 把 WHOIS 查询的确定性结果转换为长期快照：去掉 raw 与 cached，只保留公开字段。
 * 非确定性状态（timeout/failed/invalid）返回 null。
 */
export function registryDomainSnapshotFromLookup(
  result: WhoisLookupResult,
): RegistryDomainSnapshot | null {
  if (result.status !== "registered" && result.status !== "not_registered") return null;
  return registryDomainSnapshotSchema.parse({
    ...result,
    partial: false,
  });
}

/** 从完整快照投影列表/批量补齐使用的紧凑摘要。 */
export function registryDomainSummaryFromSnapshot(
  snapshot: RegistryDomainSnapshot,
): RegistryDomainSummary {
  return registryDomainSummarySchema.parse({
    status: snapshot.status,
    source: snapshot.source,
    fetchedAt: snapshot.fetchedAt,
    partial: snapshot.partial,
    registrar: snapshot.registrar,
    registry: snapshot.registry,
    expiresAt: snapshot.expiresAt,
    createdAt: snapshot.createdAt,
    updatedAt: snapshot.updatedAt,
    deletionDate: snapshot.deletionDate,
    transferLock: snapshot.transferLock,
    dnssec: snapshot.dnssec,
    privacyEnabled: snapshot.privacyEnabled,
    nameservers: [...snapshot.nameservers],
    statuses: [...snapshot.statuses],
  });
}
