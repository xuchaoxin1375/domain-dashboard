import { type DomainSummary, PROVIDER_AUTO_RENEW_KNOWN } from "@domain-dashboard/shared";
import { buildXlsx, type XlsxColumn } from "./xlsx.js";

export type DomainExportFormat = "csv" | "xlsx";

export type DomainExportCell = string | boolean | null;

const DOMAIN_EXPORT_COLUMNS: readonly XlsxColumn[] = [
  { header: "name", type: "text" },
  { header: "unicode_name", type: "text" },
  { header: "provider", type: "text" },
  { header: "account", type: "text" },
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

function domainExportRows(rows: readonly DomainSummary[]): DomainExportCell[][] {
  return rows.map((row) => [
    row.name,
    row.unicodeName ?? "",
    row.provider,
    row.accountLabel,
    row.accountBlocked,
    row.stopped,
    row.statusNorm,
    row.statusRaw,
    dateOnly(row.expiresAt),
    dateOnly(row.renewalAt),
    PROVIDER_AUTO_RENEW_KNOWN[row.provider as keyof typeof PROVIDER_AUTO_RENEW_KNOWN]
      ? row.autoRenew
      : null,
    row.locked,
    row.privacy,
    row.nameservers.map((ns) => ns.host).join("; "),
    row.lastSyncedAt,
  ]);
}

function csvValue(value: DomainExportCell): string {
  if (value === null) return "";
  if (typeof value === "boolean") return value ? "true" : "false";
  return value;
}

export function renderDomainExportCsv(rows: readonly DomainSummary[]): string {
  const header = DOMAIN_EXPORT_COLUMNS.map((column) => csvCell(column.header)).join(",");
  const lines = [header];
  for (const row of domainExportRows(rows)) {
    lines.push(row.map((value) => csvCell(csvValue(value))).join(","));
  }
  return `\uFEFF${lines.join("\n")}\n`;
}

export function renderDomainExportXlsx(rows: readonly DomainSummary[]): Buffer {
  return buildXlsx({
    name: "domains",
    columns: DOMAIN_EXPORT_COLUMNS,
    rows: domainExportRows(rows),
  });
}

export function domainExportFilename(format: DomainExportFormat, date = new Date()): string {
  return `domain-dashboard_domains_${stamp(date)}.${format}`;
}
