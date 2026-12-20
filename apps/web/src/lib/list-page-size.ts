import {
  DEFAULT_LIST_PAGE_SIZE,
  LIST_PAGE_SIZE_OPTIONS,
  type ListPageSize,
  type Settings,
} from "@domain-dashboard/shared";

export function isListPageSize(value: unknown): value is ListPageSize {
  return typeof value === "number" && (LIST_PAGE_SIZE_OPTIONS as readonly number[]).includes(value);
}

export function parseListPageSize(value: string | null | undefined): ListPageSize | undefined {
  if (value === null || value === undefined || value === "") return undefined;
  const parsed = Number(value);
  return isListPageSize(parsed) && String(parsed) === value ? parsed : undefined;
}

export function resolveDefaultListPageSize(settings: Settings | undefined): ListPageSize {
  const saved = settings?.lists?.defaultPageSize;
  return isListPageSize(saved) ? saved : DEFAULT_LIST_PAGE_SIZE;
}

export function resolveListPageSize(
  explicit: string | null | undefined,
  settings: Settings | undefined,
): ListPageSize {
  return parseListPageSize(explicit) ?? resolveDefaultListPageSize(settings);
}
