import {
  type AccountSummary,
  accountDisplayStatus,
  accountSkipPreview,
  createFilterConditionSpec,
  DOMAIN_ACCOUNT_STATUS_LABELS,
  type DomainAccountDisplayStatus,
  FILTER_CONDITION_OPERATORS,
  type FilterCondition,
  type FilterConditionFieldConfig,
  type FilterConditionOperator,
  type FilterConditionSpec,
  type FilterConditionState,
  filterConditionStateMatches,
  filterOptionsFromEnum,
  MAX_FILTER_CONDITIONS,
  MAX_FILTER_TEXT_LENGTH,
  matchesFilterText,
  normalizeFilterConditionState,
  PROVIDER_LABELS,
  PROVIDERS,
  type ProviderId,
  parseFilterCondition,
  type SyncRunCreateRequest,
  type SyncRunSkipReason,
} from "@domain-dashboard/shared";
import {
  createFilterConditionDraft,
  draftToFilterConditionState,
  type FilterConditionDraft,
  type FilterConditionDraftRow,
  removeFilterConditionAt,
} from "./filter-conditions.js";
import { clampPage } from "./pagination.js";

export { accountDisplayStatus, accountSkipPreview } from "@domain-dashboard/shared";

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

export const SYNC_SCOPE_FILTER_FIELDS = ["account", "provider", "status", "skip"] as const;
export type SyncScopeFilterField = (typeof SYNC_SCOPE_FILTER_FIELDS)[number];
export type SyncScopeFilterOperator = FilterConditionOperator;
export type SyncScopeFilterCondition = FilterCondition<SyncScopeFilterField>;
export type SyncScopeFilterState = FilterConditionState<SyncScopeFilterField>;
export type SyncScopeFilterFieldConfig = FilterConditionFieldConfig<SyncScopeFilterField>;
export type SyncScopeFilterDraftRow = FilterConditionDraftRow<SyncScopeFilterField>;
export type SyncScopeFilterDraft = FilterConditionDraft<SyncScopeFilterField>;

export const EMPTY_SYNC_SCOPE_FILTER_STATE: SyncScopeFilterState = {
  match: "all",
  conditions: [],
};

const SYNC_SCOPE_FILTER_STATUS_VALUES: readonly DomainAccountDisplayStatus[] = [
  "normal",
  "auth_failed",
  "error",
  "unknown",
];

const SYNC_SCOPE_FILTER_SKIP_VALUES = ["none", "paused", "auth_blocked", "fresh"] as const;
type SyncScopeFilterSkipValue = (typeof SYNC_SCOPE_FILTER_SKIP_VALUES)[number];

const SYNC_SCOPE_FILTER_SKIP_LABELS: Record<SyncScopeFilterSkipValue, string> = {
  none: "不会跳过",
  paused: "手动跳过",
  auth_blocked: "认证失败阻断",
  fresh: "近期已同步",
};

const SYNC_SCOPE_FILTER_OPERATORS_BY_KIND: Record<
  "text" | "enum",
  readonly FilterConditionOperator[]
> = {
  text: FILTER_CONDITION_OPERATORS,
  enum: ["equals"],
};

export const SYNC_SCOPE_FILTER_FIELD_CONFIGS: readonly SyncScopeFilterFieldConfig[] = [
  {
    field: "account",
    label: "账号",
    kind: "text",
    defaultOperator: "contains",
    operators: SYNC_SCOPE_FILTER_OPERATORS_BY_KIND.text,
    placeholder: "账号名称或 ID",
    options: [],
    maxLength: MAX_FILTER_TEXT_LENGTH,
  },
  {
    field: "provider",
    label: "注册商",
    kind: "enum",
    defaultOperator: "equals",
    operators: SYNC_SCOPE_FILTER_OPERATORS_BY_KIND.enum,
    placeholder: "选择注册商",
    options: filterOptionsFromEnum(PROVIDERS, PROVIDER_LABELS),
  },
  {
    field: "status",
    label: "账号状态",
    kind: "enum",
    defaultOperator: "equals",
    operators: SYNC_SCOPE_FILTER_OPERATORS_BY_KIND.enum,
    placeholder: "选择账号状态",
    options: filterOptionsFromEnum(SYNC_SCOPE_FILTER_STATUS_VALUES, DOMAIN_ACCOUNT_STATUS_LABELS),
  },
  {
    field: "skip",
    label: "跳过预览",
    kind: "enum",
    defaultOperator: "equals",
    operators: SYNC_SCOPE_FILTER_OPERATORS_BY_KIND.enum,
    placeholder: "选择跳过预览",
    options: filterOptionsFromEnum(SYNC_SCOPE_FILTER_SKIP_VALUES, SYNC_SCOPE_FILTER_SKIP_LABELS),
  },
];

export const SYNC_SCOPE_FILTER_FIELD_MAP = Object.fromEntries(
  SYNC_SCOPE_FILTER_FIELD_CONFIGS.map((config) => [config.field, config]),
) as Record<SyncScopeFilterField, SyncScopeFilterFieldConfig>;

export const SYNC_SCOPE_FILTER_SPEC: FilterConditionSpec<SyncScopeFilterField> =
  createFilterConditionSpec<SyncScopeFilterField>(SYNC_SCOPE_FILTER_FIELD_CONFIGS, {
    maxConditions: MAX_FILTER_CONDITIONS,
  });

const SYNC_SCOPE_FILTER_DEFAULT_FIELD: SyncScopeFilterField = "account";

export function normalizeSyncScopeFilterState(state: SyncScopeFilterState): SyncScopeFilterState {
  return normalizeFilterConditionState(state, SYNC_SCOPE_FILTER_SPEC);
}

/** 打开面板时从生效条件深拷贝草稿；无生效条件时保留一行默认空白行。 */
export function createSyncScopeFilterDraft(applied: SyncScopeFilterState): SyncScopeFilterDraft {
  return createFilterConditionDraft(applied, SYNC_SCOPE_FILTER_SPEC);
}

export function draftToSyncScopeFilterState(draft: SyncScopeFilterDraft): SyncScopeFilterState {
  return draftToFilterConditionState(draft, SYNC_SCOPE_FILTER_SPEC);
}

export function removeSyncScopeFilterCondition(
  state: SyncScopeFilterState,
  index: number,
): SyncScopeFilterState {
  return removeFilterConditionAt(state, index, SYNC_SCOPE_FILTER_SPEC);
}

export function syncScopeFilterDraftContainsSkipFresh(draft: SyncScopeFilterDraft): boolean {
  return draft.conditions.some(
    (row) => row.field === "skip" && row.operator === "equals" && row.value.trim() === "fresh",
  );
}

export function syncScopeFilterStateContainsSkipFresh(state: SyncScopeFilterState): boolean {
  return normalizeSyncScopeFilterState(state).conditions.some(
    (condition) =>
      condition.field === "skip" && condition.operator === "equals" && condition.value === "fresh",
  );
}

export interface SyncScopeFilterInput {
  query: string;
  filter: SyncScopeFilterState;
}

function matchesSyncScopeFilterCondition(
  account: AccountSummary,
  condition: SyncScopeFilterCondition,
  skipFreshMinutes: number,
  nowMs: number,
): boolean {
  const normalized = parseFilterCondition(
    `${condition.field}:${condition.operator}:${condition.value}`,
    SYNC_SCOPE_FILTER_SPEC,
  );
  if (!normalized) return true;
  switch (normalized.field) {
    case "account": {
      const needle = normalized.value.toLowerCase();
      return (
        matchesFilterText(account.label, normalized.operator, needle) ||
        matchesFilterText(account.id, normalized.operator, needle)
      );
    }
    case "provider":
      return account.provider === normalized.value;
    case "status":
      return accountDisplayStatus(account) === normalized.value;
    case "skip": {
      const reason = accountSkipPreview(account, skipFreshMinutes, nowMs);
      return normalized.value === "none" ? reason === null : reason === normalized.value;
    }
  }
}

export function syncScopeFilterStateMatchesAccount(
  account: AccountSummary,
  state: SyncScopeFilterState,
  skipFreshMinutes: number,
  nowMs = Date.now(),
): boolean {
  return filterConditionStateMatches(
    state,
    (condition) => matchesSyncScopeFilterCondition(account, condition, skipFreshMinutes, nowMs),
    SYNC_SCOPE_FILTER_SPEC,
  );
}

export function availableScopeProviders(accounts: AccountSummary[]): ProviderId[] {
  return groupLiveAccountsByProvider(accounts).map((group) => group.provider);
}

export function filterSyncScopeAccounts(
  accounts: AccountSummary[],
  input: SyncScopeFilterInput,
  skipFreshMinutes: number,
  nowMs = Date.now(),
): AccountSummary[] {
  const needle = input.query.trim().toLowerCase();
  const normalizedFilter = normalizeSyncScopeFilterState(input.filter);
  return accounts.filter((account) => {
    if (account.kind !== "live") return false;
    if (
      needle &&
      !account.label.toLowerCase().includes(needle) &&
      !account.id.toLowerCase().includes(needle)
    ) {
      return false;
    }
    if (
      normalizedFilter.conditions.length > 0 &&
      !syncScopeFilterStateMatchesAccount(account, normalizedFilter, skipFreshMinutes, nowMs)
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

export interface SyncScopePage<T> {
  items: T[];
  page: number;
  totalPages: number;
  total: number;
  /** 从 1 开始的当前页范围，空列表为 0–0。 */
  start: number;
  end: number;
}

/** 对已筛选/排序的范围账号做本地分页切片；页码越界时夹取到合法页。 */
export function paginateSyncScopeAccounts<T>(
  accounts: readonly T[],
  page: number,
  pageSize: number,
): SyncScopePage<T> {
  const size = Math.max(1, Math.floor(pageSize) || 1);
  const totalPages = Math.max(1, Math.ceil(accounts.length / size));
  const safePage = clampPage(page, totalPages);
  const startIndex = (safePage - 1) * size;
  const items = accounts.slice(startIndex, startIndex + size);
  return {
    items,
    page: safePage,
    totalPages,
    total: accounts.length,
    start: accounts.length === 0 ? 0 : startIndex + 1,
    end: Math.min(startIndex + size, accounts.length),
  };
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
