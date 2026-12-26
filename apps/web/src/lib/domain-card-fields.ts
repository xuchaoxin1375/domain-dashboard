import { type DomainListItem, PROVIDER_LOCK_KNOWN } from "@domain-dashboard/shared";
import { daysUntil, formatDateShort, formatDateTime, relativeTime } from "./format.js";
import { describeDomainListRegistryFallback } from "./registry-domain.js";

export type DomainCardFieldKey =
  | "expiry"
  | "provider"
  | "account"
  | "nameservers"
  | "autoRenew"
  | "locked"
  | "privacy"
  | "lastSync"
  | "rawStatus";

export interface DomainCardField {
  key: DomainCardFieldKey;
  label: string;
  value: string;
  className?: string;
  title?: string;
  kind?: "provider";
}

/** 详细模式固定顺序：全部业务字段 + 原始状态，不随列显隐或列顺序变化。 */
export const DETAILED_DOMAIN_CARD_FIELD_KEYS: readonly DomainCardFieldKey[] = [
  "expiry",
  "provider",
  "account",
  "nameservers",
  "autoRenew",
  "locked",
  "privacy",
  "lastSync",
  "rawStatus",
];

export function expiryRelative(expiresAt: string | null): string {
  const days = daysUntil(expiresAt);
  if (days === null) return "无到期数据";
  if (days < 0) return `已过期 ${Math.abs(days)} 天`;
  if (days === 0) return "今天到期";
  return `${days} 天后`;
}

function nameserverValue(domain: DomainListItem): string {
  const fallback = describeDomainListRegistryFallback(domain, "nameservers");
  if (fallback) return fallback.cardText;
  const hosts = domain.nameservers.map((ns) => ns.host).join(", ");
  if (hosts) return hosts;
  if (domain.provider === "ultahost") return "未知（Ultahost API 不返回）";
  if (domain.provider === "wix") return "未知（Wix 账号资产不返回当前名称服务器）";
  return "—";
}

function buildField(domain: DomainListItem, key: DomainCardFieldKey): DomainCardField {
  if (key === "expiry") {
    const fallback = describeDomainListRegistryFallback(domain, "expiry");
    return {
      key,
      label: "到期",
      value: fallback
        ? fallback.cardText
        : `${formatDateShort(domain.expiresAt)} · ${expiryRelative(domain.expiresAt)}`,
      className: fallback ? "registry-fallback-text" : undefined,
      title: fallback?.title,
    };
  }
  if (key === "provider") {
    return { key, label: "注册商", value: domain.provider, kind: "provider" };
  }
  if (key === "account") {
    return { key, label: "账号", value: domain.accountLabel };
  }
  if (key === "nameservers") {
    const fallback = describeDomainListRegistryFallback(domain, "nameservers");
    return {
      key,
      label: "名称服务器",
      value: nameserverValue(domain),
      className: fallback ? "mono registry-fallback-text" : "mono",
      title: fallback?.title,
    };
  }
  if (key === "autoRenew") {
    return {
      key,
      label: "自动续费",
      value: domain.autoRenewKnown ? (domain.autoRenew ? "开启" : "关闭") : "—",
    };
  }
  if (key === "locked") {
    const fallback = describeDomainListRegistryFallback(domain, "locked");
    return {
      key,
      label: "转移锁",
      value:
        fallback?.cardText ??
        (PROVIDER_LOCK_KNOWN[domain.provider] ? (domain.locked ? "已锁" : "未锁") : "—"),
      className: fallback ? "registry-fallback-text" : undefined,
      title: fallback?.title,
    };
  }
  if (key === "privacy") {
    return { key, label: "隐私保护", value: domain.privacy ? "开启" : "关闭" };
  }
  if (key === "lastSync") {
    return {
      key,
      label: "最后同步",
      value: `${relativeTime(domain.lastSyncedAt)} · ${formatDateTime(domain.lastSyncedAt)}`,
    };
  }
  return { key: "rawStatus", label: "原始状态", value: domain.statusRaw, className: "mono" };
}

export function buildDomainCardFields(
  domain: DomainListItem,
  keys: readonly DomainCardFieldKey[],
): DomainCardField[] {
  return keys.map((key) => buildField(domain, key));
}
