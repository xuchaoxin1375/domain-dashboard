import {
  type AccountSummary,
  accountDisplayStatus,
  accountSkipPreview,
  type DomainAccountDisplayStatus,
  PROVIDERS,
  type ProviderId,
  type SyncRunCreateRequest,
  type SyncRunSkipReason,
} from "@domain-dashboard/shared";

export { accountDisplayStatus, accountSkipPreview };

export interface ProviderAccountGroup {
  provider: ProviderId;
  accounts: AccountSummary[];
}

export interface SyncScopeSummary {
  selectedCount: number;
  domainCount: number;
  skipCounts: Record<SyncRunSkipReason, number>;
  skipTotal: number;
}

export type SyncScopeSkipFilter = "" | "none" | SyncRunSkipReason;

export interface SyncScopeFilters {
  query: string;
  provider: "" | ProviderId;
  status: "" | DomainAccountDisplayStatus;
  skip: SyncScopeSkipFilter;
}

export const EMPTY_SYNC_SCOPE_FILTERS: SyncScopeFilters = {
  query: "",
  provider: "",
  status: "",
  skip: "",
};

export function availableScopeProviders(accounts: AccountSummary[]): ProviderId[] {
  return groupLiveAccountsByProvider(accounts).map((group) => group.provider);
}

export function filterSyncScopeAccounts(
  accounts: AccountSummary[],
  filters: SyncScopeFilters,
  skipFreshMinutes: number,
  nowMs = Date.now(),
): AccountSummary[] {
  const needle = filters.query.trim().toLowerCase();
  return accounts.filter((account) => {
    if (account.kind !== "live") return false;
    if (filters.provider && account.provider !== filters.provider) return false;
    if (filters.status && accountDisplayStatus(account) !== filters.status) return false;
    if (filters.skip) {
      const reason = accountSkipPreview(account, skipFreshMinutes, nowMs);
      if (filters.skip === "none") {
        if (reason !== null) return false;
      } else if (reason !== filters.skip) {
        return false;
      }
    }
    if (
      needle &&
      !account.label.toLowerCase().includes(needle) &&
      !account.id.toLowerCase().includes(needle)
    ) {
      return false;
    }
    return true;
  });
}

export type SyncScopeSortKey =
  "account" | "provider" | "status" | "domainCount" | "lastSync" | "skipPreview";
export type SyncScopeSortOrder = "asc" | "desc";

export const DEFAULT_SYNC_SCOPE_SORT: { key: SyncScopeSortKey; order: SyncScopeSortOrder } = {
  key: "provider",
  order: "asc",
};

const SYNC_SCOPE_STATUS_RANK: Record<DomainAccountDisplayStatus, number> = {
  normal: 0,
  auth_failed: 1,
  error: 2,
  unknown: 3,
};

const SYNC_SCOPE_SKIP_RANK: Record<SyncRunSkipReason | "none", number> = {
  none: 0,
  paused: 1,
  auth_blocked: 2,
  fresh: 3,
};

export function compareSyncScopeIdentity(a: AccountSummary, b: AccountSummary): number {
  return (
    a.label.localeCompare(b.label, "zh-CN", { numeric: true, sensitivity: "base" }) ||
    a.id.localeCompare(b.id)
  );
}

function compareSyncScopeField(
  a: AccountSummary,
  b: AccountSummary,
  key: SyncScopeSortKey,
  skipFreshMinutes: number,
  nowMs: number,
): number {
  switch (key) {
    case "account":
      return compareSyncScopeIdentity(a, b);
    case "provider":
      return a.provider.localeCompare(b.provider);
    case "status":
      return (
        SYNC_SCOPE_STATUS_RANK[accountDisplayStatus(a)] -
        SYNC_SCOPE_STATUS_RANK[accountDisplayStatus(b)]
      );
    case "domainCount":
      return a.domainCount - b.domainCount;
    case "lastSync": {
      const aTime = a.lastListSyncAt ? Date.parse(a.lastListSyncAt) : 0;
      const bTime = b.lastListSyncAt ? Date.parse(b.lastListSyncAt) : 0;
      return aTime - bTime;
    }
    case "skipPreview": {
      const aReason = accountSkipPreview(a, skipFreshMinutes, nowMs) ?? "none";
      const bReason = accountSkipPreview(b, skipFreshMinutes, nowMs) ?? "none";
      return SYNC_SCOPE_SKIP_RANK[aReason] - SYNC_SCOPE_SKIP_RANK[bReason];
    }
  }
}

export function sortSyncScopeAccounts(
  accounts: readonly AccountSummary[],
  key: SyncScopeSortKey,
  order: SyncScopeSortOrder,
  skipFreshMinutes: number,
  nowMs = Date.now(),
): AccountSummary[] {
  const direction = order === "desc" ? -1 : 1;
  return [...accounts].sort((a, b) => {
    const primary = compareSyncScopeField(a, b, key, skipFreshMinutes, nowMs);
    if (primary !== 0) return primary * direction;
    return compareSyncScopeIdentity(a, b);
  });
}

export function toggleSyncScopeSelection(
  selectedIds: ReadonlySet<string>,
  visibleIds: readonly string[],
): Set<string> {
  const next = new Set(selectedIds);
  if (visibleIds.length === 0) return next;
  const allVisibleSelected = visibleIds.every((id) => next.has(id));
  if (allVisibleSelected) {
    for (const id of visibleIds) next.delete(id);
  } else {
    for (const id of visibleIds) next.add(id);
  }
  return next;
}

export function groupLiveAccountsByProvider(accounts: AccountSummary[]): ProviderAccountGroup[] {
  const byProvider = new Map<ProviderId, AccountSummary[]>();
  for (const account of accounts) {
    if (account.kind !== "live") continue;
    const list = byProvider.get(account.provider) ?? [];
    list.push(account);
    byProvider.set(account.provider, list);
  }
  return PROVIDERS.flatMap((provider) => {
    const group = byProvider.get(provider);
    return group && group.length > 0 ? [{ provider, accounts: group }] : [];
  });
}

export function providerSelectionState(
  accounts: AccountSummary[],
  selectedIds: ReadonlySet<string>,
): "all" | "partial" | "none" {
  if (accounts.length === 0) return "none";
  let selected = 0;
  for (const account of accounts) {
    if (selectedIds.has(account.id)) selected += 1;
  }
  if (selected === 0) return "none";
  return selected === accounts.length ? "all" : "partial";
}

export interface SyncScopeFilteredSelection {
  filteredCount: number;
  selectedInFilter: number;
  selectedOutsideFilter: number;
  allFilteredSelected: boolean;
  selectionMatchesFilter: boolean;
}

export function summarizeSyncScopeFilteredSelection(
  filteredIds: readonly string[],
  liveAccounts: readonly AccountSummary[],
  selectedIds: ReadonlySet<string>,
): SyncScopeFilteredSelection {
  const filteredSet = new Set(filteredIds);
  let selectedInFilter = 0;
  for (const id of filteredSet) {
    if (selectedIds.has(id)) selectedInFilter += 1;
  }
  let selectedOutsideFilter = 0;
  for (const account of liveAccounts) {
    if (selectedIds.has(account.id) && !filteredSet.has(account.id)) selectedOutsideFilter += 1;
  }
  const filteredCount = filteredSet.size;
  const allFilteredSelected = filteredCount > 0 && selectedInFilter === filteredCount;
  return {
    filteredCount,
    selectedInFilter,
    selectedOutsideFilter,
    allFilteredSelected,
    selectionMatchesFilter: allFilteredSelected && selectedOutsideFilter === 0,
  };
}

export function summarizeSyncScope(
  accounts: AccountSummary[],
  selectedIds: ReadonlySet<string>,
  skipFreshMinutes: number,
  nowMs = Date.now(),
): SyncScopeSummary {
  const skipCounts: Record<SyncRunSkipReason, number> = {
    paused: 0,
    auth_blocked: 0,
    fresh: 0,
  };
  let selectedCount = 0;
  let domainCount = 0;
  for (const account of accounts) {
    if (account.kind !== "live" || !selectedIds.has(account.id)) continue;
    selectedCount += 1;
    domainCount += account.domainCount;
    const reason = accountSkipPreview(account, skipFreshMinutes, nowMs);
    if (reason) skipCounts[reason] += 1;
  }
  return {
    selectedCount,
    domainCount,
    skipCounts,
    skipTotal: skipCounts.paused + skipCounts.auth_blocked + skipCounts.fresh,
  };
}

export function buildSyncScopeRequest(
  accounts: AccountSummary[],
  selectedIds: ReadonlySet<string>,
  force: boolean,
): SyncRunCreateRequest | null {
  const providerIds: ProviderId[] = [];
  const accountIds: string[] = [];
  for (const group of groupLiveAccountsByProvider(accounts)) {
    const selected = group.accounts.filter((account) => selectedIds.has(account.id));
    if (selected.length === 0) continue;
    if (selected.length === group.accounts.length) {
      providerIds.push(group.provider);
    } else {
      accountIds.push(...selected.map((account) => account.id));
    }
  }
  if (providerIds.length === 0 && accountIds.length === 0) return null;
  return {
    ...(providerIds.length > 0 ? { providerIds } : {}),
    ...(accountIds.length > 0 ? { accountIds } : {}),
    force,
  };
}
