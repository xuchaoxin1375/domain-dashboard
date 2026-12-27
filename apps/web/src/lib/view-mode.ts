export type ListViewMode = "table" | "card";

export const DOMAINS_VIEW_MODE_STORAGE_KEY = "domain-dashboard.domains-view-mode.v1";
export const ACCOUNTS_VIEW_MODE_STORAGE_KEY = "domain-dashboard.accounts-view-mode.v1";

export interface ViewModeStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function isListViewMode(value: unknown): value is ListViewMode {
  return value === "table" || value === "card";
}

/** 显式选择优先；没有合法选择时按断点默认（≤800 卡片、>800 表格）。 */
export function resolveListViewMode(stored: unknown, isNarrow: boolean): ListViewMode {
  if (isListViewMode(stored)) return stored;
  return isNarrow ? "card" : "table";
}

function defaultStorage(): ViewModeStorage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function readStoredListViewMode(
  storageKey: string,
  storage?: ViewModeStorage | null,
): ListViewMode | null {
  try {
    const target = storage === undefined ? defaultStorage() : storage;
    if (!target) return null;
    return resolveStoredValue(target.getItem(storageKey));
  } catch {
    return null;
  }
}

function resolveStoredValue(raw: string | null): ListViewMode | null {
  return isListViewMode(raw) ? raw : null;
}

export function writeStoredListViewMode(
  storageKey: string,
  mode: ListViewMode,
  storage?: ViewModeStorage | null,
): boolean {
  try {
    const target = storage === undefined ? defaultStorage() : storage;
    if (!target) return false;
    target.setItem(storageKey, mode);
    return true;
  } catch {
    return false;
  }
}
