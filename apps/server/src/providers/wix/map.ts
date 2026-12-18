import type { Nameserver, NormalizedStatus } from "@domain-dashboard/shared";
import type { ProviderDomain } from "../types.js";
import type { WixRegisteredDomain, WixTimestamp } from "./api.js";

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
