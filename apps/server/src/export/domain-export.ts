import { type DomainSummary, PROVIDER_LOCK_KNOWN } from "@domain-dashboard/shared";
import type { DomainExportRecord } from "../domains/query.js";
import { buildXlsx, type XlsxColumn } from "./xlsx.js";

export type DomainExportFormat = "csv" | "xlsx";

export type DomainExportCell = string | boolean | number | null;

export interface DomainExportRenderOptions {
  exportedAt?: Date;
}

export const DOMAIN_EXPORT_COLUMNS: readonly XlsxColumn[] = [
  { header: "name", type: "text" },
  { header: "unicode_name", type: "text" },
  { header: "provider", type: "text" },
  { header: "account", type: "text" },
  { header: "account_login", type: "text" },
  { header: "account_email", type: "text" },
  { header: "account_name", type: "text" },
  { header: "account_external_id", type: "text" },
  { header: "account_blocked", type: "boolean" },
  { header: "stopped", type: "boolean" },
  { header: "status", type: "text" },
  { header: "status_raw", type: "text" },
  { header: "expires_at", type: "date" },
  { header: "renewal_at", type: "date" },
  { header: "auto_renew", type: "boolean" },
  { header: "locked", type: "boolean" },
  { header: "privacy", type: "boolean" },
  { header: "nameservers", type: "text" },
  { header: "last_synced_at", type: "text" },
  { header: "suspension_reasons", type: "text" },
  { header: "epp_statuses", type: "text" },
  { header: "verification_status", type: "text" },
  { header: "registration_date", type: "date" },
  { header: "is_premium", type: "boolean" },
  { header: "privacy_level", type: "text" },
  { header: "ns_provider", type: "text" },
  { header: "is_expired", type: "boolean" },
  { header: "days_until_expiry", type: "number" },
  { header: "problems", type: "text" },
  { header: "exported_at", type: "text" },
];

function csvCell(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function dateOnly(value: string | null): string {
  return value ? value.slice(0, 10) : "";
}

function stamp(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_${pad(
    date.getHours(),
  )}${pad(date.getMinutes())}`;
}

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function asBoolean(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((entry) => asString(entry)).filter((entry): entry is string => entry !== null);
}

function uniqueJoin(values: readonly string[]): string {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    if (seen.has(value)) continue;
    seen.add(value);
    result.push(value);
  }
  return result.join(";");
}

function suspensionReasons(record: DomainExportRecord): string {
  if (record.domain.provider !== "spaceship") return "";
  const suspensions = record.flags.suspensions;
  if (!Array.isArray(suspensions)) return "";
  const reasons: string[] = [];
  for (const entry of suspensions) {
    if (typeof entry === "string") {
      const code = asString(entry);
      if (code) reasons.push(code);
      continue;
    }
    if (entry && typeof entry === "object") {
      const value = entry as Record<string, unknown>;
      const code = asString(value.reasonCode) ?? asString(value.reason);
      if (code) reasons.push(code);
    }
  }
  return uniqueJoin(reasons);
}

function eppStatuses(record: DomainExportRecord): string {
  if (record.domain.provider !== "spaceship") return "";
  return uniqueJoin(asStringArray(record.flags.eppStatuses));
}

function verificationStatus(record: DomainExportRecord): string {
  if (record.domain.provider === "spaceship") {
    return asString(record.flags.verificationStatus) ?? "";
  }
  if (record.domain.provider === "openprovider") {
    return asString(record.flags.verificationEmailStatus) ?? "";
  }
  if (record.domain.provider === "wix") {
    return asString(record.flags.icannVerificationStatus) ?? "";
  }
  return "";
}

function registrationDateValue(record: DomainExportRecord): string | null {
  if (record.domain.provider === "spaceship") {
    return asString(record.flags.registrationDate) ?? asString(record.raw.registrationDate);
  }
  if (record.domain.provider === "hostinger") {
    return (
      asString(record.flags.registeredAt) ?? asString(asObject(record.raw.detail).registered_at)
    );
  }
  if (record.domain.provider === "openprovider") {
    return asString(record.flags.creationDate) ?? asString(record.raw.creation_date);
  }
  if (record.domain.provider === "namesilo") {
    return (
      asString(record.flags.registrationDate) ??
      asString(asObject(record.raw.list).created) ??
      asString(record.raw.created)
    );
  }
  if (record.domain.provider === "wix") {
    return asString(record.flags.registrationDate) ?? asString(record.raw.createdDate);
  }
  if (record.domain.provider === "ultahost") {
    return asString(record.flags.registrationDate) ?? asString(record.raw.registrationdate);
  }
  if (record.domain.provider === "dynadot") {
    return asString(record.flags.registrationDate) ?? asString(record.raw.registration_date);
  }
  return null;
}

function normalizeDateOnly(value: string | null): string {
  if (!value) return "";
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/.exec(value);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const check = new Date(Date.UTC(year, month - 1, day));
    if (
      check.getUTCFullYear() !== year ||
      check.getUTCMonth() !== month - 1 ||
      check.getUTCDate() !== day
    ) {
      return "";
    }
    return `${match[1]}-${match[2]}-${match[3]}`;
  }
  const timestamp = Date.parse(value);
  if (Number.isNaN(timestamp)) return "";
  return new Date(timestamp).toISOString().slice(0, 10);
}

function premiumFlag(record: DomainExportRecord): boolean | null {
  if (
    record.domain.provider !== "spaceship" &&
    record.domain.provider !== "openprovider" &&
    record.domain.provider !== "ultahost"
  ) {
    return null;
  }
  const value = record.flags.isPremium;
  if (typeof value === "number") return value === 1 ? true : value === 0 ? false : null;
  return asBoolean(value);
}

function privacyLevel(record: DomainExportRecord): string {
  if (record.domain.provider !== "spaceship") return "";
  return asString(asObject(record.flags.privacyProtection).level) ?? "";
}

function nameserverProvider(domain: DomainSummary): string {
  const providers: string[] = [];
  for (const record of domain.nameservers) {
    const provider = asString(record.provider);
    if (provider) providers.push(provider);
  }
  return uniqueJoin(providers);
}

function deriveExpiry(
  domain: DomainSummary,
  exportedAt: Date,
): { isExpired: boolean; daysUntilExpiry: number | null } {
  const expiresMs = domain.expiresAt ? Date.parse(domain.expiresAt) : Number.NaN;
  const hasExpiresAt = Number.isFinite(expiresMs);
  const isExpired =
    domain.statusNorm === "expired" || (hasExpiresAt && expiresMs <= exportedAt.getTime());
  if (!hasExpiresAt) return { isExpired, daysUntilExpiry: null };
  const deltaDays = (expiresMs - exportedAt.getTime()) / 86_400_000;
  const daysUntilExpiry = deltaDays >= 0 ? Math.ceil(deltaDays) : Math.floor(deltaDays);
  return { isExpired, daysUntilExpiry };
}

function problemTags(domain: DomainSummary, isExpired: boolean): string {
  const tags: string[] = [];
  if (domain.stopped) tags.push("suspended");
  if (isExpired) tags.push("expired");
  return tags.join(";");
}

function domainExportRows(
  rows: readonly DomainExportRecord[],
  exportedAt: Date,
): DomainExportCell[][] {
  const exportedAtIso = exportedAt.toISOString();
  return rows.map((record) => {
    const { domain } = record;
    const { isExpired, daysUntilExpiry } = deriveExpiry(domain, exportedAt);
    return [
      domain.name,
      domain.unicodeName ?? "",
      domain.provider,
      domain.accountLabel,
      record.accountProfile.loginName ?? "",
      record.accountProfile.email ?? "",
      record.accountProfile.name ?? "",
      record.accountProfile.externalId ?? "",
      domain.accountBlocked,
      domain.stopped,
      domain.statusNorm,
      domain.statusRaw,
      dateOnly(domain.expiresAt),
      dateOnly(domain.renewalAt),
      domain.autoRenewKnown ? domain.autoRenew : null,
      PROVIDER_LOCK_KNOWN[domain.provider as keyof typeof PROVIDER_LOCK_KNOWN]
        ? domain.locked
        : null,
      domain.privacy,
      domain.nameservers.map((ns) => ns.host).join("; "),
      domain.lastSyncedAt,
      suspensionReasons(record),
      eppStatuses(record),
      verificationStatus(record),
      normalizeDateOnly(registrationDateValue(record)),
      premiumFlag(record),
      privacyLevel(record),
      nameserverProvider(domain),
      isExpired,
      daysUntilExpiry,
      problemTags(domain, isExpired),
      exportedAtIso,
    ];
  });
}

function csvValue(value: DomainExportCell): string {
  if (value === null) return "";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") return String(value);
  return value;
}

export function renderDomainExportCsv(
  rows: readonly DomainExportRecord[],
  options: DomainExportRenderOptions = {},
): string {
  const exportedAt = options.exportedAt ?? new Date();
  const header = DOMAIN_EXPORT_COLUMNS.map((column) => csvCell(column.header)).join(",");
  const lines = [header];
  for (const row of domainExportRows(rows, exportedAt)) {
    lines.push(row.map((value) => csvCell(csvValue(value))).join(","));
  }
  return `\uFEFF${lines.join("\n")}\n`;
}

export function renderDomainExportXlsx(
  rows: readonly DomainExportRecord[],
  options: DomainExportRenderOptions = {},
): Buffer {
  const exportedAt = options.exportedAt ?? new Date();
  return buildXlsx({
    name: "domains",
    columns: DOMAIN_EXPORT_COLUMNS,
    rows: domainExportRows(rows, exportedAt),
  });
}

export function domainExportFilename(format: DomainExportFormat, date = new Date()): string {
  return `domain-dashboard_domains_${stamp(date)}.${format}`;
}
