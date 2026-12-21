import { type NormalizedStatus, resolveDomainDnssecStatus } from "@domain-dashboard/shared";
import type { ProviderDnssecSnapshot, ProviderDomain } from "../types.js";
import type { OpenProviderDomainItem } from "./api.js";

const EXPIRING_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const SENSITIVE_KEYS = new Set(["auth_code", "internal_auth_code", "trade_auth_code"]);

function hasMeaningfulDate(value: string | null | undefined): value is string {
  return typeof value === "string" && value !== "" && !value.startsWith("0000-00-00");
}

export function isoOrNull(value: string | null | undefined): string | null {
  if (!hasMeaningfulDate(value)) return null;
  const normalized = value.includes("T") ? value : `${value.replace(" ", "T")}Z`;
  const timestamp = Date.parse(normalized);
  return Number.isNaN(timestamp) ? null : new Date(timestamp).toISOString();
}

function expiryStatus(item: OpenProviderDomainItem, now: Date): NormalizedStatus {
  const expiresAt = isoOrNull(item.renewal_date) ?? isoOrNull(item.expiration_date);
  if (!expiresAt) return "unknown";
  const timestamp = Date.parse(expiresAt);
  if (timestamp <= now.getTime()) return "expired";
  if (timestamp <= now.getTime() + EXPIRING_WINDOW_MS) return "expiring";
  return "active";
}

export function normalizeOpenProviderStatus(
  item: OpenProviderDomainItem,
  now: Date = new Date(),
): NormalizedStatus {
  const status = typeof item.status === "string" ? item.status.toUpperCase() : "";
  const type = typeof item.type === "string" ? item.type.toUpperCase() : "";

  if (item.is_client_hold_enabled) return "suspended";
  if (status === "RRQ") return "redemption";
  if (hasMeaningfulDate(item.restorable_until)) return "redemption";
  if (hasMeaningfulDate(item.hard_quarantine_expiry_date)) return "redemption";
  if (hasMeaningfulDate(item.soft_quarantine_expiry_date)) return "grace";
  if (status === "ACT") return expiryStatus(item, now);
  if (status === "REQ") return type === "TRANSFER" ? "transferring" : "pending_verification";
  if (status === "SCH") return "transferring";
  if (status === "DEL") return "pending_delete";
  if (status === "PEN" || status === "PRE") return "pending_verification";
  return "unknown";
}

function tldOf(name: string): string {
  const index = name.lastIndexOf(".");
  return index > 0 ? name.slice(index + 1).toLowerCase() : name;
}

function redactDomain(item: OpenProviderDomainItem): Record<string, unknown> {
  const safe: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(item)) {
    if (SENSITIVE_KEYS.has(key)) continue;
    safe[key] = value;
  }
  return safe;
}

export function mapOpenProviderDnssecSnapshot(
  item: OpenProviderDomainItem,
): ProviderDnssecSnapshot {
  const isDnssecEnabled =
    typeof item.is_dnssec_enabled === "boolean" ? item.is_dnssec_enabled : null;
  const dnssec = typeof item.dnssec === "string" ? item.dnssec : null;
  const dnssecKeys = Array.isArray(item.dnssec_keys) ? item.dnssec_keys : null;
  return {
    status: resolveDomainDnssecStatus("openprovider", { isDnssecEnabled, dnssec }),
    isDnssecEnabled,
    dnssec,
    dnssecKeys,
  };
}

export function mapOpenProviderDomain(
  item: OpenProviderDomainItem,
  now: Date = new Date(),
): ProviderDomain {
  const name = `${item.domain?.name ?? ""}.${item.domain?.extension ?? ""}`
    .toLowerCase()
    .replace(/^\./, "");
  const renewalAt = isoOrNull(item.renewal_date);
  const expiresAt = renewalAt ?? isoOrNull(item.expiration_date);
  const autoRenewRaw = typeof item.autorenew === "string" ? item.autorenew.toLowerCase() : "";
  const nameservers = [...(item.name_servers ?? [])]
    .sort((left, right) => (left.seq_nr ?? 0) - (right.seq_nr ?? 0))
    .map((record) => ({
      host: record.name.toLowerCase(),
      ...(item.ns_group ? { provider: item.ns_group } : {}),
    }));
  const syncedAt = now.toISOString();

  return {
    name,
    unicodeName: null,
    tld: tldOf(name),
    statusRaw: typeof item.status === "string" ? item.status : "unknown",
    statusNorm: normalizeOpenProviderStatus(item, now),
    lifecycle: typeof item.status === "string" ? item.status : null,
    expiresAt,
    renewalAt,
    autoRenew: autoRenewRaw === "on",
    locked: Boolean(item.is_locked),
    privacy: Boolean(item.is_private_whois_enabled),
    nameservers,
    flags: {
      type: item.type ?? null,
      creationDate: typeof item.creation_date === "string" ? item.creation_date : null,
      autoRenewRaw,
      canRenew: Boolean(item.can_renew),
      registryExpirationDate: isoOrNull(item.registry_expiration_date),
      nsGroup: item.ns_group ?? null,
      isClientHoldEnabled: Boolean(item.is_client_hold_enabled),
      restorableUntil: isoOrNull(item.restorable_until),
      softQuarantineExpiryDate: isoOrNull(item.soft_quarantine_expiry_date),
      hardQuarantineExpiryDate: isoOrNull(item.hard_quarantine_expiry_date),
      verificationEmailStatus: item.verification_email_status ?? null,
      isDnssecEnabled: typeof item.is_dnssec_enabled === "boolean" ? item.is_dnssec_enabled : null,
      dnssec: typeof item.dnssec === "string" ? item.dnssec : null,
      isPremium: Boolean(item.is_premium),
      isHostedWhois: Boolean(item.is_hosted_whois),
      tradeAllowed: Boolean(item.trade_allowed),
      providerId: item.id ?? null,
      authCodesRedacted: true,
    },
    raw: redactDomain(item),
    lastSyncedAt: syncedAt,
    detailSyncedAt: syncedAt,
    syncError: null,
  };
}
