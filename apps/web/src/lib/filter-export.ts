import type { ColumnFilterOption, FilterCountsExportPayload } from "./filter-option-utils.js";

export type { FilterCountsExportPayload } from "./filter-option-utils.js";

export type FilterCountsExportSource = "accounts" | "domains" | "whois";

export interface FilterCountsDownloadInput extends FilterCountsExportPayload {
  source: FilterCountsExportSource;
  date?: Date;
}

/** CSV 字段转义：包含逗号、引号、回车或换行时使用双引号包裹并双写引号。 */
export function escapeCsvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

/** 计数 CSV：UTF-8 BOM + CRLF + `value,count` 表头；保持传入选项的原顺序。 */
export function buildFilterCountsCsv(
  options: readonly Pick<ColumnFilterOption, "label" | "count">[],
): string {
  const lines = [
    "value,count",
    ...options.map((option) => `${escapeCsvCell(option.label)},${option.count ?? 0}`),
  ];
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

export function formatFilterExportStamp(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(
    date.getHours(),
  )}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

function safeFilenameField(fieldKey: string): string {
  return fieldKey.trim().replace(/[^a-zA-Z0-9_-]+/g, "-") || "field";
}

export function filterCountsFilename(
  source: FilterCountsExportSource,
  fieldKey: string,
  date = new Date(),
): string {
  return `domain-dashboard_${source}_counts_${safeFilenameField(fieldKey)}_${formatFilterExportStamp(date)}.csv`;
}

/** 在浏览器触发计数 CSV 下载；不发起任何服务端请求。 */
export function downloadFilterCountsCsv({
  source,
  fieldKey,
  options,
  date = new Date(),
}: FilterCountsDownloadInput): { filename: string; rowCount: number } {
  const filename = filterCountsFilename(source, fieldKey, date);
  const content = buildFilterCountsCsv(options);
  const blob = new Blob([content], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
  return { filename, rowCount: options.length };
}
