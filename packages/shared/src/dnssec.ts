import type { ProviderId } from "./status.js";

export const DOMAIN_DNSSEC_STATUSES = ["enabled", "disabled", "unknown"] as const;
export type DomainDnssecStatus = (typeof DOMAIN_DNSSEC_STATUSES)[number];

export const PROVIDER_DNSSEC_SUPPORTED: Record<ProviderId, boolean> = {
  spaceship: false,
  hostinger: false,
  openprovider: true,
  namesilo: false,
  wix: false,
  ultahost: false,
  dynadot: false,
  westcn: false,
  truehost: false,
};

export const DNSSEC_RISK_CODES = [
  "DNSSEC_ENABLED",
  "DNSSEC_STATUS_UNKNOWN",
  "DNSSEC_RECENTLY_DISABLED",
] as const;
export type DnssecRiskCode = (typeof DNSSEC_RISK_CODES)[number];

export const DNSSEC_DS_COOLDOWN_MS = 24 * 60 * 60 * 1000;

export function isDnssecRiskCode(value: string): value is DnssecRiskCode {
  return (DNSSEC_RISK_CODES as readonly string[]).includes(value);
}

export function resolveDomainDnssecStatus(
  provider: ProviderId,
  flags: Record<string, unknown>,
): DomainDnssecStatus {
  if (!PROVIDER_DNSSEC_SUPPORTED[provider]) return "unknown";
  const enabledFlag = flags.isDnssecEnabled;
  const dnssec = flags.dnssec;
  const dnssecText = typeof dnssec === "string" ? dnssec.toLowerCase() : null;
  // 保守处理：任一启用信号存在时按启用对待，避免漏掉可能的中断风险。
  if (enabledFlag === true || dnssecText === "signeddelegation") return "enabled";
  if (enabledFlag === false && (dnssecText === "unsigned" || dnssec == null)) return "disabled";
  if (enabledFlag == null && dnssecText === "unsigned") return "disabled";
  return "unknown";
}
