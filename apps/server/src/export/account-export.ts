import type { AccountSummary } from "@domain-dashboard/shared";
import { buildXlsx, type XlsxColumn } from "./xlsx.js";

export type AccountExportFormat = "csv" | "xlsx";

export type AccountExportCell = string | boolean | number | null;

export interface AccountExportRenderOptions {
  exportedAt?: Date;
}

export const ACCOUNT_EXPORT_COLUMNS: readonly XlsxColumn[] = [
  { header: "id", type: "text" },
  { header: "account", type: "text" },
  { header: "login_name", type: "text" },
  { header: "email", type: "text" },
  { header: "name", type: "text" },
  { header: "external_id", type: "text" },
  { header: "provider", type: "text" },
  { header: "kind", type: "text" },
  { header: "status", type: "text" },
  { header: "account_blocked", type: "boolean" },
  { header: "sync_paused", type: "boolean" },
  { header: "domain_count", type: "number" },
  { header: "last_checked_at", type: "text" },
  { header: "last_list_sync_at", type: "text" },
  { header: "last_error_code", type: "text" },
  { header: "exported_at", type: "text" },
];

function csvCell(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function stamp(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_${pad(
    date.getHours(),
  )}${pad(date.getMinutes())}`;
}

export function accountBlocked(account: AccountSummary): boolean {
  return account.status === "error" && account.lastErrorCode === "PROVIDER_AUTH";
}

function accountExportRows(
  accounts: readonly AccountSummary[],
  exportedAt: Date,
): AccountExportCell[][] {
  const exportedAtIso = exportedAt.toISOString();
  return accounts.map((account) => [
    account.id,
    account.label,
    account.profile.loginName ?? "",
    account.profile.email ?? "",
    account.profile.name ?? "",
    account.profile.externalId ?? "",
    account.provider,
    account.kind,
    account.status,
    accountBlocked(account),
    account.syncPaused,
    account.domainCount,
    account.lastCheckedAt ?? "",
    account.lastListSyncAt ?? "",
    account.lastErrorCode ?? "",
    exportedAtIso,
  ]);
}

function csvValue(value: AccountExportCell): string {
  if (value === null) return "";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") return String(value);
  return value;
}

export function renderAccountExportCsv(
  accounts: readonly AccountSummary[],
  options: AccountExportRenderOptions = {},
): string {
  const exportedAt = options.exportedAt ?? new Date();
  const header = ACCOUNT_EXPORT_COLUMNS.map((column) => csvCell(column.header)).join(",");
  const lines = [header];
  for (const row of accountExportRows(accounts, exportedAt)) {
    lines.push(row.map((value) => csvCell(csvValue(value))).join(","));
  }
  return `\uFEFF${lines.join("\n")}\n`;
}

export function renderAccountExportXlsx(
  accounts: readonly AccountSummary[],
  options: AccountExportRenderOptions = {},
): Buffer {
  const exportedAt = options.exportedAt ?? new Date();
  return buildXlsx({
    name: "accounts",
    columns: ACCOUNT_EXPORT_COLUMNS,
    rows: accountExportRows(accounts, exportedAt),
  });
}

export function accountExportFilename(format: AccountExportFormat, date = new Date()): string {
  return `domain-dashboard_accounts_${stamp(date)}.${format}`;
}
