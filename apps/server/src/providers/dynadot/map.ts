import type { Nameserver, NormalizedStatus } from "@domain-dashboard/shared";
import type { ProviderAccountProfile, ProviderDomain } from "../types.js";
import type { DynadotAccountInfo, DynadotDomainRecord } from "./api.js";

const EXPIRING_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const SECONDS_THRESHOLD = 100_000_000_000;
const MAX_RAW_STRING_LENGTH = 200;

export type DynadotDateUnit = "ms" | "s" | "iso" | null;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function field(record: Record<string, unknown>, ...names: string[]): unknown {
  for (const name of names) {
    if (name in record) return record[name];
  }
  return undefined;
}

function trimmedString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function safeScalar(value: unknown): string | number | boolean | null {
  if (typeof value === "string") return value.slice(0, MAX_RAW_STRING_LENGTH);
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "boolean") return value;
  return null;
}

function tldOf(name: string): string {
  const index = name.lastIndexOf(".");
  return index > 0 ? name.slice(index + 1).toLowerCase() : name;
}

export function parseDynadotTimestamp(value: unknown): {
  iso: string | null;
  unit: DynadotDateUnit;
} {
  if (value === null || value === undefined || value === "") return { iso: null, unit: null };

  let number: number | null = null;
  if (typeof value === "number" && Number.isFinite(value)) {
    number = value;
  } else if (typeof value === "string" && /^\d+$/.test(value.trim())) {
    const parsed = Number(value.trim());
    if (Number.isFinite(parsed)) number = parsed;
  }
  if (number !== null) {
    const unit: DynadotDateUnit = Math.abs(number) >= SECONDS_THRESHOLD ? "ms" : "s";
    const milliseconds = unit === "s" ? number * 1000 : number;
    const date = new Date(milliseconds);
    if (!Number.isFinite(milliseconds) || Number.isNaN(date.getTime()) || milliseconds <= 0) {
      return { iso: null, unit };
    }
    return { iso: date.toISOString(), unit };
  }

  if (typeof value === "string") {
    const timestamp = Date.parse(value);
    if (!Number.isNaN(timestamp)) {
      return { iso: new Date(timestamp).toISOString(), unit: "iso" };
    }
  }
  return { iso: null, unit: null };
}

function parseBooleanFlag(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") {
    if (value === 1) return true;
    if (value === 0) return false;
  }
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (["yes", "true", "1", "on"].includes(normalized)) return true;
    if (["no", "false", "0", "off"].includes(normalized)) return false;
  }
  return null;
}

export function normalizeDynadotHost(host: string): string {
  return host.trim().toLowerCase().replace(/\.$/, "");
}

function extractNameservers(glueInfo: unknown): { hosts: string[]; known: boolean } {
  const glue = asRecord(glueInfo);
  if (!glue) return { hosts: [], known: false };
  const rawList = field(glue, "nameserver_list", "nameserverList", "nameservers");
  if (!Array.isArray(rawList)) return { hosts: [], known: false };
  const seen = new Set<string>();
  const hosts: string[] = [];
  for (const item of rawList) {
    let rawHost: unknown = item;
    if (item && typeof item === "object" && !Array.isArray(item)) {
      const record = item as Record<string, unknown>;
      rawHost = field(record, "server_name", "serverName", "name", "nameserver", "host");
    }
    if (typeof rawHost !== "string") continue;
    const host = normalizeDynadotHost(rawHost);
    if (!host || seen.has(host)) continue;
    seen.add(host);
    hosts.push(host);
  }
  return { hosts, known: true };
}

export function parseDynadotPrivacy(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value === 1;
  if (typeof value !== "string") return false;
  const normalized = value.trim().toLowerCase();
  if (
    [
      "full",
      "full privacy",
      "partial",
      "partial privacy",
      "enabled",
      "enable",
      "yes",
      "true",
      "on",
      "1",
    ].includes(normalized)
  ) {
    return true;
  }
  return false;
}

export function parseDynadotAutoRenew(value: unknown): { value: boolean; known: boolean } {
  if (typeof value === "boolean") return { value, known: true };
  if (typeof value === "number") {
    if (value === 1) return { value: true, known: true };
    if (value === 0) return { value: false, known: true };
    return { value: false, known: false };
  }
  if (typeof value !== "string") return { value: false, known: false };
  const normalized = value.trim().toLowerCase();
  if (["auto", "auto-renew", "auto renew", "autorenew"].includes(normalized)) {
    return { value: true, known: true };
  }
  if (
    [
      "donot",
      "do not renew",
      "do-not-renew",
      "reset",
      "manual",
      "manual renewal",
      "no renew option",
      "no auto renew",
      "off",
      "no",
    ].includes(normalized)
  ) {
    return { value: false, known: true };
  }
  return { value: false, known: false };
}

export function normalizeDynadotStatus(
  status: string,
  expiresAt: string | null,
  now: Date = new Date(),
  flags: { disabled?: boolean; hold?: boolean } = {},
): NormalizedStatus {
  const value = status.trim().toLowerCase();
  if (value === "active") {
    if (flags.disabled || flags.hold) return "suspended";
    if (!expiresAt) return "unknown";
    const expiry = Date.parse(expiresAt);
    if (Number.isNaN(expiry)) return "unknown";
    if (expiry <= now.getTime()) return "expired";
    if (expiry <= now.getTime() + EXPIRING_WINDOW_MS) return "expiring";
    return "active";
  }
  if (value === "deleted grace") return "grace";
  if (
    value === "expired" ||
    value === "expired (pull)" ||
    value === "expired (auction)" ||
    value === "expired (closeout)"
  ) {
    return "expired";
  }
  if (value === "transferaway" || value.startsWith("transferaway ")) return "transferring";
  if (value === "suspended") return "suspended";
  return "unknown";
}

export function mapDynadotDomain(
  record: DynadotDomainRecord,
  now: Date = new Date(),
): ProviderDomain | null {
  const source = record as Record<string, unknown>;
  const nameRaw = field(source, "domain_name", "domainName", "name", "domain");
  if (typeof nameRaw !== "string") return null;
  const name = nameRaw.trim().toLowerCase().replace(/\.$/, "");
  if (!name) return null;

  const statusRaw = trimmedString(field(source, "status")) ?? "unknown";
  const expirationRaw = field(source, "expiration_date", "expirationDate", "expiration");
  const registrationRaw = field(source, "registration_date", "registrationDate", "registration");
  const expiration = parseDynadotTimestamp(expirationRaw);
  const registration = parseDynadotTimestamp(registrationRaw);

  const glueInfo = field(source, "glue_info", "glueInfo");
  const glue = asRecord(glueInfo);
  const glueType = trimmedString(field(glue ?? {}, "glue_type", "glueType"));
  const extractedNameservers = extractNameservers(glueInfo);

  const lockedRaw = field(source, "locked");
  const disabledRaw = field(source, "disabled");
  const holdRaw = field(source, "hold");
  const disabled = parseBooleanFlag(disabledRaw) ?? false;
  const hold = parseBooleanFlag(holdRaw) ?? false;
  const privacyRaw = field(source, "privacy");
  const renewRaw = field(source, "renew_option", "renewOption");
  const renew = parseDynadotAutoRenew(renewRaw);
  const transferLockRaw = field(source, "transfer_lock_end_date", "transferLockEndDate");
  const transferLock = parseDynadotTimestamp(transferLockRaw);

  const statusNorm = normalizeDynadotStatus(statusRaw, expiration.iso, now, { disabled, hold });
  const nameservers: Nameserver[] = extractedNameservers.hosts.map((host) => ({
    host,
    provider: "dynadot",
  }));
  const syncedAt = now.toISOString();

  return {
    name,
    unicodeName: null,
    tld: tldOf(name),
    statusRaw,
    statusNorm,
    lifecycle: statusRaw,
    expiresAt: expiration.iso,
    renewalAt: null,
    autoRenew: renew.value,
    locked: parseBooleanFlag(lockedRaw) ?? false,
    privacy: parseDynadotPrivacy(privacyRaw),
    nameservers,
    flags: {
      status: statusRaw,
      registrationDate: registration.iso,
      expirationDateUnit: expiration.unit,
      registrationDateUnit: registration.unit,
      autoRenewRaw: safeScalar(renewRaw),
      autoRenewKnown: renew.known,
      lockedRaw: safeScalar(lockedRaw),
      privacyRaw: safeScalar(privacyRaw),
      disabled,
      hold,
      udrpLocked: parseBooleanFlag(field(source, "udrp_locked", "udrpLocked")) ?? false,
      registrantUnverified:
        parseBooleanFlag(field(source, "registrant_unverified", "registrantUnverified")) ?? false,
      transferLockEndDate: transferLock.iso,
      glueType,
      nameserversKnown: extractedNameservers.known,
      detailMissing: false,
    },
    raw: {
      domain_name: name,
      expiration_date: safeScalar(expirationRaw),
      registration_date: safeScalar(registrationRaw),
      status: statusRaw,
      locked: safeScalar(lockedRaw),
      disabled: safeScalar(disabledRaw),
      hold: safeScalar(holdRaw),
      privacy: safeScalar(privacyRaw),
      renew_option: safeScalar(renewRaw),
      transfer_lock_end_date: safeScalar(transferLockRaw),
      glue_info: {
        glue_type: glueType,
        nameserver_list: nameservers.map((item) => ({ server_name: item.host })),
      },
    },
    lastSyncedAt: syncedAt,
    detailSyncedAt: syncedAt,
    syncError: null,
  };
}

export function mapDynadotProfile(
  info: DynadotAccountInfo | null | undefined,
): ProviderAccountProfile {
  return {
    email: info?.email ?? null,
    name: info?.name ?? null,
  };
}
