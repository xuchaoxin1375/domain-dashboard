export interface SelectionStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const DOMAINS_SELECTION_STORAGE_KEY = "domain-dashboard.domains-selection.v1";
export const ACCOUNTS_SELECTION_STORAGE_KEY = "domain-dashboard.accounts-selection.v1";
export const WHOIS_HISTORY_SELECTION_STORAGE_KEY = "domain-dashboard.whois-history-selection.v1";
export const WHOIS_RESULT_SELECTION_STORAGE_PREFIX = "domain-dashboard.whois-result-selection.v1";

export function whoisResultSelectionStorageKey(jobKey: string): string {
  return `${WHOIS_RESULT_SELECTION_STORAGE_PREFIX}:${jobKey}`;
}

function defaultStorage(): SelectionStorage | null {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    return null;
  }
}

function normalizeSelectionIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") continue;
    const id = item.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

export function parseStoredSelectionIds(raw: string | null): string[] {
  if (!raw) return [];
  try {
    return normalizeSelectionIds(JSON.parse(raw) as unknown);
  } catch {
    return [];
  }
}

export function readStoredSelectionIds(
  storageKey: string,
  storage?: SelectionStorage | null,
): string[] {
  try {
    const target = storage === undefined ? defaultStorage() : storage;
    if (!target) return [];
    return parseStoredSelectionIds(target.getItem(storageKey));
  } catch {
    return [];
  }
}

export function writeStoredSelectionIds(
  storageKey: string,
  ids: Iterable<string>,
  storage?: SelectionStorage | null,
): boolean {
  try {
    const target = storage === undefined ? defaultStorage() : storage;
    if (!target) return false;
    const normalized = normalizeSelectionIds([...ids]);
    if (normalized.length === 0) target.removeItem(storageKey);
    else target.setItem(storageKey, JSON.stringify(normalized));
    return true;
  } catch {
    return false;
  }
}
