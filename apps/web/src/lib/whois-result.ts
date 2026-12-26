import type { WhoisBatchItem, WhoisItemStatus, WhoisSource } from "@domain-dashboard/shared";

export type WhoisStatusValue = WhoisItemStatus;

export const WHOIS_STATUS_VALUES: readonly WhoisStatusValue[] = [
  "queued",
  "running",
  "registered",
  "not_registered",
  "invalid",
  "timeout",
  "failed",
];

export type WhoisSourceValue = WhoisSource | "none";

export const WHOIS_SOURCE_VALUES: readonly WhoisSourceValue[] = ["rdap", "whois", "none"];

export const WHOIS_SOURCE_LABELS: Record<WhoisSourceValue, string> = {
  rdap: "RDAP",
  whois: "WHOIS",
  none: "未返回",
};

export type WhoisColumnFilterKey = "status" | "source";

export const WHOIS_COLUMN_FILTER_KEYS: readonly WhoisColumnFilterKey[] = ["status", "source"];

export interface WhoisResultFilters {
  query: string;
  statuses: WhoisStatusValue[];
  sources: WhoisSourceValue[];
}

export const DEFAULT_WHOIS_RESULT_FILTERS: WhoisResultFilters = {
  query: "",
  statuses: [],
  sources: [],
};

export type WhoisStatusCounts = Record<WhoisStatusValue, number>;
export type WhoisSourceCounts = Record<WhoisSourceValue, number>;

export function isWhoisResultFiltered(filters: WhoisResultFilters): boolean {
  return (
    filters.query.trim().length > 0 || filters.statuses.length > 0 || filters.sources.length > 0
  );
}

export function hasWhoisColumnFilters(filters: WhoisResultFilters): boolean {
  return filters.statuses.length > 0 || filters.sources.length > 0;
}

export function matchesWhoisSourceFilter(
  source: WhoisSource | null,
  sources: readonly WhoisSourceValue[],
): boolean {
  if (sources.length === 0) return true;
  const value: WhoisSourceValue = source ?? "none";
  return sources.includes(value);
}

export function filterWhoisResultItems(
  items: readonly WhoisBatchItem[],
  filters: WhoisResultFilters,
): WhoisBatchItem[] {
  const query = filters.query.trim().toLowerCase();
  return items.filter((item) => {
    if (filters.statuses.length > 0 && !filters.statuses.includes(item.status)) return false;
    if (!matchesWhoisSourceFilter(item.source, filters.sources)) return false;
    if (!query) return true;
    if (item.domain.toLowerCase().includes(query)) return true;
    return (item.registrar ?? "").toLowerCase().includes(query);
  });
}

export function countWhoisResultStatuses(
  items: readonly Pick<WhoisBatchItem, "status">[],
): WhoisStatusCounts {
  const counts: WhoisStatusCounts = {
    queued: 0,
    running: 0,
    registered: 0,
    not_registered: 0,
    invalid: 0,
    timeout: 0,
    failed: 0,
  };
  for (const item of items) counts[item.status] += 1;
  return counts;
}

export function countWhoisResultSources(
  items: readonly Pick<WhoisBatchItem, "source">[],
): WhoisSourceCounts {
  const counts: WhoisSourceCounts = { rdap: 0, whois: 0, none: 0 };
  for (const item of items) counts[item.source ?? "none"] += 1;
  return counts;
}

export interface WhoisResultPage<T> {
  page: number;
  pageSize: number;
  totalPages: number;
  start: number;
  end: number;
  items: T[];
}

export function paginateWhoisResultItems<T>(
  items: readonly T[],
  page: number,
  pageSize: number,
): WhoisResultPage<T> {
  const safePageSize = Math.max(1, Math.floor(pageSize) || 1);
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / safePageSize));
  const numericPage = Number.isFinite(page) ? Math.floor(page) : 1;
  const safePage = Math.min(totalPages, Math.max(1, numericPage));
  const startIndex = (safePage - 1) * safePageSize;
  const pageItems = items.slice(startIndex, startIndex + safePageSize);
  return {
    page: safePage,
    pageSize: safePageSize,
    totalPages,
    start: total === 0 ? 0 : startIndex + 1,
    end: Math.min(startIndex + safePageSize, total),
    items: pageItems,
  };
}

export function countSelectedWhoisInFilter(
  filteredItems: readonly Pick<WhoisBatchItem, "domain">[],
  selectedDomains: ReadonlySet<string>,
): number {
  let count = 0;
  for (const item of filteredItems) {
    if (selectedDomains.has(item.domain)) count += 1;
  }
  return count;
}

export function isWhoisItemRetryable(item: Pick<WhoisBatchItem, "status">): boolean {
  return item.status === "failed" || item.status === "timeout";
}

export function retryableWhoisSelectedDomains(
  items: readonly Pick<WhoisBatchItem, "domain" | "status">[],
  selectedDomains: ReadonlySet<string>,
): string[] {
  return items
    .filter((item) => selectedDomains.has(item.domain) && isWhoisItemRetryable(item))
    .map((item) => item.domain);
}

export function selectedWhoisDomainsInTaskOrder(
  items: readonly Pick<WhoisBatchItem, "domain">[],
  selectedDomains: ReadonlySet<string>,
): string[] {
  return items.filter((item) => selectedDomains.has(item.domain)).map((item) => item.domain);
}
