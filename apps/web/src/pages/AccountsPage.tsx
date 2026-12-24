import {
  ACCOUNT_STATUS_FILTER_VALUES,
  ACCOUNT_SYNC_FILTER_VALUES,
  type AccountStatusFilter,
  type AccountSummary,
  type AccountSyncFilter,
  LIST_PAGE_SIZE_OPTIONS,
  type ListPageSize,
  PROVIDER_LABELS,
  PROVIDERS,
  type ProviderId,
  type SyncRunCreateRequest,
  type SyncRunSkipReason,
  sortAccounts,
} from "@domain-dashboard/shared";
import { useQueryClient } from "@tanstack/react-query";
import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { type AccountExportFormat, ApiError } from "../api/client.js";
import {
  useAccounts,
  useExportAccounts,
  useRemoveAccount,
  useSetAccountsSyncPaused,
  useSettings,
  useStats,
  useTestAccount,
} from "../api/queries.js";
import { AccountImportDialog } from "../components/AccountImportDialog.js";
import { AccountRemoveDialog } from "../components/AccountRemoveDialog.js";
import { AccountStatusBadge } from "../components/AccountStatusBadge.js";
import type { PopoverDismissReason } from "../components/AnchoredPopover.js";
import { Chip } from "../components/Chip.js";
import { Dialog } from "../components/Dialog.js";
import { DisplayPanel } from "../components/DisplayPanel.js";
import { EmptyState } from "../components/EmptyState.js";
import { LoadingScreen } from "../components/LoadingScreen.js";
import { NamesiloBillingDialog } from "../components/NamesiloBillingDialog.js";
import { OpenproviderBillingDialog } from "../components/OpenproviderBillingDialog.js";
import { PageHeader } from "../components/PageHeader.js";
import { PendingInitialSyncNotice } from "../components/PendingInitialSyncNotice.js";
import { ProviderBadge } from "../components/ProviderBadge.js";
import { SplitButton } from "../components/SplitButton.js";
import { SyncActions } from "../components/SyncActions.js";
import { SyncFreshnessControl } from "../components/SyncFreshnessControl.js";
import { SyncRunPanel } from "../components/SyncRunPanel.js";
import { useSyncRunContext } from "../components/SyncRunProvider.js";
import { useToast } from "../components/ToastProvider.js";
import {
  type ColumnFilterOption,
  ColumnFilterPopover,
} from "../components/table/ColumnFilterPopover.js";
import { ColumnResizer } from "../components/table/ColumnResizer.js";
import { FilterConditionChips } from "../components/table/FilterConditionChips.js";
import {
  ACCOUNT_FILTER_PANEL_ID,
  FilterConditionsPanel,
  type FilterConditionsPanelCloseReason,
} from "../components/table/FilterConditionsPanel.js";
import {
  type FilterGroupTab,
  FilterGroupTabsPanel,
} from "../components/table/FilterGroupTabsPanel.js";
import { TablePagination } from "../components/table/TablePagination.js";
import {
  FillerBodyCell,
  FillerHeaderCell,
  ResizableColgroup,
} from "../components/table/TableParts.js";
import { TableScrollbar } from "../components/table/TableScrollbar.js";
import { useColumnOrderDrag } from "../components/table/useColumnOrderDrag.js";
import {
  ACCOUNT_COLUMN_FILTERS,
  ACCOUNT_CONDITION_PANEL_COLUMN_OVERLAP_NOTE,
  ACCOUNT_FILTER_SPEC,
  ACCOUNT_STATUS_FILTER_LABELS,
  ACCOUNT_SYNC_FILTER_LABELS,
  type AccountColumnFilterKey,
  type AccountColumnFilterState,
  type AccountFilterDraft,
  type AccountFilterState,
  accountColumnConditionOverlapNote,
  accountColumnFilterFacets,
  accountColumnFilterParamUpdates,
  accountColumnFilterQueryValues,
  accountColumnFilterValues,
  accountFilterDraftContainsSyncFresh,
  accountFilterParamUpdates,
  accountFilterQueryValues,
  accountFilterStateContainsSyncFresh,
  accountFilterStateTouchesColumn,
  countSelectedAccountColumnFilterValues,
  createAccountFilterDraft,
  EMPTY_ACCOUNT_COLUMN_FILTER_STATE,
  filterAccounts,
  getAccountColumnFilter,
  hasAccountColumnFilters,
  hasAccountFilters,
  isAccountColumnFilterKey,
  normalizeOrderedFilterValues,
  parseAccountColumnFilterParams,
  parseAccountFilterParams,
  removeAccountFilterCondition,
  summarizeFilterValues,
  toggleOrderedFilterValue,
} from "../lib/account-filters.js";
import { accountProfileCellDisplay } from "../lib/account-profile-display.js";
import { downloadFilterCountsCsv, type FilterCountsExportPayload } from "../lib/filter-export.js";
import { formatDateTime, relativeTime } from "../lib/format.js";
import { Icon } from "../lib/icons.js";
import {
  buildInitialSyncRequest,
  pendingInitialSyncSignature,
  selectAccountsPendingInitialSync,
} from "../lib/initial-sync.js";
import { parseListPageSize, resolveDefaultListPageSize } from "../lib/list-page-size.js";
import { supportsNamesiloBilling } from "../lib/namesilo-billing.js";
import { supportsOpenproviderBilling } from "../lib/openprovider-billing.js";
import type { PopoverWidthConfig } from "../lib/popover-width.js";
import { syncItemShortLabel } from "../lib/sync-runs.js";
import {
  accountSkipPreview,
  buildSyncScopeRequest,
  toggleSyncScopeSelection,
} from "../lib/sync-scope.js";
import { tableMinWidth } from "../lib/table-geometry.js";
import {
  ACCOUNT_OPTIONAL_COLUMNS,
  ACCOUNT_TABLE_COLUMNS,
  type AccountColumnKey,
  useAccountTablePrefs,
} from "../lib/table-prefs.js";
import { useMediaQuery } from "../lib/use-media.js";
import { useStickyFooterHeight } from "../lib/use-sticky-footer-height.js";

const ACCOUNT_ACTIONS_COLUMN_WIDTH = 280;
const ACCOUNT_SELECT_COLUMN_WIDTH = 44;
type AccountSortOrder = "asc" | "desc";
const ACCOUNT_DEFAULT_SORT: AccountColumnKey = "provider";
const ACCOUNT_DEFAULT_ORDER: AccountSortOrder = "asc";
const ACCOUNT_COLUMN_FILTER_RESIZE = {
  storageKey: "domain-dashboard.account-filter-popover-width:column",
  label: "调整筛选面板宽度",
  defaultWidth: 320,
  minWidth: 280,
  maxWidth: 720,
} satisfies PopoverWidthConfig;
const ACCOUNT_SYNC_FRESH_NOTE = "未启用全量刷新新鲜度阈值，因此“近期已同步”不会匹配任何账号。";

interface AccountFilters {
  q: string;
  filter: AccountFilterState;
  columnFilters: AccountColumnFilterState;
  sort: AccountColumnKey;
  order: AccountSortOrder;
  page: number;
  pageSize: number;
}

function readAccountFilters(
  params: URLSearchParams,
  defaultPageSize: ListPageSize,
): AccountFilters {
  const sort = params.get("sort");
  const order = params.get("order");
  return {
    q: params.get("q") ?? "",
    filter: parseAccountFilterParams(params),
    columnFilters: parseAccountColumnFilterParams(params),
    sort: ACCOUNT_TABLE_COLUMNS.some((column) => column.key === sort)
      ? (sort as AccountColumnKey)
      : ACCOUNT_DEFAULT_SORT,
    order: order === "asc" || order === "desc" ? order : ACCOUNT_DEFAULT_ORDER,
    page: Math.max(1, Number(params.get("page") ?? "1") || 1),
    pageSize: parseListPageSize(params.get("pageSize")) ?? defaultPageSize,
  };
}

const EMPTY_ACCOUNT_FILTER_STATE: AccountFilterState = { match: "all", conditions: [] };

function joinNotices(notes: readonly string[]): string | undefined {
  return notes.length > 0 ? notes.join(" ") : undefined;
}

export function AccountsPage() {
  const accountsQuery = useAccounts();
  const statsQuery = useStats({});
  const removeAccount = useRemoveAccount();
  const testAccount = useTestAccount();
  const setSyncPaused = useSetAccountsSyncPaused();
  const exportAccountsMutation = useExportAccounts();
  const settingsQuery = useSettings();
  const skipFreshMinutes = settingsQuery.data?.sync.skipFreshMinutes ?? 0;
  const { run, starting, start: startSync } = useSyncRunContext();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const prefs = useAccountTablePrefs();
  const drag = useColumnOrderDrag<AccountColumnKey>({
    getLabel: (key) => ACCOUNT_TABLE_COLUMNS.find((column) => column.key === key)?.label ?? key,
    onMove: prefs.moveColumnTo,
  });
  const isNarrow = useMediaQuery("(max-width: 800px)");
  const [setStickyFooterElement, stickyFooterHeight] = useStickyFooterHeight();
  const tableScrollRef = useRef<HTMLElement>(null);
  const [displayOpen, setDisplayOpen] = useState(false);
  const displayTriggerRef = useRef<HTMLButtonElement>(null);
  const [columnFilter, setColumnFilter] = useState<AccountColumnFilterKey | null>(null);
  const filterAnchorsRef = useRef<
    Partial<Record<AccountColumnFilterKey, HTMLButtonElement | null>>
  >({});
  const [fallbackFilterOpen, setFallbackFilterOpen] = useState(false);
  const fallbackFilterTriggerRef = useRef<HTMLButtonElement>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const filterTriggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const chipsRowRef = useRef<HTMLDivElement>(null);
  const [filterDraft, setFilterDraft] = useState<AccountFilterDraft>(() =>
    createAccountFilterDraft(EMPTY_ACCOUNT_FILTER_STATE),
  );
  const [filterFocusConditionId, setFilterFocusConditionId] = useState<number | null>(null);
  const [filterPanelVersion, setFilterPanelVersion] = useState(0);
  const pendingChipFocusRef = useRef<number | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [forceConfirmOpen, setForceConfirmOpen] = useState(false);
  const [forceTargets, setForceTargets] = useState<
    Array<{ id: string; label: string; reason: SyncRunSkipReason | null }>
  >([]);
  const [forceError, setForceError] = useState<string | null>(null);
  const forceCancelRef = useRef<HTMLButtonElement>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importFocusId, setImportFocusId] = useState<string | null>(null);
  const [billingAccount, setBillingAccount] = useState<AccountSummary | null>(null);
  const [removing, setRemoving] = useState<AccountSummary | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [pendingSyncDismissedKey, setPendingSyncDismissedKey] = useState<string | null>(null);
  const [pendingSyncError, setPendingSyncError] = useState<string | null>(null);
  const [params, setParams] = useSearchParams();
  const defaultListPageSize = resolveDefaultListPageSize(settingsQuery.data);
  const filters = useMemo(
    () => readAccountFilters(params, defaultListPageSize),
    [params, defaultListPageSize],
  );
  const [search, setSearch] = useState(filters.q);

  const updateParams = useCallback(
    (
      values: Record<string, string | readonly string[] | undefined>,
      options: { preservePopovers?: boolean } = {},
    ) => {
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          for (const [key, value] of Object.entries(values)) {
            next.delete(key);
            if (typeof value === "string") {
              if (value) next.set(key, value);
            } else if (value) {
              for (const item of value) {
                if (item) next.append(key, item);
              }
            }
          }
          return next;
        },
        { replace: true },
      );
      if (!options.preservePopovers) {
        setColumnFilter(null);
        setFallbackFilterOpen(false);
        setDisplayOpen(false);
      }
    },
    [setParams],
  );

  useEffect(() => {
    setSearch(filters.q);
  }, [filters.q]);

  useEffect(() => {
    if (search === filters.q) return;
    const timer = window.setTimeout(() => {
      updateParams({ q: search, page: "1" });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [filters.q, search, updateParams]);

  useEffect(() => {
    const pendingIndex = pendingChipFocusRef.current;
    if (pendingIndex === null) return;
    pendingChipFocusRef.current = null;
    const remaining = filters.filter.conditions.length;
    if (remaining > 0) {
      const chips = chipsRowRef.current?.querySelectorAll<HTMLElement>(
        ".filter-condition-chip .chip-edit",
      );
      const targetIndex = Math.min(pendingIndex, remaining - 1);
      chips?.[targetIndex]?.focus();
    } else {
      filterTriggerRef.current?.focus();
    }
  }, [filters.filter]);

  useEffect(() => {
    if (columnFilter && !prefs.visibleColumns.some((column) => column.key === columnFilter)) {
      setColumnFilter(null);
    }
  }, [columnFilter, prefs.visibleColumns]);

  useEffect(() => {
    if (!isNarrow) setFallbackFilterOpen(false);
  }, [isNarrow]);

  const accounts = accountsQuery.data?.items ?? [];
  const runItemByAccount = useMemo(
    () => new Map((run?.items ?? []).map((item) => [item.accountId, item])),
    [run],
  );
  const activeRun = run?.status === "running" ? run : null;
  const syncBusy = Boolean(activeRun) || starting;
  const pausePending = setSyncPaused.isPending;
  const hasLiveAccounts = accounts.some((account) => account.kind === "live");
  const pendingSyncAccounts = useMemo(() => selectAccountsPendingInitialSync(accounts), [accounts]);
  const pendingSyncKey = useMemo(
    () => pendingInitialSyncSignature(pendingSyncAccounts),
    [pendingSyncAccounts],
  );
  const pendingSyncBlockedReason = activeRun
    ? "同步任务进行中，可在同步面板查看进度或取消"
    : starting
      ? "正在启动同步任务，请稍候"
      : null;
  const showPendingSyncNotice =
    pendingSyncAccounts.length > 0 && pendingSyncDismissedKey !== pendingSyncKey;
  const filteredAccounts = useMemo(
    () =>
      filterAccounts(
        accounts,
        { q: filters.q, filter: filters.filter, columnFilters: filters.columnFilters },
        skipFreshMinutes,
      ),
    [accounts, filters.q, filters.filter, filters.columnFilters, skipFreshMinutes],
  );
  const accountColumnFacets = useMemo(
    () =>
      accountColumnFilterFacets(
        accounts,
        { q: filters.q, filter: filters.filter, columnFilters: filters.columnFilters },
        skipFreshMinutes,
      ),
    [accounts, filters.q, filters.filter, filters.columnFilters, skipFreshMinutes],
  );
  const sortedAccounts = useMemo(
    () => sortAccounts(filteredAccounts, filters.sort, filters.order),
    [filteredAccounts, filters.sort, filters.order],
  );
  const total = sortedAccounts.length;
  const totalPages = Math.max(1, Math.ceil(total / filters.pageSize));
  const page = Math.min(filters.page, totalPages);
  const start = (page - 1) * filters.pageSize;
  const pageAccounts = sortedAccounts.slice(start, start + filters.pageSize);
  const activeFilterCount = filters.filter.conditions.length;
  const activeColumnFilterValueCount = countSelectedAccountColumnFilterValues(
    filters.columnFilters,
  );
  const hasActiveColumnFilterLayer = hasAccountColumnFilters(filters.columnFilters);
  const hasFilters = hasAccountFilters({
    q: filters.q,
    filter: filters.filter,
    columnFilters: filters.columnFilters,
  });
  const activeFilterAnchorRef = useMemo(
    () => ({
      get current() {
        return columnFilter ? (filterAnchorsRef.current[columnFilter] ?? null) : null;
      },
    }),
    [columnFilter],
  );
  const lastAccountColumnKey = prefs.visibleColumns[prefs.visibleColumns.length - 1]?.key;
  const selectedAccounts = useMemo(
    () => accounts.filter((account) => selectedIds.has(account.id)),
    [accounts, selectedIds],
  );
  const selectedLiveAccounts = useMemo(
    () => selectedAccounts.filter((account) => account.kind === "live"),
    [selectedAccounts],
  );
  const selectedLiveCount = selectedLiveAccounts.length;
  const filteredIdSet = useMemo(
    () => new Set(filteredAccounts.map((account) => account.id)),
    [filteredAccounts],
  );
  const hiddenSelectedCount = selectedAccounts.filter(
    (account) => !filteredIdSet.has(account.id),
  ).length;
  const allFilteredSelected =
    filteredAccounts.length > 0 && filteredAccounts.every((account) => selectedIds.has(account.id));
  const pageIds = pageAccounts.map((account) => account.id);
  const allPageSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.has(id));
  const somePageSelected = pageIds.some((id) => selectedIds.has(id));
  const bulkBusyReason = activeRun
    ? "同步任务进行中，完成后可批量操作"
    : starting
      ? "正在启动同步任务，请稍候"
      : pausePending
        ? "正在更新全量刷新设置，请稍候"
        : "";
  const bulkSubParts = [
    hiddenSelectedCount > 0 ? `其中 ${hiddenSelectedCount} 个不在当前筛选结果` : null,
    bulkBusyReason || null,
  ].filter((part): part is string => Boolean(part));
  const bulkSyncDisabled = selectedLiveCount === 0 || syncBusy || pausePending;
  const bulkSyncDisabledReason =
    selectedLiveCount === 0 ? "所选账号不参与同步操作" : bulkBusyReason;

  useEffect(() => {
    const validIds = new Set(accounts.map((account) => account.id));
    setSelectedIds((current) => {
      let changed = false;
      const next = new Set<string>();
      for (const id of current) {
        if (validIds.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : current;
    });
  }, [accounts]);

  useEffect(() => {
    if (accountsQuery.isSuccess && filters.page > totalPages) {
      updateParams({ page: String(totalPages) });
    }
  }, [accountsQuery.isSuccess, filters.page, totalPages, updateParams]);

  useEffect(() => {
    if (prefs.visibleColumns.some((column) => column.key === filters.sort)) return;
    updateParams({ sort: undefined, order: undefined, page: "1" });
  }, [prefs.visibleColumns, filters.sort, updateParams]);

  if (accountsQuery.isPending || statsQuery.isPending || settingsQuery.isPending) {
    return <LoadingScreen label="正在加载账号…" />;
  }
  if (accountsQuery.isError || statsQuery.isError) {
    return (
      <div className="error-state">
        <span className="error-icon">
          <Icon name="alertCircle" size={20} />
        </span>
        <h3>账号列表加载失败</h3>
        <p>本地数据库暂时不可读，重试不会修改已有账号。</p>
        <button
          className="btn btn-primary"
          type="button"
          onClick={() => void accountsQuery.refetch()}
        >
          <Icon name="refresh" size={15} /> 重试
        </button>
      </div>
    );
  }

  const healthy = accounts.filter((account) => account.status === "connected").length;
  const errorCount = accounts.filter((account) => account.status === "error").length;
  const skippedCount = accounts.filter(
    (account) => account.syncPaused || account.lastErrorCode === "PROVIDER_AUTH",
  ).length;
  const forceBreakdown = { paused: 0, auth_blocked: 0, fresh: 0, none: 0 };
  for (const target of forceTargets) {
    if (target.reason) forceBreakdown[target.reason] += 1;
    else forceBreakdown.none += 1;
  }
  const buckets = statsQuery.data.buckets;

  function handleImported() {
    void queryClient.invalidateQueries({ queryKey: ["accounts"] });
    void queryClient.invalidateQueries({ queryKey: ["domains"] });
    void queryClient.invalidateQueries({ queryKey: ["stats"] });
    void queryClient.invalidateQueries({ queryKey: ["account-import-list"] });
  }

  async function startPendingSync() {
    if (syncBusy) return;
    const request = buildInitialSyncRequest(pendingSyncAccounts);
    if (!request) return;
    setPendingSyncError(null);
    const started = await startSync(request, {
      onError: (message) => setPendingSyncError(message),
    });
    if (started) setPendingSyncError(null);
  }

  function dismissPendingSyncNotice() {
    setPendingSyncDismissedKey(pendingSyncKey);
    setPendingSyncError(null);
  }

  async function toggleSyncPaused(account: AccountSummary, skip: boolean) {
    const wasAuthBlocked = account.lastErrorCode === "PROVIDER_AUTH";
    try {
      await setSyncPaused.mutateAsync({ accountIds: [account.id], paused: skip });
      if (skip) {
        notify(
          "ok",
          "已跳过全量刷新",
          `${account.label} 不再参与全量刷新；单账号“同步”仍可强制执行。`,
        );
      } else if (wasAuthBlocked) {
        notify("ok", "已恢复全量刷新", "已清除认证失败阻断，下次全量刷新会重新尝试。");
      } else {
        notify("ok", "已恢复全量刷新", `${account.label} 将参与下次全量刷新。`);
      }
    } catch (error) {
      notify("bad", "更新同步设置失败", error instanceof Error ? error.message : "请稍后重试。");
    }
  }

  function clearAllFilters(options: { focusSearch?: boolean } = {}) {
    setSearch("");
    setBulkError(null);
    setFilterOpen(false);
    setColumnFilter(null);
    setFallbackFilterOpen(false);
    setDisplayOpen(false);
    setFilterDraft(createAccountFilterDraft(EMPTY_ACCOUNT_FILTER_STATE));
    setFilterFocusConditionId(null);
    updateParams({
      q: undefined,
      ...accountFilterParamUpdates(EMPTY_ACCOUNT_FILTER_STATE),
      ...accountColumnFilterParamUpdates(EMPTY_ACCOUNT_COLUMN_FILTER_STATE),
      page: "1",
    });
    if (options.focusSearch !== false) {
      window.requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  }

  function clearSearchAndFilters() {
    clearAllFilters();
  }

  function registerFilterAnchor(key: AccountColumnFilterKey, element: HTMLButtonElement | null) {
    filterAnchorsRef.current[key] = element;
  }

  function closeColumnFilter(key: AccountColumnFilterKey, reason?: PopoverDismissReason) {
    setColumnFilter(null);
    if (reason !== "outside" || isNarrow) {
      window.requestAnimationFrame(() => filterAnchorsRef.current[key]?.focus());
    }
  }

  function toggleColumnFilter(key: AccountColumnFilterKey) {
    setColumnFilter((current) => (current === key ? null : key));
    setFallbackFilterOpen(false);
    setDisplayOpen(false);
    setFilterOpen(false);
  }

  function closeFallbackFilter(reason?: PopoverDismissReason) {
    setFallbackFilterOpen(false);
    if (reason !== "outside" || isNarrow) {
      window.requestAnimationFrame(() => fallbackFilterTriggerRef.current?.focus());
    }
  }

  function toggleFallbackFilter() {
    setFallbackFilterOpen((value) => !value);
    setColumnFilter(null);
    setDisplayOpen(false);
    setFilterOpen(false);
  }

  function openFilterPanel() {
    if (filterOpen) {
      setFilterOpen(false);
      return;
    }
    setFilterDraft(createAccountFilterDraft(filters.filter));
    setFilterFocusConditionId(null);
    setFilterPanelVersion((value) => value + 1);
    setFilterOpen(true);
    setColumnFilter(null);
    setFallbackFilterOpen(false);
    setDisplayOpen(false);
  }

  function openFilterFromChip(index: number) {
    const draft = createAccountFilterDraft(filters.filter);
    const target = draft.conditions[Math.min(index, draft.conditions.length - 1)];
    setFilterDraft(draft);
    setFilterFocusConditionId(target?.id ?? null);
    setFilterPanelVersion((value) => value + 1);
    setColumnFilter(null);
    setFallbackFilterOpen(false);
    setDisplayOpen(false);
    setFilterOpen(true);
  }

  function closeFilterPanel(reason?: FilterConditionsPanelCloseReason) {
    setFilterOpen(false);
    if (reason !== "outside") {
      window.requestAnimationFrame(() => filterTriggerRef.current?.focus());
    }
  }

  function applyFilterState(next: AccountFilterState) {
    setBulkError(null);
    updateParams(
      {
        ...accountFilterParamUpdates(next),
        page: "1",
      },
      { preservePopovers: true },
    );
    closeFilterPanel("close");
  }

  function clearAppliedFromPanel() {
    setBulkError(null);
    if (filters.filter.conditions.length > 0) {
      updateParams(
        {
          ...accountFilterParamUpdates(EMPTY_ACCOUNT_FILTER_STATE),
          page: "1",
        },
        { preservePopovers: true },
      );
    }
    setFilterDraft(createAccountFilterDraft(EMPTY_ACCOUNT_FILTER_STATE));
  }

  function clearAppliedFromChips() {
    setBulkError(null);
    updateParams(
      {
        ...accountFilterParamUpdates(EMPTY_ACCOUNT_FILTER_STATE),
        page: "1",
      },
      { preservePopovers: true },
    );
    if (filterOpen) {
      setFilterDraft(createAccountFilterDraft(EMPTY_ACCOUNT_FILTER_STATE));
      setFilterFocusConditionId(null);
      setFilterPanelVersion((value) => value + 1);
    } else {
      window.requestAnimationFrame(() => filterTriggerRef.current?.focus());
    }
  }

  function removeConditionAt(index: number) {
    setBulkError(null);
    const next = removeAccountFilterCondition(filters.filter, index);
    updateParams(
      {
        ...accountFilterParamUpdates(next),
        page: "1",
      },
      { preservePopovers: true },
    );
    if (filterOpen) {
      setFilterDraft(createAccountFilterDraft(next));
      setFilterFocusConditionId(null);
      setFilterPanelVersion((value) => value + 1);
      return;
    }
    pendingChipFocusRef.current = index;
  }

  function columnFilterValues(key: AccountColumnFilterKey): string[] {
    return accountColumnFilterValues(filters.columnFilters, key);
  }

  function columnFilterOptionOrder(key: AccountColumnFilterKey): readonly string[] {
    switch (key) {
      case "account":
        return accounts.map((account) => account.id);
      case "provider":
        return PROVIDERS;
      case "status":
        return ACCOUNT_STATUS_FILTER_VALUES;
      case "skipSync":
        return ACCOUNT_SYNC_FILTER_VALUES;
    }
  }

  function columnFilterChipLabels(key: AccountColumnFilterKey): string[] {
    switch (key) {
      case "account":
        return columnFilterValues(key).map(
          (id) => accounts.find((account) => account.id === id)?.label ?? id,
        );
      case "provider":
        return columnFilterValues(key).map((id) => PROVIDER_LABELS[id as ProviderId] ?? id);
      case "status":
        return columnFilterValues(key).map(
          (id) => ACCOUNT_STATUS_FILTER_LABELS[id as AccountStatusFilter] ?? id,
        );
      case "skipSync":
        return columnFilterValues(key).map(
          (id) => ACCOUNT_SYNC_FILTER_LABELS[id as AccountSyncFilter] ?? id,
        );
    }
  }

  function toggleColumnFilterValue(key: AccountColumnFilterKey, value: string) {
    const meta = getAccountColumnFilter(key);
    const next = toggleOrderedFilterValue(
      columnFilterValues(key),
      value,
      columnFilterOptionOrder(key),
    );
    updateParams({ [meta.param]: next, page: "1" }, { preservePopovers: true });
  }

  function setColumnFilterValues(key: AccountColumnFilterKey, values: readonly string[]) {
    const meta = getAccountColumnFilter(key);
    const next = normalizeOrderedFilterValues(values, columnFilterOptionOrder(key));
    updateParams({ [meta.param]: next, page: "1" }, { preservePopovers: true });
  }

  function clearColumnFilter(
    key: AccountColumnFilterKey,
    options: { preservePopovers?: boolean } = {},
  ) {
    const meta = getAccountColumnFilter(key);
    updateParams(
      { [meta.param]: undefined, page: "1" },
      { preservePopovers: options.preservePopovers },
    );
  }

  function clearAllColumnFilters() {
    updateParams(
      {
        accountId: undefined,
        provider: undefined,
        status: undefined,
        sync: undefined,
        page: "1",
      },
      { preservePopovers: true },
    );
  }

  function buildColumnFilterOptions(key: AccountColumnFilterKey): ColumnFilterOption[] {
    const selected = columnFilterValues(key);
    const selectedSet = new Set(selected);
    const counts = accountColumnFacets[key] ?? {};
    const visible = (id: string) => selectedSet.has(id) || (counts[id] ?? 0) > 0;
    if (key === "account") {
      const labels = new Map<string, string>();
      for (const account of accounts) labels.set(account.id, account.label);
      for (const id of selected) {
        if (!labels.has(id)) labels.set(id, id);
      }
      return [...labels.entries()]
        .filter(([id]) => visible(id))
        .map(([id, label]) => ({ id, label, count: counts[id] ?? 0 }));
    }
    let entries: ReadonlyArray<readonly [string, string]> = [];
    if (key === "provider") {
      entries = PROVIDERS.map((value) => [value, PROVIDER_LABELS[value]] as const);
    } else if (key === "status") {
      entries = ACCOUNT_STATUS_FILTER_VALUES.map(
        (value) => [value, ACCOUNT_STATUS_FILTER_LABELS[value]] as const,
      );
    } else {
      entries = ACCOUNT_SYNC_FILTER_VALUES.map(
        (value) => [value, ACCOUNT_SYNC_FILTER_LABELS[value]] as const,
      );
    }
    return entries
      .filter(([id]) => visible(id))
      .map(([id, label]) => ({ id, label, count: counts[id] ?? 0 }));
  }

  function syncFreshColumnNote(key: AccountColumnFilterKey): string | undefined {
    if (
      key === "skipSync" &&
      skipFreshMinutes <= 0 &&
      columnFilterValues("skipSync").includes("fresh")
    ) {
      return ACCOUNT_SYNC_FRESH_NOTE;
    }
    return undefined;
  }

  function columnFilterNotices(key: AccountColumnFilterKey): string | undefined {
    const notes: string[] = [];
    if (accountFilterStateTouchesColumn(filters.filter, key)) {
      notes.push(accountColumnConditionOverlapNote(getAccountColumnFilter(key).columnLabel));
    }
    const freshNote = syncFreshColumnNote(key);
    if (freshNote) notes.push(freshNote);
    return joinNotices(notes);
  }

  function togglePageSelection() {
    if (pageIds.length === 0) return;
    setSelectedIds((current) => toggleSyncScopeSelection(current, pageIds));
    setBulkError(null);
  }

  function toggleFilteredSelection() {
    if (filteredAccounts.length === 0) return;
    setSelectedIds((current) =>
      toggleSyncScopeSelection(
        current,
        filteredAccounts.map((account) => account.id),
      ),
    );
    setBulkError(null);
  }

  function toggleAccountSelected(accountId: string) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(accountId)) next.delete(accountId);
      else next.add(accountId);
      return next;
    });
    setBulkError(null);
  }

  function clearSelection() {
    setSelectedIds(new Set());
    setBulkError(null);
  }

  async function refreshSelected() {
    if (bulkSyncDisabled) return;
    setBulkError(null);
    const request = buildSyncScopeRequest(
      accounts,
      new Set(selectedLiveAccounts.map((account) => account.id)),
      false,
    );
    if (!request) return;
    const started = await startSync(request, {
      onError: (message) => setBulkError(message),
    });
    if (started) {
      setSelectedIds(new Set());
      setBulkError(null);
    }
  }

  function openForceConfirm() {
    if (bulkSyncDisabled) return;
    setForceTargets(
      selectedLiveAccounts.map((account) => ({
        id: account.id,
        label: account.label,
        reason: accountSkipPreview(account, skipFreshMinutes),
      })),
    );
    setForceError(null);
    setForceConfirmOpen(true);
  }

  function closeForceConfirm() {
    if (starting) return;
    setForceConfirmOpen(false);
    setForceError(null);
    setForceTargets([]);
  }

  async function confirmForceRefresh() {
    if (forceTargets.length === 0 || starting) return;
    setForceError(null);
    const request: SyncRunCreateRequest = {
      accountIds: forceTargets.map((target) => target.id),
      force: true,
    };
    const started = await startSync(request, {
      onError: (message) => setForceError(message),
    });
    if (started) {
      setForceConfirmOpen(false);
      setForceTargets([]);
      setSelectedIds(new Set());
      setBulkError(null);
    }
  }

  async function updateSelectedPaused(paused: boolean) {
    if (bulkSyncDisabled) return;
    const accountIds = selectedLiveAccounts.map((account) => account.id);
    if (accountIds.length === 0) return;
    setBulkError(null);
    try {
      const result = await setSyncPaused.mutateAsync({ accountIds, paused });
      notify(
        "ok",
        paused ? "已跳过全量刷新" : "已恢复全量刷新",
        paused
          ? `已将 ${result.updated.length} 个账号设为跳过全量刷新。`
          : `已恢复 ${result.updated.length} 个账号参与全量刷新。`,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : "请稍后重试。";
      setBulkError(message);
      notify("bad", paused ? "更新全量刷新设置失败" : "恢复全量刷新失败", message);
    }
  }

  function sortAccountsBy(key: AccountColumnKey) {
    const nextOrder: AccountSortOrder =
      filters.sort === key && filters.order === "asc" ? "desc" : "asc";
    updateParams({ sort: key, order: nextOrder, page: "1" });
  }

  function accountColumnSortOrder(key: AccountColumnFilterKey): AccountSortOrder | null {
    return filters.sort === key ? filters.order : null;
  }

  function sortAccountColumnFromPopover(key: AccountColumnFilterKey, order: AccountSortOrder) {
    updateParams({ sort: key, order, page: "1" }, { preservePopovers: true });
  }

  function exportColumnCounts(payload: FilterCountsExportPayload) {
    try {
      const result = downloadFilterCountsCsv({ source: "accounts", ...payload });
      notify(
        "ok",
        `已导出「${payload.fieldLabel}」计数 CSV（${result.rowCount} 行）`,
        result.filename,
      );
    } catch (error) {
      notify("bad", "导出计数失败", error instanceof Error ? error.message : "请稍后重试。");
    }
  }

  async function exportAccountsNow(format: AccountExportFormat = "xlsx") {
    if (filteredAccounts.length === 0 || exportAccountsMutation.isPending) return;
    try {
      const filterQuery = accountFilterQueryValues(filters.filter);
      const columnQuery = accountColumnFilterQueryValues(filters.columnFilters);
      const result = await exportAccountsMutation.mutateAsync({
        q: filters.q || undefined,
        condition: filterQuery.condition,
        match: filterQuery.match,
        accountId: columnQuery.accountId,
        provider: columnQuery.provider,
        status: columnQuery.status,
        sync: columnQuery.sync,
        sort: filters.sort,
        order: filters.order,
        format,
      });
      notify(
        "ok",
        `已导出 ${filteredAccounts.length} 个账号（${format === "xlsx" ? "XLSX" : "CSV"}）`,
        result.filename,
      );
    } catch (error) {
      notify("bad", "导出账号失败", error instanceof Error ? error.message : "请稍后重试。");
    }
  }

  function exportFilteredFromPopover() {
    setColumnFilter(null);
    setFallbackFilterOpen(false);
    void exportAccountsNow("xlsx");
  }

  function openImport() {
    setImportFocusId(null);
    setImportOpen(true);
  }

  function openImportForAccount(accountId: string) {
    setImportFocusId(accountId);
    setImportOpen(true);
  }

  function closeImport() {
    setImportOpen(false);
    setImportFocusId(null);
  }

  function openRemove(account: AccountSummary) {
    setRemoveError(null);
    setRemoving(account);
  }

  function closeRemove() {
    if (removeAccount.isPending) return;
    setRemoving(null);
    setRemoveError(null);
  }

  async function confirmRemove(options: { removeConfigRow: boolean }) {
    if (!removing) return;
    setRemoveError(null);
    const target = removing;
    try {
      const result = await removeAccount.mutateAsync({
        id: target.id,
        input: options,
      });
      let configNote = "";
      if (options.removeConfigRow) {
        configNote = result.configRow.removed
          ? `，并已从 ${result.configRow.file} 删除第 ${result.configRow.row} 行。`
          : "；CSV 中未找到对应行（可能已手动删除），仅移除了本地账号。";
      } else if (target.kind === "live") {
        configNote = "；CSV 对应行已保留，可稍后重新导入。";
      }
      notify(
        "ok",
        "已移除账号",
        `已删除本地账号、凭据与 ${result.domainCount} 个域名缓存${configNote}`,
      );
      setRemoving(null);
    } catch (error) {
      setRemoveError(error instanceof ApiError ? error.message : "移除失败，请重试。");
    }
  }

  const activeColumnFilterMeta = columnFilter ? getAccountColumnFilter(columnFilter) : null;
  const columnFilterGroups: FilterGroupTab[] = ACCOUNT_COLUMN_FILTERS.map((meta) => {
    const selected = columnFilterValues(meta.key);
    return {
      key: meta.key,
      label: meta.columnLabel,
      options: buildColumnFilterOptions(meta.key),
      selected,
      onToggle: (id: string) => toggleColumnFilterValue(meta.key, id),
      onSelectionChange: (ids: readonly string[]) => setColumnFilterValues(meta.key, ids),
      notice: syncFreshColumnNote(meta.key),
      sortable: true,
      sortOrder: accountColumnSortOrder(meta.key),
      onSortChange: (order: AccountSortOrder) => sortAccountColumnFromPopover(meta.key, order),
    };
  });
  const conditionNoticeNotes: string[] = [];
  if (hasActiveColumnFilterLayer) {
    conditionNoticeNotes.push(ACCOUNT_CONDITION_PANEL_COLUMN_OVERLAP_NOTE);
  }
  if (
    skipFreshMinutes <= 0 &&
    (accountFilterDraftContainsSyncFresh(filterDraft) ||
      accountFilterStateContainsSyncFresh(filters.filter) ||
      (filters.columnFilters.sync?.includes("fresh") ?? false))
  ) {
    conditionNoticeNotes.push(ACCOUNT_SYNC_FRESH_NOTE);
  }
  const conditionPanelNotice = joinNotices(conditionNoticeNotes);

  const bulkBar =
    selectedAccounts.length > 0 ? (
      <section className="bulk-bar" aria-label="账号批量操作">
        <div>
          <span className="bulk-count">已选 {selectedAccounts.length} 个账号</span>
          {bulkSubParts.length > 0 ? (
            <span className="bulk-sub"> · {bulkSubParts.join(" · ")}</span>
          ) : null}
        </div>
        <div className="bulk-actions">
          <div className="split-btn">
            <button
              className="btn btn-primary btn-sm split-btn-main"
              type="button"
              title={
                bulkSyncDisabled
                  ? bulkSyncDisabledReason || "当前不可刷新所选账号"
                  : "按当前跳过规则刷新所选真实账号，不修改名称服务器"
              }
              disabled={bulkSyncDisabled}
              onClick={() => void refreshSelected()}
            >
              <Icon name="refresh" size={15} /> 刷新所选（{selectedLiveCount}）
            </button>
            <button
              className="btn btn-secondary btn-sm split-btn-toggle"
              type="button"
              aria-label="强制刷新所选…"
              title={
                bulkSyncDisabled
                  ? bulkSyncDisabledReason || "当前不可强制刷新所选账号"
                  : "强制刷新所选…：忽略手动跳过、认证失败阻断与新鲜度阈值，直接请求注册商"
              }
              disabled={bulkSyncDisabled}
              onClick={openForceConfirm}
            >
              <Icon name="alert" size={15} />
            </button>
          </div>
          <button
            className="btn btn-secondary btn-sm"
            type="button"
            disabled={bulkSyncDisabled}
            aria-busy={pausePending || undefined}
            onClick={() => void updateSelectedPaused(true)}
          >
            跳过全量刷新（{selectedLiveCount}）
          </button>
          <button
            className="btn btn-secondary btn-sm"
            type="button"
            disabled={bulkSyncDisabled}
            aria-busy={pausePending || undefined}
            onClick={() => void updateSelectedPaused(false)}
          >
            恢复全量刷新（{selectedLiveCount}）
          </button>
          <button className="btn btn-secondary btn-sm" type="button" onClick={clearSelection}>
            <Icon name="x" size={12} /> 清除选择
          </button>
        </div>
      </section>
    ) : null;
  const tableShown = accounts.length > 0 && pageAccounts.length > 0;

  return (
    <div
      className={`page ${selectedAccounts.length > 0 ? "page-with-bulk" : ""}`}
      style={
        stickyFooterHeight > 0
          ? ({ "--sticky-footer-height": `${stickyFooterHeight}px` } as CSSProperties)
          : undefined
      }
    >
      <PageHeader
        title="账号"
        description="Spaceship、Hostinger、OpenProvider、NameSilo、Wix 和 Ultahost 直连真实 API。凭据只存本地密文。"
        actions={
          <>
            <SyncFreshnessControl disabled={!hasLiveAccounts} />
            <SyncActions hasLiveAccounts={hasLiveAccounts} buttonClassName="btn-secondary" />
            <button className="btn btn-primary" type="button" onClick={openImport}>
              <Icon name="importFile" size={15} /> 账号配置
            </button>
          </>
        }
        meta={
          <span>Spaceship + Hostinger + OpenProvider + NameSilo + Wix + Ultahost 已接真实 API</span>
        }
      />

      <SyncRunPanel />

      {showPendingSyncNotice ? (
        <PendingInitialSyncNotice
          accounts={pendingSyncAccounts}
          starting={starting}
          blockedReason={pendingSyncBlockedReason}
          error={pendingSyncError}
          onSync={() => void startPendingSync()}
          onDismiss={dismissPendingSyncNotice}
        />
      ) : null}

      <div className="summary-strip">
        <div className="summary-item">
          <strong>{accounts.length}</strong> 个账号
        </div>
        <div className="summary-item">
          <strong>{buckets.active.toLocaleString("zh-CN")}</strong> 活跃账号域名
        </div>
        <div className="summary-item">
          <strong>{buckets.accountBlocked.toLocaleString("zh-CN")}</strong> 账号认证失败
        </div>
        <div className="summary-item">
          <strong>{buckets.stopped.toLocaleString("zh-CN")}</strong> 被停止解析
        </div>
        <div className="summary-item">
          <strong>{healthy}</strong> 正常连接
        </div>
        <div className="summary-item">
          <strong>{errorCount}</strong> 需要处理
        </div>
        {skippedCount > 0 ? (
          <div className="summary-item">
            <strong>{skippedCount}</strong> 跳过全量
          </div>
        ) : null}
      </div>

      <div className="alert alert-info" style={{ marginBottom: 16 }}>
        <Icon name="info" size={16} />
        <div>
          <strong>真实接入</strong>：Spaceship、Hostinger、OpenProvider、NameSilo、Wix 和 Ultahost
          账号会调用真实 API 同步域名。 Spaceship 读取需要 <code>domains:read</code>，执行 NS
          变更需要 <code>domains:write</code>； Hostinger 使用 API Token；OpenProvider
          支持用户名/密码或 API Token；NameSilo 使用 API Key；Wix 使用 Account ID + API
          Key，会自动读取该 Wix 账号下购买的域名与到期/续费信息，无需域名清单；Ultahost 使用 API
          Key（
          <code>x-api-key</code>），官方 API 不返回当前名称服务器与转移锁，NS 变更支持 2–5
          个但写入后无法回读确认。Ultahost 直连如被 Cloudflare 挑战，请在 <code>.env</code> 配置{" "}
          <code>ULTAHOST_PROXY</code>（本机可用
          <code>http://127.0.0.1:7897</code>）。
        </div>
      </div>

      <div className="toolbar-card">
        <div className="toolbar">
          <label className="search-field">
            <span className="sr-only">搜索账号</span>
            <Icon name="search" size={15} />
            <input
              ref={searchInputRef}
              type="search"
              placeholder="搜索账号标签、资料、ID 或注册商"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            {search ? (
              <button
                className="search-clear"
                type="button"
                aria-label="清除搜索"
                onClick={() => setSearch("")}
              >
                <Icon name="x" size={14} />
              </button>
            ) : null}
          </label>
          <button
            ref={filterTriggerRef}
            className="btn btn-secondary filter-trigger"
            type="button"
            aria-haspopup="dialog"
            aria-expanded={filterOpen}
            aria-controls={ACCOUNT_FILTER_PANEL_ID}
            aria-label={
              activeFilterCount > 0 ? `条件筛选，${activeFilterCount} 条条件已生效` : "条件筛选"
            }
            title="按字段、操作符和值组合筛选账号，与列筛选同时生效"
            onClick={openFilterPanel}
          >
            <Icon name="filter" size={15} /> 条件筛选
            {activeFilterCount > 0 ? (
              <span className="filter-trigger-count" aria-hidden="true">
                {activeFilterCount}
              </span>
            ) : null}
          </button>
          {isNarrow ? (
            <button
              ref={fallbackFilterTriggerRef}
              className="btn btn-secondary"
              type="button"
              aria-haspopup="dialog"
              aria-expanded={fallbackFilterOpen}
              aria-label={
                activeColumnFilterValueCount > 0
                  ? `列筛选，已选 ${activeColumnFilterValueCount} 项`
                  : "列筛选"
              }
              onClick={toggleFallbackFilter}
            >
              <Icon name="filter" size={15} /> 列筛选
              {activeColumnFilterValueCount > 0 ? (
                <span className="filter-trigger-count" aria-hidden="true">
                  {activeColumnFilterValueCount}
                </span>
              ) : null}
            </button>
          ) : null}
          <button
            ref={displayTriggerRef}
            className="btn btn-secondary"
            type="button"
            aria-haspopup="dialog"
            aria-expanded={displayOpen}
            onClick={() => {
              setDisplayOpen((value) => !value);
              setColumnFilter(null);
              setFallbackFilterOpen(false);
              setFilterOpen(false);
            }}
          >
            <Icon name="columns" size={15} /> 显示选项
          </button>
          <button
            className="btn btn-secondary"
            type="button"
            disabled={filteredAccounts.length === 0}
            onClick={toggleFilteredSelection}
          >
            {allFilteredSelected
              ? `取消当前筛选选择（${filteredAccounts.length}）`
              : `全选当前筛选（${filteredAccounts.length}）`}
          </button>
          <div className="toolbar-spacer" />
          <SplitButton
            buttonClassName="btn-secondary"
            label={exportAccountsMutation.isPending ? "正在导出…" : "导出账号 XLSX"}
            icon="fileDown"
            menuLabel="选择导出账号格式"
            primaryTitle={
              exportAccountsMutation.isPending
                ? "正在导出，请稍候"
                : filteredAccounts.length === 0
                  ? accounts.length === 0
                    ? "还没有可导出的账号"
                    : "当前筛选结果没有可导出的账号"
                  : `导出当前筛选与排序的全部 ${filteredAccounts.length} 个账号（XLSX，不受分页/已选/隐藏列影响）`
            }
            menuTitle={
              exportAccountsMutation.isPending
                ? "正在导出，请稍候"
                : filteredAccounts.length === 0
                  ? "当前筛选结果没有可导出的账号"
                  : "选择导出账号格式（默认 XLSX）"
            }
            disabled={filteredAccounts.length === 0 || exportAccountsMutation.isPending}
            onPrimary={() => void exportAccountsNow("xlsx")}
            items={[
              {
                id: "export-accounts-xlsx",
                label: "导出账号 XLSX",
                description: `Excel 工作簿（全部 ${filteredAccounts.length} 个匹配账号，默认）`,
                badge: "默认",
                onSelect: () => void exportAccountsNow("xlsx"),
              },
              {
                id: "export-accounts-csv",
                label: "导出账号 CSV",
                description: `UTF-8 BOM（全部 ${filteredAccounts.length} 个匹配账号）`,
                onSelect: () => void exportAccountsNow("csv"),
              },
            ]}
          />
          <span className="toolbar-count">
            共 {total.toLocaleString("zh-CN")} 个账号
            {hasFilters ? `（全部 ${accounts.length} 个）` : ""}
          </span>
        </div>
        <span className="sr-only" role="status" aria-live="polite">
          {activeFilterCount + activeColumnFilterValueCount > 0
            ? `已应用 ${activeFilterCount + activeColumnFilterValueCount} 项筛选，共 ${total} 个账号`
            : `共 ${total} 个账号`}
        </span>
        {hasFilters ? (
          <div className="chips-row" ref={chipsRowRef}>
            {filters.q ? (
              <Chip
                label="搜索"
                value={filters.q}
                onRemove={() => {
                  setSearch("");
                  updateParams({ q: undefined, page: "1" });
                }}
              />
            ) : null}
            {activeFilterCount > 0 ? (
              <FilterConditionChips
                state={filters.filter}
                spec={ACCOUNT_FILTER_SPEC}
                onEdit={openFilterFromChip}
                onRemove={removeConditionAt}
                onClearAll={clearAppliedFromChips}
                showClearAll={false}
              />
            ) : null}
            {ACCOUNT_COLUMN_FILTERS.map((meta) => {
              const labels = columnFilterChipLabels(meta.key);
              if (labels.length === 0) return null;
              const summary = summarizeFilterValues(labels);
              return (
                <Chip
                  key={meta.key}
                  label={meta.chipLabel}
                  value={summary.text}
                  title={`${meta.chipLabel}：${summary.title}`}
                  onRemove={() => clearColumnFilter(meta.key, { preservePopovers: true })}
                />
              );
            })}
            <button
              className="btn btn-secondary btn-sm"
              type="button"
              onClick={() => clearAllFilters({ focusSearch: false })}
            >
              <Icon name="x" size={12} /> 清除全部
            </button>
          </div>
        ) : null}
        {filterOpen ? (
          <FilterConditionsPanel
            key={filterPanelVersion}
            anchorRef={filterTriggerRef}
            spec={ACCOUNT_FILTER_SPEC}
            panelId={ACCOUNT_FILTER_PANEL_ID}
            title="筛选账号"
            draft={filterDraft}
            appliedCount={activeFilterCount}
            focusConditionId={filterFocusConditionId}
            notice={conditionPanelNotice}
            onChange={setFilterDraft}
            onApply={applyFilterState}
            onClearAll={clearAppliedFromPanel}
            onClose={closeFilterPanel}
          />
        ) : null}
        {isNarrow && fallbackFilterOpen ? (
          <FilterGroupTabsPanel
            label="筛选账号"
            groups={columnFilterGroups}
            onClose={closeFallbackFilter}
            onClearAll={clearAllColumnFilters}
            exportCount={total}
            onExportCounts={exportColumnCounts}
            onExportResults={exportFilteredFromPopover}
            entityNoun="账号"
          />
        ) : null}
        {displayOpen ? (
          <DisplayPanel
            prefs={prefs}
            columns={ACCOUNT_TABLE_COLUMNS}
            optionalColumns={ACCOUNT_OPTIONAL_COLUMNS}
            icon="users"
            anchorRef={displayTriggerRef}
            onClose={() => setDisplayOpen(false)}
          />
        ) : null}
      </div>

      {bulkError ? (
        <div className="alert alert-danger" role="alert" style={{ marginBottom: 16 }}>
          <Icon name="alertCircle" size={16} />
          <div>
            <strong>批量操作未完成</strong>
            <br />
            {bulkError}
          </div>
        </div>
      ) : null}

      {accounts.length === 0 ? (
        <div className="empty-state">
          <span className="empty-icon">
            <Icon name="users" size={22} />
          </span>
          <h3>还没有账号</h3>
          <p>在配置目录 CSV 中准备账号配置，然后在“账号配置”中导入或编辑。</p>
          <button className="btn btn-primary" type="button" onClick={openImport}>
            <Icon name="importFile" size={15} /> 账号配置
          </button>
        </div>
      ) : pageAccounts.length === 0 ? (
        <EmptyState
          icon="search"
          title="没有匹配的账号"
          description="当前搜索或筛选条件没有结果。"
          action={
            <button className="btn btn-primary" type="button" onClick={clearSearchAndFilters}>
              清除搜索与筛选
            </button>
          }
        />
      ) : (
        <div className="table-card accounts-table-card">
          <span className="sr-only" role="status" aria-live="polite">
            {drag.liveMessage}
          </span>
          <section
            ref={tableScrollRef}
            className="table-scroll"
            // biome-ignore lint/a11y/noNoninteractiveTabindex: horizontally scrollable table region must be keyboard reachable
            tabIndex={0}
            aria-label="账号列表，可横向滚动"
          >
            <table
              className="data-table account-table"
              style={{
                minWidth: tableMinWidth(
                  prefs.visibleColumns,
                  prefs.prefs.widths,
                  ACCOUNT_SELECT_COLUMN_WIDTH + ACCOUNT_ACTIONS_COLUMN_WIDTH,
                ),
              }}
            >
              <caption className="sr-only">账号列表</caption>
              <ResizableColgroup
                columns={prefs.visibleColumns}
                widths={prefs.prefs.widths}
                leadingWidth={ACCOUNT_SELECT_COLUMN_WIDTH}
                trailingWidth={ACCOUNT_ACTIONS_COLUMN_WIDTH}
              />
              <thead>
                <tr>
                  <th scope="col" className="col-check">
                    <input
                      className="page-check"
                      type="checkbox"
                      aria-label="选择当前页全部账号"
                      checked={allPageSelected}
                      ref={(element) => {
                        if (element) element.indeterminate = somePageSelected && !allPageSelected;
                      }}
                      onChange={togglePageSelection}
                    />
                  </th>
                  {prefs.visibleColumns.map((column) => {
                    const active = filters.sort === column.key;
                    const ariaSort = active
                      ? filters.order === "asc"
                        ? "ascending"
                        : "descending"
                      : "none";
                    const filterKey = isAccountColumnFilterKey(column.key) ? column.key : null;
                    const filterCount = filterKey ? columnFilterValues(filterKey).length : 0;
                    return (
                      <th
                        scope="col"
                        className="data-col"
                        aria-sort={ariaSort}
                        style={{ width: prefs.prefs.widths[column.key] }}
                        key={column.key}
                        {...drag.getHeaderProps(column.key)}
                      >
                        <div className="th-head">
                          <button
                            className="th-sort"
                            type="button"
                            onClick={() => sortAccountsBy(column.key)}
                            aria-label={`按${column.label}${
                              active && filters.order === "asc" ? "降序" : "升序"
                            }排序`}
                          >
                            <span className="th-label" title={column.label}>
                              {column.label}
                            </span>
                            <span className={`sort-icon ${active ? "active" : ""}`}>
                              <Icon
                                name={
                                  active && filters.order === "asc" ? "chevronUp" : "chevronDown"
                                }
                                size={13}
                              />
                            </span>
                          </button>
                          {filterKey ? (
                            <button
                              ref={(element) => registerFilterAnchor(filterKey, element)}
                              className="th-filter"
                              type="button"
                              aria-label={
                                filterCount > 0
                                  ? `筛选${column.label}，已选 ${filterCount} 项`
                                  : `筛选${column.label}`
                              }
                              aria-haspopup="dialog"
                              aria-expanded={columnFilter === filterKey}
                              aria-pressed={filterCount > 0}
                              title={
                                filterCount > 0
                                  ? `筛选${column.label}（已选 ${filterCount} 项）`
                                  : `筛选${column.label}`
                              }
                              data-filter-key={filterKey}
                              onClick={(event) => {
                                event.stopPropagation();
                                toggleColumnFilter(filterKey);
                              }}
                            >
                              <Icon name="filter" size={14} />
                            </button>
                          ) : null}
                        </div>
                        <ColumnResizer
                          label={column.label}
                          width={prefs.prefs.widths[column.key]}
                          min={column.min}
                          max={column.max}
                          defaultWidth={column.width}
                          onChange={(value) => prefs.setWidth(column.key, value)}
                          isLast={column.key === lastAccountColumnKey}
                        />
                      </th>
                    );
                  })}
                  <FillerHeaderCell />
                  <th scope="col" className="col-actions">
                    <span className="sr-only">操作</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {pageAccounts.map((account) => {
                  const testing = testAccount.isPending && testAccount.variables?.id === account.id;
                  const runItem = runItemByAccount.get(account.id);
                  const itemPending = runItem?.status === "running" || runItem?.status === "queued";
                  const authBlocked = account.lastErrorCode === "PROVIDER_AUTH";
                  const skipChecked = account.syncPaused || authBlocked;
                  const togglingSkip =
                    setSyncPaused.isPending &&
                    (setSyncPaused.variables?.accountIds.includes(account.id) ?? false);
                  const skipTitle = authBlocked
                    ? "上次同步认证失败（401/403），已自动跳过全量刷新。取消勾选可清除阻断并在下次全量刷新重试。"
                    : account.syncPaused
                      ? "已手动跳过全量刷新。取消勾选恢复；单账号“同步”始终强制执行。"
                      : "勾选后全量刷新跳过该账号；单账号“同步”仍会强制执行。";
                  return (
                    <tr
                      key={account.id}
                      className={selectedIds.has(account.id) ? "is-selected" : undefined}
                    >
                      <td className="col-check">
                        <input
                          className="row-check"
                          type="checkbox"
                          aria-label={`选择账号 ${account.label}`}
                          checked={selectedIds.has(account.id)}
                          onChange={() => toggleAccountSelected(account.id)}
                        />
                      </td>
                      {prefs.visibleColumns.map((column) => {
                        switch (column.key) {
                          case "account":
                            return (
                              <td key={column.key}>
                                <div className="account-name">
                                  <span
                                    className="avatar"
                                    style={{ width: 28, height: 28, fontSize: 10 }}
                                  >
                                    {account.label.slice(0, 1)}
                                  </span>
                                  <div className="account-name-copy">
                                    <strong title={account.label}>{account.label}</strong>
                                    <span title={account.id}>{account.id}</span>
                                  </div>
                                </div>
                              </td>
                            );
                          case "loginName":
                          case "email":
                          case "name":
                          case "externalId": {
                            const value = account.profile[column.key];
                            const source = account.profileSources[column.key];
                            const display = accountProfileCellDisplay(value, source);
                            const baseClass =
                              column.key === "externalId" ? "truncate mono" : "truncate";
                            return (
                              <td
                                key={column.key}
                                className={display.prefilled ? `${baseClass} subtle` : baseClass}
                                data-profile-source={source ?? "none"}
                                title={display.title}
                                aria-label={display.ariaLabel}
                              >
                                {value ?? "—"}
                              </td>
                            );
                          }
                          case "provider":
                            return (
                              <td key={column.key}>
                                <ProviderBadge provider={account.provider} />
                              </td>
                            );
                          case "status":
                            return (
                              <td key={column.key}>
                                {testing ? (
                                  <span className="testing">
                                    <Icon name="loader" size={14} className="spin" /> 测试中…
                                  </span>
                                ) : runItem && itemPending ? (
                                  <span className="testing">
                                    {runItem.status === "queued" ? (
                                      <Icon name="clock" size={14} />
                                    ) : (
                                      <Icon name="loader" size={14} className="spin" />
                                    )}
                                    {syncItemShortLabel(runItem)}
                                  </span>
                                ) : (
                                  <AccountStatusBadge
                                    status={account.status}
                                    accountBlocked={authBlocked}
                                  />
                                )}
                              </td>
                            );
                          case "domainCount":
                            return (
                              <td key={column.key} className="mono">
                                <Link
                                  className="domain-count-link"
                                  to={`/domains?accountId=${encodeURIComponent(account.id)}&bucket=all`}
                                  aria-label={`查看 ${account.label} 的全部 ${account.domainCount} 个域名`}
                                >
                                  {account.domainCount}
                                  <Icon name="chevronRight" size={13} />
                                </Link>
                              </td>
                            );
                          case "lastSync":
                            return (
                              <td
                                key={column.key}
                                className="expiry-cell truncate"
                                title={`上次同步：${formatDateTime(account.lastListSyncAt)}；上次检查：${formatDateTime(account.lastCheckedAt)}`}
                              >
                                {account.lastListSyncAt ? (
                                  <>
                                    <span>{relativeTime(account.lastListSyncAt)}</span>
                                    <span className="expiry-relative">
                                      {formatDateTime(account.lastListSyncAt)}
                                    </span>
                                  </>
                                ) : (
                                  "从未同步"
                                )}
                              </td>
                            );
                          case "skipSync":
                            return (
                              <td key={column.key}>
                                <label className="sync-skip-toggle" title={skipTitle}>
                                  <input
                                    type="checkbox"
                                    checked={skipChecked}
                                    disabled={togglingSkip || syncBusy || pausePending}
                                    onChange={(event) =>
                                      void toggleSyncPaused(account, event.target.checked)
                                    }
                                    aria-label={`全量刷新跳过 ${account.label}`}
                                  />
                                  {authBlocked ? (
                                    <span className="sync-skip-flag">认证失败</span>
                                  ) : account.syncPaused ? (
                                    <span className="sync-skip-flag">手动</span>
                                  ) : null}
                                </label>
                              </td>
                            );
                          default:
                            return null;
                        }
                      })}
                      <FillerBodyCell />
                      <td className="col-actions">
                        <span className="account-actions">
                          {account.kind === "live" ? (
                            <button
                              className="btn btn-secondary btn-sm"
                              type="button"
                              disabled={syncBusy}
                              title={activeRun ? "同步任务进行中，请等待完成或先取消" : undefined}
                              onClick={() => {
                                void startSync({ accountIds: [account.id], force: true });
                              }}
                            >
                              {runItem?.status === "running" ? (
                                <>
                                  <Icon name="loader" size={13} className="spin" /> 同步中
                                </>
                              ) : runItem?.status === "queued" ? (
                                "排队中"
                              ) : (
                                "同步"
                              )}
                            </button>
                          ) : null}
                          <button
                            className="btn btn-secondary btn-sm"
                            type="button"
                            disabled={testing}
                            onClick={() => {
                              void testAccount
                                .mutateAsync({ id: account.id })
                                .then((result) =>
                                  notify(
                                    result.ok ? "ok" : "bad",
                                    result.ok ? "连接正常" : "连接测试失败",
                                    result.message ?? `${result.latencyMs}ms`,
                                  ),
                                )
                                .catch((error) =>
                                  notify(
                                    "bad",
                                    "连接测试失败",
                                    error instanceof Error ? error.message : "",
                                  ),
                                );
                            }}
                          >
                            {testing ? (
                              <>
                                <Icon name="loader" size={13} className="spin" /> 测试中
                              </>
                            ) : (
                              "测试连接"
                            )}
                          </button>
                          {supportsNamesiloBilling(account) ||
                          supportsOpenproviderBilling(account) ? (
                            <button
                              className="btn btn-secondary btn-sm"
                              type="button"
                              onClick={() => setBillingAccount(account)}
                            >
                              账单
                            </button>
                          ) : null}
                          <button
                            className="icon-btn icon-btn-sm"
                            type="button"
                            aria-label={`编辑 ${account.label}`}
                            title="在账号配置中编辑"
                            onClick={() => openImportForAccount(account.id)}
                          >
                            <Icon name="pencil" size={15} />
                          </button>
                          <button
                            className="icon-btn icon-btn-sm icon-btn-danger"
                            type="button"
                            disabled={itemPending}
                            aria-label={`移除 ${account.label}`}
                            title={
                              itemPending
                                ? "账号正在同步中，暂不可移除"
                                : "移除账号（删除本地账号与域名缓存）"
                            }
                            onClick={() => openRemove(account)}
                          >
                            <Icon name="trash" size={15} />
                          </button>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
          {bulkBar}
          <div className="table-footer accounts-table-footer" ref={setStickyFooterElement}>
            <TableScrollbar targetRef={tableScrollRef} label="横向滚动账号列表" />
            <div className="table-footer-main">
              <span>
                第 {total === 0 ? 0 : start + 1}–{Math.min(start + filters.pageSize, total)} 条，共{" "}
                {total.toLocaleString("zh-CN")} 个账号
              </span>
              <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                <label className="page-size">
                  每页
                  <select
                    className="select"
                    value={filters.pageSize}
                    onChange={(event) => updateParams({ pageSize: event.target.value, page: "1" })}
                  >
                    {LIST_PAGE_SIZE_OPTIONS.map((size) => (
                      <option key={size} value={size}>
                        {size}
                      </option>
                    ))}
                  </select>
                </label>
                <TablePagination
                  page={page}
                  totalPages={totalPages}
                  label="账号分页"
                  onPageChange={(next) => updateParams({ page: String(next) })}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      <p className="meta-line" style={{ marginTop: 12 }}>
        <Icon name="shield" size={14} />{" "}
        凭据不会出现在前端响应、日志或导出文件中；账号配置由配置目录 CSV 管理，在“账号配置”中编辑。
      </p>

      {!tableShown ? bulkBar : null}

      {columnFilter && activeColumnFilterMeta ? (
        <ColumnFilterPopover
          key={columnFilter}
          columnLabel={activeColumnFilterMeta.columnLabel}
          fieldKey={columnFilter}
          anchorRef={activeFilterAnchorRef}
          narrow={isNarrow}
          options={buildColumnFilterOptions(columnFilter)}
          selected={columnFilterValues(columnFilter)}
          onToggle={(id) => toggleColumnFilterValue(columnFilter, id)}
          onSelectionChange={(ids) => setColumnFilterValues(columnFilter, ids)}
          onClear={() => clearColumnFilter(columnFilter, { preservePopovers: true })}
          onClose={(reason) => closeColumnFilter(columnFilter, reason)}
          exportCount={total}
          onExportCounts={exportColumnCounts}
          onExportResults={exportFilteredFromPopover}
          entityNoun="账号"
          resize={ACCOUNT_COLUMN_FILTER_RESIZE}
          notice={columnFilterNotices(columnFilter)}
          sortable
          sortOrder={accountColumnSortOrder(columnFilter)}
          onSortChange={(order) => sortAccountColumnFromPopover(columnFilter, order)}
        />
      ) : null}

      <Dialog
        open={forceConfirmOpen}
        onClose={closeForceConfirm}
        title="强制刷新所选账号"
        subtitle="将忽略手动跳过、认证失败阻断与新鲜度阈值，直接请求注册商。"
        width={480}
        initialFocusRef={forceCancelRef}
        footer={
          <>
            <span className="field-help" style={{ marginRight: "auto" }}>
              {forceError ? "" : `确认后启动 ${forceTargets.length} 个账号的强制同步任务。`}
            </span>
            <button
              ref={forceCancelRef}
              className="btn btn-ghost"
              type="button"
              disabled={starting}
              onClick={closeForceConfirm}
            >
              取消
            </button>
            <button
              className="btn btn-primary"
              type="button"
              disabled={starting || forceTargets.length === 0}
              onClick={() => void confirmForceRefresh()}
            >
              {starting ? "启动中…" : `强制刷新 ${forceTargets.length} 个账号`}
            </button>
          </>
        }
      >
        <div className="form-stack">
          <div className="callout sync-scope-risk" role="status">
            <Icon name="alert" size={16} />
            <div>
              <strong>强制同步已开启</strong>
              <br />
              认证失败账号可能再次失败，并计入注册商请求频控。所选账号中{" "}
              {forceTargets.length - forceBreakdown.none} 个原本会跳过：手动跳过{" "}
              {forceBreakdown.paused}、认证失败阻断 {forceBreakdown.auth_blocked}、近期已同步{" "}
              {forceBreakdown.fresh}；{forceBreakdown.none} 个无跳过规则。
            </div>
          </div>
          {forceError ? (
            <div className="alert alert-danger" role="alert">
              <Icon name="alertCircle" size={16} />
              <div>
                <strong>无法开始强制同步</strong>
                <br />
                {forceError}
              </div>
            </div>
          ) : null}
        </div>
      </Dialog>

      {billingAccount?.kind === "live" && billingAccount.provider === "namesilo" ? (
        <NamesiloBillingDialog account={billingAccount} onClose={() => setBillingAccount(null)} />
      ) : null}
      {billingAccount?.kind === "live" && billingAccount.provider === "openprovider" ? (
        <OpenproviderBillingDialog
          account={billingAccount}
          onClose={() => setBillingAccount(null)}
        />
      ) : null}

      <AccountRemoveDialog
        open={removing !== null}
        targets={
          removing
            ? [
                {
                  id: removing.id,
                  label: removing.label,
                  provider: removing.provider,
                  kind: removing.kind,
                  domainCount: removing.domainCount,
                },
              ]
            : []
        }
        allowConfigWriteback={removing !== null && removing.kind === "live"}
        busy={removeAccount.isPending}
        error={removeError}
        onClose={closeRemove}
        onConfirm={(options) => void confirmRemove(options)}
      />

      <AccountImportDialog
        open={importOpen}
        focusAccountId={importFocusId}
        onClose={closeImport}
        onImported={handleImported}
      />
    </div>
  );
}
