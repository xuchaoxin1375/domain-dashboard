import type { NormalizedStatus } from "@domain-dashboard/shared";
import type { ProviderDomain } from "../types.js";
import type { UltahostDomainDetail, UltahostDomainListItem } from "./api.js";

const EXPIRING_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

function tldOf(name: string): string {
  const index = name.lastIndexOf(".");
  return index > 0 ? name.slice(index + 1).toLowerCase() : name;
}

export function normalizeUltahostDomain(value: string | undefined): string {
  return (value ?? "").trim().toLowerCase().replace(/\.$/, "");
}

export function normalizeUltahostHost(host: string): string {
  return host.trim().toLowerCase().replace(/\.$/, "");
}

export function parseUltahostDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.startsWith("0000-00-00")) return null;
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (dateOnly) {
    const iso = `${dateOnly[1]}-${dateOnly[2]}-${dateOnly[3]}T00:00:00.000Z`;
    return Number.isNaN(Date.parse(iso)) ? null : iso;
  }
  const normalized = trimmed.includes("T") ? trimmed : `${trimmed.replace(" ", "T")}Z`;
  const timestamp = Date.parse(normalized);
  return Number.isNaN(timestamp) ? null : new Date(timestamp).toISOString();
}

function statusCode(value: unknown): string {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

export function normalizeUltahostStatus(
  status: string | undefined,
  expiresAt: string | null,
  now: Date = new Date(),
): NormalizedStatus {
  const value = statusCode(status);
  if (value === "active") {
    if (!expiresAt) return "unknown";
    const timestamp = Date.parse(expiresAt);
    if (Number.isNaN(timestamp)) return "unknown";
    if (timestamp <= now.getTime()) return "expired";
    if (timestamp <= now.getTime() + EXPIRING_WINDOW_MS) return "expiring";
    return "active";
  }
  if (value === "pending" || value === "pending registration") return "pending_verification";
  if (value === "pending transfer") return "transferring";
  if (value === "grace") return "grace";
  if (value === "redemption") return "redemption";
  if (value === "expired") return "expired";
  if (value === "fraud") return "suspended";
  return "unknown";
}

function asNumberFlag(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "string" && value.trim() !== "") {
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }
  return null;
}

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function asNumberOrNull(value: unknown): number | null {
  const number = asNumberFlag(value);
  return number === null ? null : number;
}

function asDomainId(value: unknown): number | null {
  const number = asNumberFlag(value);
  return number !== null && Number.isInteger(number) && number > 0 ? number : null;
}

export function mapUltahostDomain(
  item: UltahostDomainListItem | null,
  detail: UltahostDomainDetail | null,
  detailError: string | null,
  now: Date = new Date(),
): ProviderDomain {
  const source: UltahostDomainListItem = detail ?? item ?? {};
  const name = normalizeUltahostDomain(asString(source.domain) ?? asString(item?.domain) ?? "");
  const statusRaw = asString(source.status)?.trim() || "Unknown";
  const expiresAt =
    parseUltahostDate(detail?.expirydate) ??
    parseUltahostDate(detail?.nextduedate) ??
    parseUltahostDate(item?.nextduedate);
  const renewalAt = parseUltahostDate(detail?.nextduedate) ?? parseUltahostDate(item?.nextduedate);
  const registrationDate =
    parseUltahostDate(detail?.registrationdate) ?? parseUltahostDate(item?.registrationdate);
  const domainId = asDomainId(detail?.id) ?? asDomainId(item?.id);
  const donotrenewRaw = asNumberFlag(detail?.donotrenew);
  const idProtectionRaw = asNumberFlag(detail?.idprotection);
  const dnsManagementRaw = asNumberFlag(detail?.dnsmanagement);
  const emailForwardingRaw = asNumberFlag(detail?.emailforwarding);
  const isPremiumRaw = asNumberFlag(detail?.is_premium);
  const syncedAt = now.toISOString();
  const detailMissing = detail === null;

  return {
    name,
    unicodeName: null,
    tld: tldOf(name),
    statusRaw,
    statusNorm: normalizeUltahostStatus(statusRaw, expiresAt, now),
    lifecycle: statusRaw,
    expiresAt,
    renewalAt,
    autoRenew: detailMissing ? false : donotrenewRaw === 0,
    locked: false,
    privacy: detailMissing ? false : idProtectionRaw === 1,
    nameservers: [],
    flags: {
      ultahostDomainId: domainId,
      registrationDate,
      registrationPeriod: asNumberOrNull(detail?.registrationperiod ?? item?.registrationperiod),
      registrarName: asString(detail?.registrar ?? item?.registrar),
      ultahostType: asString(detail?.type),
      autoRenewRaw: donotrenewRaw,
      idProtection: idProtectionRaw,
      dnsManagement: dnsManagementRaw,
      emailForwarding: emailForwardingRaw,
      isPremium: isPremiumRaw,
      nameserversKnown: false,
      lockKnown: false,
      detailMissing,
    },
    raw: {
      id: domainId,
      domain: name,
      status: statusRaw,
      registrationdate: asString(detail?.registrationdate ?? item?.registrationdate),
      expirydate: asString(detail?.expirydate),
      nextduedate: asString(detail?.nextduedate ?? item?.nextduedate),
      nextinvoicedate: asString(detail?.nextinvoicedate),
      registrar: asString(detail?.registrar ?? item?.registrar),
      registrationperiod: asNumberOrNull(detail?.registrationperiod ?? item?.registrationperiod),
      type: asString(detail?.type),
      donotrenew: donotrenewRaw,
      idprotection: idProtectionRaw,
      dnsmanagement: dnsManagementRaw,
      emailforwarding: emailForwardingRaw,
      is_premium: isPremiumRaw,
    },
    lastSyncedAt: syncedAt,
    detailSyncedAt: detail ? syncedAt : null,
    syncError: detailError,
  };
}
