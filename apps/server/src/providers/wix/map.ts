import type { Nameserver, NormalizedStatus } from "@domain-dashboard/shared";
import type { ProviderDomain } from "../types.js";
import type { WixPremiumAsset, WixRegisteredDomain, WixTimestamp } from "./api.js";

function tldOf(name: string): string {
  const index = name.lastIndexOf(".");
  return index > 0 ? name.slice(index + 1).toLowerCase() : name;
}

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asBoolean(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

export function normalizeWixHost(host: string): string {
  return host.trim().toLowerCase().replace(/\.$/, "");
}

export function parseWixTimestamp(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const timestamp = Date.parse(trimmed);
    return Number.isNaN(timestamp) ? null : new Date(timestamp).toISOString();
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const record = value as WixTimestamp;
    const seconds = Number(record.seconds);
    if (!Number.isFinite(seconds)) return null;
    const nanos = Number(record.nanos ?? 0);
    const millis = seconds * 1000 + (Number.isFinite(nanos) ? Math.floor(nanos / 1_000_000) : 0);
    if (!Number.isFinite(millis)) return null;
    return new Date(millis).toISOString();
  }
  return null;
}

function wixNameservers(registeredDomain: WixRegisteredDomain | null): Nameserver[] {
  if (!registeredDomain || !Array.isArray(registeredDomain.nameServers)) return [];
  return registeredDomain.nameServers
    .filter((host): host is string => typeof host === "string")
    .map(normalizeWixHost)
    .filter((host) => host.length > 0)
    .map((host) => ({ host, provider: "wix" }));
}

export function mapWixStatus(icannStatus: string | null): {
  statusRaw: string;
  statusNorm: NormalizedStatus;
} {
  const normalized = icannStatus?.trim().toUpperCase() ?? "";
  if (normalized === "PENDING") {
    return { statusRaw: normalized, statusNorm: "pending_verification" };
  }
  if (normalized === "DEACTIVATED") {
    return { statusRaw: normalized, statusNorm: "suspended" };
  }
  return { statusRaw: normalized || "UNKNOWN", statusNorm: "unknown" };
}

function sanitizedAddons(registeredDomain: WixRegisteredDomain) {
  const addons = asObject(registeredDomain.addons);
  const privacy = asObject(addons.privacy);
  const dnssec = asObject(addons.dnssec);
  const insurance = asObject(addons.insurance);
  return {
    privacy: { enabled: asBoolean(privacy.enabled) },
    dnssec: { enabled: asBoolean(dnssec.enabled) },
    insurance: {
      enabled: asBoolean(insurance.enabled),
      activated: asBoolean(insurance.activated),
    },
  };
}

export function mapWixRegisteredDomain(
  requestedDomain: string,
  registeredDomain: WixRegisteredDomain,
  now: Date = new Date(),
): ProviderDomain {
  const name = normalizeWixHost(registeredDomain.domain ?? requestedDomain);
  const syncedAt = now.toISOString();
  const icannStatus =
    typeof registeredDomain.icannVerification?.status === "string"
      ? registeredDomain.icannVerification.status.trim().toUpperCase()
      : null;
  const status = mapWixStatus(icannStatus);
  const nameservers = wixNameservers(registeredDomain);
  const addons = sanitizedAddons(registeredDomain);
  const createdIso = parseWixTimestamp(registeredDomain.createdDate);
  const updatedIso = parseWixTimestamp(registeredDomain.updatedDate);
  const tldType =
    typeof registeredDomain.tldData?.tldType === "string" ? registeredDomain.tldData.tldType : null;

  return {
    name,
    unicodeName: null,
    tld: tldOf(name),
    statusRaw: status.statusRaw,
    statusNorm: status.statusNorm,
    lifecycle: null,
    expiresAt: null,
    renewalAt: null,
    autoRenew: false,
    locked: false,
    privacy: addons.privacy.enabled === true,
    nameservers,
    flags: {
      icannVerificationStatus: icannStatus,
      registrationDate: createdIso,
      updatedDate: updatedIso,
      privacyEnabled: addons.privacy.enabled,
      dnssecEnabled: addons.dnssec.enabled,
      insuranceEnabled: addons.insurance.enabled,
      insuranceActivated: addons.insurance.activated,
      tldType,
      detailMissing: false,
    },
    // 只保存脱敏快照：联系人、待验证邮箱、tldData 与 subscriptionId 均不进入 raw。
    raw: {
      domain: name,
      createdDate:
        typeof registeredDomain.createdDate === "string" ? registeredDomain.createdDate : null,
      updatedDate:
        typeof registeredDomain.updatedDate === "string" ? registeredDomain.updatedDate : null,
      nameServers: nameservers.map((record) => record.host),
      icannVerification: { status: icannStatus },
      addons,
    },
    lastSyncedAt: syncedAt,
    detailSyncedAt: syncedAt,
    syncError: null,
  };
}

export function mapWixPlaceholder(
  requestedDomain: string,
  detailError: string,
  now: Date = new Date(),
): ProviderDomain {
  const name = normalizeWixHost(requestedDomain);
  return {
    name,
    unicodeName: null,
    tld: tldOf(name),
    statusRaw: "UNKNOWN",
    statusNorm: "unknown",
    lifecycle: null,
    expiresAt: null,
    renewalAt: null,
    autoRenew: false,
    locked: false,
    privacy: false,
    nameservers: [],
    flags: {
      icannVerificationStatus: null,
      registrationDate: null,
      updatedDate: null,
      privacyEnabled: null,
      dnssecEnabled: null,
      insuranceEnabled: null,
      insuranceActivated: null,
      tldType: null,
      detailMissing: true,
    },
    raw: { domain: name },
    lastSyncedAt: now.toISOString(),
    detailSyncedAt: null,
    syncError: detailError,
  };
}

const WIX_EXPIRING_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const WIX_PRIVACY_VALUES = new Set([
  "UNKNOWN_PRIVACY",
  "NOT_PURCHASED",
  "PRIVACY_TURNED_ON",
  "PRIVACY_TURNED_OFF",
]);
const WIX_RENEWAL_VALUES = new Set([
  "AUTO_RENEW_ON",
  "AUTO_RENEW_OFF",
  "MANUAL",
  "UNKNOWN_RENEWAL_TYPE",
]);
const WIX_BILLING_CYCLE_TYPES = new Set(["ONE_TIME", "RECURRING", "UNKNOWN"]);
const WIX_DURATION_UNITS = new Set(["DAY", "WEEK", "MONTH", "YEAR"]);

function isoDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const timestamp = Date.parse(trimmed);
  return Number.isNaN(timestamp) ? null : new Date(timestamp).toISOString();
}

function enumText(value: unknown, allowed: Set<string>): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toUpperCase();
  return allowed.has(normalized) ? normalized : null;
}

function normalizeInterval(
  value: unknown,
): { startTime: string | null; endTime: string | null } | null {
  const record = asObject(value);
  const startTime = isoDate(record.startTime);
  const endTime = isoDate(record.endTime);
  if (startTime === null && endTime === null) return null;
  return { startTime, endTime };
}

function normalizeBillingCycle(
  value: unknown,
): { cycleType: string | null; cycleDuration: { unit: string; count: number } | null } | null {
  const record = asObject(value);
  const cycleType = enumText(record.cycleType, WIX_BILLING_CYCLE_TYPES);
  const duration = asObject(record.cycleDuration);
  const unit = enumText(duration.unit, WIX_DURATION_UNITS);
  const count =
    typeof duration.count === "number" && Number.isFinite(duration.count) ? duration.count : null;
  const cycleDuration = unit !== null && count !== null ? { unit, count } : null;
  if (cycleType === null && cycleDuration === null) return null;
  return { cycleType, cycleDuration };
}

function wixPremiumAssetRecord(asset: unknown): WixPremiumAsset | null {
  if (!asset || typeof asset !== "object" || Array.isArray(asset)) return null;
  return asset as WixPremiumAsset;
}

/** 提取 Premium Assets 条目中的域名与合法资产对象；非域名资产返回 null。 */
export function normalizeWixPremiumAsset(
  asset: unknown,
): { domain: string; asset: WixPremiumAsset } | null {
  const record = wixPremiumAssetRecord(asset);
  if (!record) return null;
  const domainsData = asObject(record.domainsData);
  if (typeof domainsData.domain !== "string") return null;
  const domain = normalizeWixHost(domainsData.domain);
  if (!domain || !/^[a-z0-9.-]+$/.test(domain) || !domain.includes(".")) return null;
  return { domain, asset: record };
}

function wixAssetRank(asset: WixPremiumAsset): {
  active: number;
  updatedAt: number;
  expiresAt: number;
} {
  const status = typeof asset.status === "string" ? asset.status.trim().toUpperCase() : "";
  const updatedAt = Date.parse(isoDate(asset.updatedDate) ?? "");
  const expiresAt = Date.parse(isoDate(asObject(asset.domainsData).expirationDate) ?? "");
  return {
    active: status === "ACTIVE" ? 1 : 0,
    updatedAt: Number.isNaN(updatedAt) ? Number.NEGATIVE_INFINITY : updatedAt,
    expiresAt: Number.isNaN(expiresAt) ? Number.NEGATIVE_INFINITY : expiresAt,
  };
}

/** 同一域名有多条资产时：ACTIVE 优先，其次更新的 updatedDate，再其次更晚的到期日；相同则保留先出现的。 */
export function selectWixPremiumAsset(
  current: WixPremiumAsset | undefined,
  candidate: WixPremiumAsset,
): WixPremiumAsset {
  if (!current) return candidate;
  const a = wixAssetRank(current);
  const b = wixAssetRank(candidate);
  if (b.active !== a.active) return b.active > a.active ? candidate : current;
  if (b.updatedAt !== a.updatedAt) return b.updatedAt > a.updatedAt ? candidate : current;
  if (b.expiresAt !== a.expiresAt) return b.expiresAt > a.expiresAt ? candidate : current;
  return current;
}

export function mapWixPremiumAsset(
  domain: string,
  asset: WixPremiumAsset,
  now: Date = new Date(),
): ProviderDomain {
  const name = normalizeWixHost(domain);
  const domainsData = asObject(asset.domainsData);
  const assetStatus =
    typeof asset.status === "string" && asset.status.trim()
      ? asset.status.trim().toUpperCase().slice(0, 64)
      : null;
  const renewalType = enumText(asset.renewalType, WIX_RENEWAL_VALUES);
  const autoRenewKnown =
    renewalType === "AUTO_RENEW_ON" || renewalType === "AUTO_RENEW_OFF" || renewalType === "MANUAL";
  const autoRenew = renewalType === "AUTO_RENEW_ON";
  const privacyRaw = enumText(domainsData.privacy, WIX_PRIVACY_VALUES);
  const privacy = privacyRaw === "PRIVACY_TURNED_ON";
  const expirationDate = isoDate(domainsData.expirationDate);
  const validInRegistrar = asBoolean(domainsData.validInRegistrar);
  const dnssecSupported = asBoolean(domainsData.dnssecSupported);
  const insuranceSupported = asBoolean(domainsData.insuranceSupported);
  const insuranceActivated = asBoolean(domainsData.insuranceActivated);
  const redemptionPeriod = normalizeInterval(domainsData.redemptionPeriod);
  const validExtendPeriod = normalizeInterval(domainsData.validExtendPeriod);
  const billingCycle = normalizeBillingCycle(asset.billingCycle);
  const assetCreatedDate = isoDate(asset.createdDate);
  const assetUpdatedDate = isoDate(asset.updatedDate);
  const expiresMs = expirationDate ? Date.parse(expirationDate) : Number.NaN;

  let statusNorm: NormalizedStatus = "unknown";
  if (Number.isFinite(expiresMs) && expiresMs < now.getTime()) {
    statusNorm = "expired";
  } else if (assetStatus === "ACTIVE" && validInRegistrar === true) {
    statusNorm =
      Number.isFinite(expiresMs) && expiresMs <= now.getTime() + WIX_EXPIRING_WINDOW_MS
        ? "expiring"
        : "active";
  }

  const syncedAt = now.toISOString();
  return {
    name,
    unicodeName: null,
    tld: tldOf(name),
    statusRaw: assetStatus ?? "UNKNOWN",
    statusNorm,
    lifecycle: null,
    expiresAt: expirationDate,
    renewalAt: null,
    autoRenew,
    locked: false,
    privacy,
    nameservers: [],
    flags: {
      assetStatus,
      renewalTypeRaw: renewalType,
      autoRenewKnown,
      privacyRaw,
      privacyEnabled: privacy,
      validInRegistrar,
      dnssecPurchased: dnssecSupported,
      insuranceSupported,
      insuranceActivated,
      redemptionPeriod,
      validExtendPeriod,
      billingCycle,
      assetCreatedDate,
      assetUpdatedDate,
      nameserversKnown: false,
      icannVerificationStatus: null,
      registrationDate: null,
      updatedDate: null,
      dnssecEnabled: null,
      detailMissing: false,
    },
    // 仅保存白名单字段：不写入计费/发票/账户/资产 ID、联系人、TLD 数据或凭据。
    raw: {
      domain: name,
      assetStatus,
      renewalType,
      privacy: privacyRaw,
      expirationDate,
      validInRegistrar,
      redemptionPeriod,
      validExtendPeriod,
      dnssecSupported,
      insuranceSupported,
      insuranceActivated,
      billingCycle,
      assetCreatedDate,
      assetUpdatedDate,
    },
    lastSyncedAt: syncedAt,
    detailSyncedAt: syncedAt,
    syncError: null,
  };
}
