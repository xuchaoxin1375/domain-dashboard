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
} from "@domain-dashboard/shared";
import { useQueryClient } from "@tanstack/react-query";
import {
  type CSSProperties,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link, useSearchParams } from "react-router";
import { type AccountExportFormat, ApiError } from "../api/client.js";
import {
  invalidateAccountConfigQueries,
  useAccounts,
  useExportAccounts,
  useRemoveAccount,
  useSetAccountsSyncPaused,
  useSettings,
  useStats,
  useTestAccount,
} from "../api/queries.js";
import { AccountCardList } from "../components/AccountCardList.js";
import { AccountImportDialog } from "../components/AccountImportDialog.js";
import { AccountRemoveDialog } from "../components/AccountRemoveDialog.js";
import { AccountStatusCell } from "../components/AccountStatusCell.js";
import type { PopoverDismissReason } from "../components/AnchoredPopover.js";
import { Chip } from "../components/Chip.js";
import { Dialog } from "../components/Dialog.js";
import { DisplayPanel } from "../components/DisplayPanel.js";
import { DuplicateDomainsBanner } from "../components/DuplicateDomainsBanner.js";
import { EmptyState } from "../components/EmptyState.js";
import { LoadingScreen } from "../components/LoadingScreen.js";
import { NamesiloBillingDialog } from "../components/NamesiloBillingDialog.js";
import { OpenproviderBillingDialog } from "../components/OpenproviderBillingDialog.js";
import { PageHeader } from "../components/PageHeader.js";
import { PendingInitialSyncBanner } from "../components/PendingInitialSyncBanner.js";
import { ProviderBadge } from "../components/ProviderBadge.js";
import { SplitButton } from "../components/SplitButton.js";
import { SyncActions } from "../components/SyncActions.js";
import { SyncFreshnessControl } from "../components/SyncFreshnessControl.js";
import { SyncRunPanel } from "../components/SyncRunPanel.js";
import { useSyncRunContext } from "../components/SyncRunProvider.js";
import { useToast } from "../components/ToastProvider.js";
import { ActionLimitButton } from "../components/table/ActionLimitButton.js";
import {
  BulkActionBar,
  type BulkActionMenuItem,
  BulkActionTrigger,
} from "../components/table/BulkActionBar.js";
import { CardListOptions } from "../components/table/CardListOptions.js";
import {
  type ColumnFilterOption,
  ColumnFilterPopover,
} from "../components/table/ColumnFilterPopover.js";
import { ColumnResizer } from "../components/table/ColumnResizer.js";
import { FilterBottomSheet } from "../components/table/FilterBottomSheet.js";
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
import {
  SelectionScopeMenu,
  SelectionScopeTrigger,
} from "../components/table/SelectionScopeMenu.js";
import { TableFooter } from "../components/table/TableFooter.js";
import { TableOverlayScrollbars } from "../components/table/TableOverlayScrollbars.js";
import { TablePagination } from "../components/table/TablePagination.js";
import {
  FillerBodyCell,
  FillerHeaderCell,
  ResizableColgroup,
} from "../components/table/TableParts.js";
import {
  ToolbarInlineAction,
  ToolbarMoreSheet,
  type ToolbarMoreSheetItem,
} from "../components/table/ToolbarMoreSheet.js";
import { useColumnAutoFit } from "../components/table/useColumnAutoFit.js";
import { useColumnOrderDrag } from "../components/table/useColumnOrderDrag.js";
import { ViewModeToggle } from "../components/table/ViewModeToggle.js";
import { buildAccountCardSortOptions } from "../lib/account-card-fields.js";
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
import { sortAccountTableRows } from "../lib/account-table-sort.js";
import {
  type BulkGuideListState,
  bulkGuideDisabledReason,
  bulkGuideSubText,
} from "../lib/bulk-mode.js";
import {
  ACCOUNTS_CARD_DISPLAY_MODE_STORAGE_KEY,
  type CardDisplayMode,
} from "../lib/card-display-mode.js";
import { copyText } from "../lib/clipboard.js";
import { downloadFilterCountsCsv, type FilterCountsExportPayload } from "../lib/filter-export.js";
import { formatDateTime, relativeTime } from "../lib/format.js";
import { Icon } from "../lib/icons.js";
import { parseListPageSize, resolveDefaultListPageSize } from "../lib/list-page-size.js";
import { supportsNamesiloBilling } from "../lib/namesilo-billing.js";
import { supportsOpenproviderBilling } from "../lib/openprovider-billing.js";
import type { PopoverWidthConfig } from "../lib/popover-width.js";
import {
  invertSelectionIds,
  removeSelectionIds,
  replaceSelectionIds,
  retainSelectionIds,
  summarizeSelection,
  toggleSelectionIds,
} from "../lib/selection.js";
import { ACCOUNTS_SELECTION_STORAGE_KEY } from "../lib/selection-storage.js";
import { accountSkipPreview, buildSyncScopeRequest } from "../lib/sync-scope.js";
import { tableMinWidth } from "../lib/table-geometry.js";
import {
  ACCOUNT_OPTIONAL_COLUMNS,
  ACCOUNT_TABLE_COLUMNS,
  type AccountColumnKey,
  useAccountTablePrefs,
} from "../lib/table-prefs.js";
import { planToolbarOverflow } from "../lib/toolbar-overflow.js";
import { useBulkMode } from "../lib/use-bulk-mode.js";
import { useCardDisplayMode } from "../lib/use-card-display-mode.js";
import { usePersistentSelectionIds } from "../lib/use-persistent-selection.js";
import { useStickyFooterHeight } from "../lib/use-sticky-footer-height.js";
import { useStickyTableHead } from "../lib/use-sticky-table-head.js";
import { useToolbarTier } from "../lib/use-toolbar-tier.js";
import { useViewMode } from "../lib/use-view-mode.js";
import { ACCOUNTS_VIEW_MODE_STORAGE_KEY, type ListViewMode } from "../lib/view-mode.js";

const ACCOUNT_ACTIONS_COLUMN_WIDTH = 280;
const ACCOUNT_SELECT_COLUMN_WIDTH = 44;
const ACCOUNT_BATCH_ACTION_LIMIT = 200;
const ACCOUNT_SEARCH_PANEL_ID = "account-search-panel";
const ACCOUNT_SEARCH_INPUT_ID = "account-search-input";
/** 账号页工具栏按容器宽度实测阈值（见 docs/design/account-list-card-view.md）。 */
const ACCOUNT_TOOLBAR_TIER_THRESHOLDS = { medium: 740, wide: 920 };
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
  const tableRef = useRef<HTMLTableElement>(null);
  const fit = useColumnAutoFit({
    tableRef,
    columns: ACCOUNT_TABLE_COLUMNS,
    setWidth: (key, value) => prefs.setWidth(key, value),
  });
  const drag = useColumnOrderDrag<AccountColumnKey>({
    getLabel: (key) => ACCOUNT_TABLE_COLUMNS.find((column) => column.key === key)?.label ?? key,
    onMove: prefs.moveColumnTo,
  });
  const { viewMode, setViewMode, isNarrow } = useViewMode(ACCOUNTS_VIEW_MODE_STORAGE_KEY);
  const { cardDisplayMode, setCardDisplayMode } = useCardDisplayMode(
    ACCOUNTS_CARD_DISPLAY_MODE_STORAGE_KEY,
  );
  const cardView = viewMode === "card";
  const toolbarRef = useRef<HTMLDivElement>(null);
  const toolbarTier = useToolbarTier(toolbarRef, ACCOUNT_TOOLBAR_TIER_THRESHOLDS);
  const showInlineToolbarActions = !isNarrow && toolbarTier !== "compact";
  const showInlineViewSwitch = !isNarrow && toolbarTier === "wide";
  const fallbackColumnFilterAvailable = isNarrow || cardView;
  const [setStickyFooterElement, stickyFooterHeight] = useStickyFooterHeight();
  const [displayOpen, setDisplayOpen] = useState(false);
  const [scopeOpen, setScopeOpen] = useState(false);
  const scopeMenuId = useId();
  const bulkBarId = useId();
  const displayTriggerRef = useRef<HTMLButtonElement>(null);
  const scopeInlineTriggerRef = useRef<HTMLButtonElement>(null);
  const bulkInlineTriggerRef = useRef<HTMLButtonElement>(null);
  const [columnFilter, setColumnFilter] = useState<AccountColumnFilterKey | null>(null);
  const filterAnchorsRef = useRef<
    Partial<Record<AccountColumnFilterKey, HTMLButtonElement | null>>
  >({});
  const [fallbackFilterOpen, setFallbackFilterOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const filterTriggerRef = useRef<HTMLButtonElement>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [pendingMoreAction, setPendingMoreAction] = useState<
    "condition" | "column" | "display" | "bulk" | null
  >(null);
  const moreTriggerRef = useRef<HTMLButtonElement>(null);
  const actionTriggerRef = useRef<HTMLButtonElement>(null);
  const [searchPanelOpen, setSearchPanelOpen] = useState(false);
  const searchTriggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const chipsRowRef = useRef<HTMLDivElement>(null);
  const [filterDraft, setFilterDraft] = useState<AccountFilterDraft>(() =>
    createAccountFilterDraft(EMPTY_ACCOUNT_FILTER_STATE),
  );
  const [filterFocusConditionId, setFilterFocusConditionId] = useState<number | null>(null);
  const [filterPanelVersion, setFilterPanelVersion] = useState(0);
  const pendingChipFocusRef = useRef<number | null>(null);
  const [selectedIds, setSelectedIds] = usePersistentSelectionIds(ACCOUNTS_SELECTION_STORAGE_KEY);
  const selectedIdsRef = useRef(selectedIds);
  selectedIdsRef.current = selectedIds;
  const bulkMode = useBulkMode({
    selectedCount: selectedIds.size,
    inlineTriggerRef: bulkInlineTriggerRef,
    moreTriggerRef,
  });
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
        setScopeOpen(false);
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
      (actionTriggerRef.current ?? filterTriggerRef.current ?? moreTriggerRef.current)?.focus();
    }
  }, [filters.filter]);

  useEffect(() => {
    if (
      columnFilter &&
      (cardView || !prefs.visibleColumns.some((column) => column.key === columnFilter))
    ) {
      setColumnFilter(null);
    }
  }, [cardView, columnFilter, prefs.visibleColumns]);

  useEffect(() => {
    if (!fallbackColumnFilterAvailable) setFallbackFilterOpen(false);
  }, [fallbackColumnFilterAvailable]);

  useEffect(() => {
    if (!isNarrow) {
      setSearchPanelOpen(false);
      setMoreOpen(false);
      setPendingMoreAction(null);
    }
  }, [isNarrow]);

  useEffect(() => {
    if (moreOpen || !pendingMoreAction) return;
    const action = pendingMoreAction;
    const frame = window.requestAnimationFrame(() => {
      setPendingMoreAction(null);
      if (action === "condition") {
        setFilterDraft(createAccountFilterDraft(filters.filter));
        setFilterFocusConditionId(null);
        setFilterPanelVersion((value) => value + 1);
        setFilterOpen(true);
        setColumnFilter(null);
        setFallbackFilterOpen(false);
        setDisplayOpen(false);
        setScopeOpen(false);
      } else if (action === "column") {
        setFallbackFilterOpen(true);
        setColumnFilter(null);
        setDisplayOpen(false);
        setFilterOpen(false);
        setScopeOpen(false);
      } else if (action === "display") {
        setDisplayOpen(true);
        setColumnFilter(null);
        setFallbackFilterOpen(false);
        setFilterOpen(false);
        setScopeOpen(false);
      } else if (action === "bulk") {
        setScopeOpen(false);
        setColumnFilter(null);
        setFallbackFilterOpen(false);
        setDisplayOpen(false);
        setFilterOpen(false);
        bulkMode.open("more");
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [bulkMode.open, filters.filter, moreOpen, pendingMoreAction]);

  const accounts = accountsQuery.data?.items ?? [];
  const pageLoading = accountsQuery.isPending || statsQuery.isPending || settingsQuery.isPending;
  const pageError = accountsQuery.isError || statsQuery.isError;
  const runItemByAccount = useMemo(
    () => new Map((run?.items ?? []).map((item) => [item.accountId, item])),
    [run],
  );
  const activeRun = run?.status === "running" ? run : null;
  const syncBusy = Boolean(activeRun) || starting;
  const pausePending = setSyncPaused.isPending;
  const skipPendingAccountIds = useMemo(
    () => new Set(setSyncPaused.isPending ? (setSyncPaused.variables?.accountIds ?? []) : []),
    [setSyncPaused.isPending, setSyncPaused.variables],
  );
  const hasLiveAccounts = accounts.some((account) => account.kind === "live");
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
  const testingAccountId = testAccount.isPending ? (testAccount.variables?.id ?? null) : null;
  const sortedAccounts = useMemo(
    () =>
      sortAccountTableRows(filteredAccounts, filters.sort, filters.order, {
        runItemByAccount,
        testingAccountId,
      }),
    [filteredAccounts, filters.sort, filters.order, runItemByAccount, testingAccountId],
  );
  const total = sortedAccounts.length;
  const totalPages = Math.max(1, Math.ceil(total / filters.pageSize));
  const page = Math.min(filters.page, totalPages);
  const start = (page - 1) * filters.pageSize;
  const pageAccounts = sortedAccounts.slice(start, start + filters.pageSize);
  const accountCardSortOptions = useMemo(
    () => buildAccountCardSortOptions(prefs.visibleColumns),
    [prefs.visibleColumns],
  );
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
  const selectedInFilterAccounts = useMemo(
    () => filteredAccounts.filter((account) => selectedIds.has(account.id)),
    [filteredAccounts, selectedIds],
  );
  const selectedInFilterLive = useMemo(
    () => selectedInFilterAccounts.filter((account) => account.kind === "live"),
    [selectedInFilterAccounts],
  );
  const selectedLiveCount = selectedInFilterLive.length;
  const selectedOutsideCount = Math.max(
    0,
    selectedAccounts.length - selectedInFilterAccounts.length,
  );
  const filteredIds = useMemo(
    () => filteredAccounts.map((account) => account.id),
    [filteredAccounts],
  );
  const selectionSummary = useMemo(
    () => summarizeSelection(selectedIds, filteredIds),
    [selectedIds, filteredIds],
  );
  const allFilteredSelected = selectionSummary.allFilteredSelected;
  const selectedInFilterLiveKey = selectedInFilterLive
    .map((account) => account.id)
    .sort()
    .join("|");
  const forceTargetsKey = forceTargets
    .map((target) => target.id)
    .sort()
    .join("|");
  const pageIds = pageAccounts.map((account) => account.id);
  const selectedOnPage = pageIds.filter((id) => selectedIds.has(id)).length;
  const tableShown = !pageLoading && !pageError && accounts.length > 0 && pageAccounts.length > 0;
  const toolbarCountText = `共 ${total.toLocaleString("zh-CN")} 个账号${
    hasFilters ? `（全部 ${accounts.length} 个）` : ""
  }`;
  const toolbarFilterCount = activeFilterCount + activeColumnFilterValueCount;
  // 表格改为独立滚动视口（表头在滚动区内吸顶），不再启用页面级吸顶表头。
  const { stickyDockRef, tableScrollRef, setTableScrollElement } = useStickyTableHead(false);
  const allPageSelected = pageIds.length > 0 && selectedOnPage === pageIds.length;
  const somePageSelected = selectedOnPage > 0;
  const bulkBusyReason = activeRun
    ? "同步任务进行中，完成后可批量操作"
    : starting
      ? "正在启动同步任务，请稍候"
      : pausePending
        ? "正在更新全量刷新设置，请稍候"
        : "";
  const accountBatchOverLimit = selectedLiveCount > ACCOUNT_BATCH_ACTION_LIMIT;
  const accountBatchLimitReason = `当前筛选内已勾选可操作账号超过单次上限 ${ACCOUNT_BATCH_ACTION_LIMIT} 个，请缩小选择范围`;
  const bulkSubParts = [
    hasFilters || selectionSummary.outside > 0
      ? `当前筛选内已选 ${selectedInFilterAccounts.length} 个（本次参与 ${selectedLiveCount} 个 live）`
      : null,
    selectionSummary.outside > 0 ? `筛选外已选 ${selectionSummary.outside} 个（不参与）` : null,
    bulkBusyReason || null,
  ].filter((part): part is string => Boolean(part));
  const bulkSyncDisabled =
    selectedLiveCount === 0 || accountBatchOverLimit || syncBusy || pausePending;
  const bulkSyncDisabledReason = accountBatchOverLimit
    ? accountBatchLimitReason
    : selectedLiveCount === 0
      ? selectedOutsideCount > 0
        ? "当前筛选内没有已勾选的真实账号；筛选外已勾选不参与本次操作"
        : "当前筛选内没有已勾选的真实账号"
      : bulkBusyReason;

  useEffect(() => {
    if (!accountsQuery.isSuccess) return;
    const validIds = new Set(accounts.map((account) => account.id));
    setSelectedIds((current) => {
      const next = retainSelectionIds(current, validIds);
      return next.size === current.size ? current : next;
    });
  }, [accounts, accountsQuery.isSuccess, setSelectedIds]);

  useEffect(() => {
    if (!forceConfirmOpen || starting) return;
    if (forceTargetsKey === selectedInFilterLiveKey) return;
    setForceConfirmOpen(false);
    setForceTargets([]);
    setForceError(null);
  }, [forceConfirmOpen, starting, forceTargetsKey, selectedInFilterLiveKey]);

  useEffect(() => {
    if (accountsQuery.isSuccess && filters.page > totalPages) {
      updateParams({ page: String(totalPages) });
    }
  }, [accountsQuery.isSuccess, filters.page, totalPages, updateParams]);

  useEffect(() => {
    if (prefs.visibleColumns.some((column) => column.key === filters.sort)) return;
    updateParams({ sort: undefined, order: undefined, page: "1" });
  }, [prefs.visibleColumns, filters.sort, updateParams]);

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
  const buckets = statsQuery.data?.buckets ?? {
    active: 0,
    accountBlocked: 0,
    stopped: 0,
    total: 0,
  };

  function handleImported() {
    invalidateAccountConfigQueries(queryClient);
  }

  function syncAccount(account: AccountSummary) {
    void startSync({ accountIds: [account.id], force: true });
  }

  function testAccountConnection(account: AccountSummary) {
    void testAccount
      .mutateAsync({ id: account.id })
      .then((result) =>
        notify(
          result.ok ? "ok" : "bad",
          result.ok ? "连接正常" : "连接测试失败",
          result.message ?? `${result.latencyMs}ms`,
        ),
      )
      .catch((error) => notify("bad", "连接测试失败", error instanceof Error ? error.message : ""));
  }

  function copyAccountId(account: AccountSummary) {
    void copyText(account.id).then((copied) => {
      if (copied) notify("ok", "已复制", account.id);
      else notify("bad", "复制失败", "请手动选择文本复制。");
    });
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
    setSearchPanelOpen(false);
    setMoreOpen(false);
    setPendingMoreAction(null);
    setFilterOpen(false);
    setColumnFilter(null);
    setFallbackFilterOpen(false);
    setDisplayOpen(false);
    setScopeOpen(false);
    setFilterDraft(createAccountFilterDraft(EMPTY_ACCOUNT_FILTER_STATE));
    setFilterFocusConditionId(null);
    updateParams({
      q: undefined,
      ...accountFilterParamUpdates(EMPTY_ACCOUNT_FILTER_STATE),
      ...accountColumnFilterParamUpdates(EMPTY_ACCOUNT_COLUMN_FILTER_STATE),
      page: "1",
    });
    if (options.focusSearch !== false) {
      window.requestAnimationFrame(() => {
        if (isNarrow) searchTriggerRef.current?.focus();
        else searchInputRef.current?.focus();
      });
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
    setScopeOpen(false);
  }

  function closeFallbackFilter(reason?: PopoverDismissReason) {
    setFallbackFilterOpen(false);
    if (reason !== "outside" || isNarrow) {
      window.requestAnimationFrame(() =>
        (actionTriggerRef.current ?? moreTriggerRef.current)?.focus(),
      );
    }
  }

  function requestMoreAction(action: "condition" | "column" | "display" | "bulk") {
    actionTriggerRef.current = moreTriggerRef.current;
    setMoreOpen(false);
    setPendingMoreAction(action);
  }

  function openFilterPanelFromToolbar(trigger: HTMLButtonElement | null) {
    actionTriggerRef.current = trigger ?? moreTriggerRef.current;
    setFilterDraft(createAccountFilterDraft(filters.filter));
    setFilterFocusConditionId(null);
    setFilterPanelVersion((value) => value + 1);
    setMoreOpen(false);
    setPendingMoreAction(null);
    setColumnFilter(null);
    setFallbackFilterOpen(false);
    setDisplayOpen(false);
    setScopeOpen(false);
    setFilterOpen(true);
  }

  function toggleInlineFilterPanel() {
    if (filterOpen) {
      setFilterOpen(false);
      return;
    }
    openFilterPanelFromToolbar(filterTriggerRef.current);
  }

  function openDisplayPanelFromToolbar(trigger: HTMLButtonElement | null) {
    actionTriggerRef.current = trigger ?? moreTriggerRef.current;
    setMoreOpen(false);
    setPendingMoreAction(null);
    setColumnFilter(null);
    setFallbackFilterOpen(false);
    setFilterOpen(false);
    setScopeOpen(false);
    setDisplayOpen(true);
  }

  function toggleInlineDisplayPanel() {
    if (displayOpen) {
      setDisplayOpen(false);
      return;
    }
    openDisplayPanelFromToolbar(displayTriggerRef.current);
  }

  function openSelectionScope(trigger: HTMLButtonElement | null) {
    actionTriggerRef.current = trigger ?? moreTriggerRef.current;
    setMoreOpen(false);
    setPendingMoreAction(null);
    setColumnFilter(null);
    setFallbackFilterOpen(false);
    setDisplayOpen(false);
    setFilterOpen(false);
    setScopeOpen(true);
  }

  function toggleInlineSelectionScope() {
    if (scopeOpen) {
      setScopeOpen(false);
      return;
    }
    openSelectionScope(scopeInlineTriggerRef.current);
  }

  function toggleSearchPanel() {
    if (searchPanelOpen) {
      setSearchPanelOpen(false);
      return;
    }
    setMoreOpen(false);
    setPendingMoreAction(null);
    setColumnFilter(null);
    setFallbackFilterOpen(false);
    setDisplayOpen(false);
    setFilterOpen(false);
    setScopeOpen(false);
    setSearchPanelOpen(true);
  }

  function closeSearchPanel() {
    setSearchPanelOpen(false);
  }

  function handleViewModeChange(mode: ListViewMode) {
    setViewMode(mode);
    setMoreOpen(false);
    setPendingMoreAction(null);
    setColumnFilter(null);
    setFallbackFilterOpen(false);
    setDisplayOpen(false);
    setFilterOpen(false);
    setScopeOpen(false);
  }

  function handleCardDisplayModeChange(mode: CardDisplayMode) {
    setCardDisplayMode(mode);
    setMoreOpen(false);
  }

  function handleCardSortChange(value: string) {
    const [nextSort, nextOrder] = value.split(":");
    if (!nextSort || !nextOrder) return;
    updateParams({
      sort: nextSort as AccountColumnKey,
      order: nextOrder as AccountSortOrder,
      page: "1",
    });
    setMoreOpen(false);
  }

  function openFilterFromChip(index: number) {
    actionTriggerRef.current = moreTriggerRef.current;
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
      window.requestAnimationFrame(() =>
        (actionTriggerRef.current ?? filterTriggerRef.current ?? moreTriggerRef.current)?.focus(),
      );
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
      window.requestAnimationFrame(() =>
        (actionTriggerRef.current ?? filterTriggerRef.current ?? moreTriggerRef.current)?.focus(),
      );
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
    setSelectedIds((current) => toggleSelectionIds(current, pageIds));
    setBulkError(null);
  }

  function toggleFilteredSelection() {
    if (filteredIds.length === 0) return;
    setSelectedIds((current) => toggleSelectionIds(current, filteredIds));
    setBulkError(null);
  }

  function invertPageSelection() {
    if (pageIds.length === 0) return;
    setSelectedIds((current) => invertSelectionIds(current, pageIds));
    setBulkError(null);
  }

  function invertFilteredSelection() {
    if (filteredIds.length === 0) return;
    setSelectedIds((current) => invertSelectionIds(current, filteredIds));
    setBulkError(null);
  }

  function selectOnlyFiltered() {
    if (filteredIds.length === 0) return;
    setSelectedIds(replaceSelectionIds(filteredIds));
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
    bulkMode.resetAfterEmpty();
  }

  async function refreshSelected() {
    if (bulkSyncDisabled) return;
    setBulkError(null);
    const targetIds = selectedInFilterLive.map((account) => account.id);
    const request = buildSyncScopeRequest(accounts, new Set(targetIds), false);
    if (!request) return;
    const started = await startSync(request, {
      onError: (message) => setBulkError(message),
    });
    if (started) {
      const targetSet = new Set(targetIds);
      const nextSelection = removeSelectionIds(selectedIdsRef.current, targetSet);
      setSelectedIds((current) => removeSelectionIds(current, targetSet));
      setBulkError(null);
      if (nextSelection.size === 0) bulkMode.resetAfterEmpty();
    }
  }

  function openForceConfirm() {
    if (bulkSyncDisabled) return;
    setForceTargets(
      selectedInFilterLive.map((account) => ({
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
    const targetIds = forceTargets.map((target) => target.id);
    const request: SyncRunCreateRequest = {
      accountIds: targetIds,
      force: true,
    };
    const started = await startSync(request, {
      onError: (message) => setForceError(message),
    });
    if (started) {
      setForceConfirmOpen(false);
      setForceTargets([]);
      const targetSet = new Set(targetIds);
      const nextSelection = removeSelectionIds(selectedIdsRef.current, targetSet);
      setSelectedIds((current) => removeSelectionIds(current, targetSet));
      setBulkError(null);
      if (nextSelection.size === 0) bulkMode.resetAfterEmpty();
    }
  }

  async function updateSelectedPaused(paused: boolean) {
    if (bulkSyncDisabled) return;
    const accountIds = selectedInFilterLive.map((account) => account.id);
    if (accountIds.length === 0) return;
    setBulkError(null);
    try {
      const result = await setSyncPaused.mutateAsync({ accountIds, paused });
      const targetSet = new Set(accountIds);
      const nextSelection = removeSelectionIds(selectedIdsRef.current, targetSet);
      setSelectedIds((current) => removeSelectionIds(current, targetSet));
      if (nextSelection.size === 0) bulkMode.resetAfterEmpty();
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

  const accountMoreHasSections = cardView || !showInlineViewSwitch;
  const accountMoreItems: ToolbarMoreSheetItem[] = [
    ...(showInlineToolbarActions
      ? []
      : [
          {
            id: "condition-filter",
            label: "条件筛选",
            icon: "filter" as const,
            description: "按字段、操作符和值组合筛选账号，与列筛选同时生效",
            badge: activeFilterCount,
            ariaLabel:
              activeFilterCount > 0 ? `条件筛选，${activeFilterCount} 条条件已生效` : undefined,
            onSelect: () => requestMoreAction("condition"),
          },
        ]),
    ...(fallbackColumnFilterAvailable
      ? [
          {
            id: "column-filter",
            label: "列筛选",
            icon: "filter" as const,
            description: "按账号、注册商、连接状态、跳过全量快速筛选",
            badge: activeColumnFilterValueCount,
            ariaLabel:
              activeColumnFilterValueCount > 0
                ? `列筛选，已选 ${activeColumnFilterValueCount} 项`
                : undefined,
            onSelect: () => requestMoreAction("column"),
          },
        ]
      : []),
    ...(showInlineToolbarActions
      ? []
      : [
          {
            id: "display-options",
            label: "显示选项",
            icon: "columns" as const,
            description: "列显隐、列顺序与列宽",
            onSelect: () => requestMoreAction("display"),
          },
        ]),
    ...(showInlineToolbarActions
      ? []
      : [
          {
            id: "bulk-action",
            label: "批量操作",
            icon: "sliders" as const,
            description: "进入批量操作并查看可用的批量动作",
            onSelect: () => requestMoreAction("bulk"),
          },
        ]),
    ...(!showInlineToolbarActions && filteredAccounts.length > 0
      ? [
          {
            id: "export-xlsx",
            label: exportAccountsMutation.isPending ? "正在导出…" : "导出账号 XLSX",
            icon: "fileDown" as const,
            description: `全部 ${filteredAccounts.length} 个匹配账号（默认）`,
            onSelect: () => void exportAccountsNow("xlsx"),
          },
          {
            id: "export-csv",
            label: "导出账号 CSV",
            icon: "fileDown" as const,
            description: `UTF-8 BOM（全部 ${filteredAccounts.length} 个匹配账号）`,
            onSelect: () => void exportAccountsNow("csv"),
          },
        ]
      : []),
    ...(cardView && pageAccounts.length > 0
      ? [
          {
            id: "select-page",
            label: allPageSelected
              ? `取消本页已选 ${pageAccounts.length} 个账号`
              : `选择本页全部 ${pageAccounts.length} 个账号`,
            icon: allPageSelected ? ("checkSquare" as const) : ("square" as const),
            description: `当前页 ${pageAccounts.length} 个账号，不影响其他页已选`,
            onSelect: togglePageSelection,
          },
        ]
      : []),
  ];
  const accountMorePlan = planToolbarOverflow(accountMoreItems, accountMoreHasSections);

  const bulkMobileActions: BulkActionMenuItem[] = [
    {
      id: "refresh-selected",
      label: `刷新所选（${selectedLiveCount}）`,
      icon: "refresh",
      description: "按当前跳过规则刷新当前筛选内已勾选的真实账号，不修改名称服务器",
      disabled: bulkSyncDisabled,
      disabledReason: bulkSyncDisabled ? bulkSyncDisabledReason || "当前不可刷新所选账号" : null,
      onSelect: () => void refreshSelected(),
    },
    {
      id: "force-refresh-selected",
      label: "强制刷新所选…",
      icon: "alert",
      description: "忽略手动跳过、认证失败阻断与新鲜度阈值，直接请求注册商",
      disabled: bulkSyncDisabled,
      disabledReason: bulkSyncDisabled
        ? bulkSyncDisabledReason || "当前不可强制刷新所选账号"
        : null,
      onSelect: openForceConfirm,
    },
    {
      id: "pause-selected",
      label: `跳过全量刷新（${selectedLiveCount}）`,
      description: "将当前筛选内已勾选的真实账号设为跳过全量刷新",
      disabled: bulkSyncDisabled,
      disabledReason: bulkSyncDisabled
        ? bulkSyncDisabledReason || "当前不可更新全量刷新设置"
        : null,
      onSelect: () => void updateSelectedPaused(true),
    },
    {
      id: "resume-selected",
      label: `恢复全量刷新（${selectedLiveCount}）`,
      description: "恢复当前筛选内已勾选的真实账号参与全量刷新",
      disabled: bulkSyncDisabled,
      disabledReason: bulkSyncDisabled
        ? bulkSyncDisabledReason || "当前不可更新全量刷新设置"
        : null,
      onSelect: () => void updateSelectedPaused(false),
    },
    {
      id: "clear-selection",
      label: "清除选择",
      icon: "x",
      onSelect: clearSelection,
    },
  ];

  const guideDisabledReason = bulkGuideDisabledReason("账号");
  const bulkGuideMobileActions: BulkActionMenuItem[] = [
    {
      id: "refresh-selected",
      label: "刷新所选（0）",
      icon: "refresh",
      description: "按当前跳过规则刷新当前筛选内已勾选的真实账号，不修改名称服务器",
      disabled: true,
      disabledReason: guideDisabledReason,
      onSelect: () => {},
    },
    {
      id: "force-refresh-selected",
      label: "强制刷新所选…",
      icon: "alert",
      description: "忽略手动跳过、认证失败阻断与新鲜度阈值，直接请求注册商",
      disabled: true,
      disabledReason: guideDisabledReason,
      onSelect: () => {},
    },
    {
      id: "pause-selected",
      label: "跳过全量刷新（0）",
      description: "将当前筛选内已勾选的真实账号设为跳过全量刷新",
      disabled: true,
      disabledReason: guideDisabledReason,
      onSelect: () => {},
    },
    {
      id: "resume-selected",
      label: "恢复全量刷新（0）",
      description: "恢复当前筛选内已勾选的真实账号参与全量刷新",
      disabled: true,
      disabledReason: guideDisabledReason,
      onSelect: () => {},
    },
  ];
  const bulkGuideDesktopActions = (
    <>
      <div className="split-btn">
        <ActionLimitButton
          className="btn btn-primary btn-sm split-btn-main"
          type="button"
          limitReason={guideDisabledReason}
          title={guideDisabledReason}
          onClick={() => {}}
        >
          <Icon name="refresh" size={15} /> 刷新所选（0）
        </ActionLimitButton>
        <ActionLimitButton
          className="btn btn-secondary btn-sm split-btn-toggle"
          type="button"
          aria-label="强制刷新所选…"
          limitReason={guideDisabledReason}
          title={guideDisabledReason}
          onClick={() => {}}
        >
          <Icon name="alert" size={15} />
        </ActionLimitButton>
      </div>
      <ActionLimitButton
        className="btn btn-secondary btn-sm"
        type="button"
        limitReason={guideDisabledReason}
        title={guideDisabledReason}
        onClick={() => {}}
      >
        跳过全量刷新（0）
      </ActionLimitButton>
      <ActionLimitButton
        className="btn btn-secondary btn-sm"
        type="button"
        limitReason={guideDisabledReason}
        title={guideDisabledReason}
        onClick={() => {}}
      >
        恢复全量刷新（0）
      </ActionLimitButton>
    </>
  );
  const guideListState: BulkGuideListState = pageLoading
    ? "loading"
    : pageError
      ? "error"
      : accounts.length === 0 || filteredAccounts.length === 0 || pageAccounts.length === 0
        ? "empty"
        : "ready";
  const guideSubText = bulkGuideSubText({
    state: guideListState,
    objectNoun: "账号",
    cardView,
  });

  const bulkBar = bulkMode.batchActive ? (
    <BulkActionBar
      id={bulkBarId}
      dockRef={bulkMode.dockRef}
      ariaLabel="账号批量操作"
      countText={`已选 ${selectedAccounts.length} 个账号`}
      subParts={bulkSubParts}
      actions={bulkMobileActions}
      guideMode={bulkMode.guideMode}
      guideSubText={guideSubText}
      guideActions={bulkGuideMobileActions}
      guideDesktopActions={bulkGuideDesktopActions}
      onCollapse={bulkMode.collapse}
      selectionScope={
        <SelectionScopeTrigger
          buttonRef={scopeInlineTriggerRef}
          open={scopeOpen}
          controlsId={scopeMenuId}
          onClick={toggleInlineSelectionScope}
        />
      }
      onOpenSelectionScope={(anchor) => openSelectionScope(anchor)}
      desktopActions={
        <>
          <div className="split-btn">
            <ActionLimitButton
              className="btn btn-primary btn-sm split-btn-main"
              type="button"
              limitReason={accountBatchOverLimit ? accountBatchLimitReason : undefined}
              title={
                bulkSyncDisabled
                  ? bulkSyncDisabledReason || "当前不可刷新所选账号"
                  : "按当前跳过规则刷新当前筛选内已勾选的真实账号，不修改名称服务器"
              }
              disabled={bulkSyncDisabled}
              onClick={() => void refreshSelected()}
            >
              <Icon name="refresh" size={15} /> 刷新所选（{selectedLiveCount}）
            </ActionLimitButton>
            <ActionLimitButton
              className="btn btn-secondary btn-sm split-btn-toggle"
              type="button"
              aria-label="强制刷新所选…"
              limitReason={accountBatchOverLimit ? accountBatchLimitReason : undefined}
              title={
                bulkSyncDisabled
                  ? bulkSyncDisabledReason || "当前不可强制刷新所选账号"
                  : "强制刷新所选…：忽略手动跳过、认证失败阻断与新鲜度阈值，直接请求注册商"
              }
              disabled={bulkSyncDisabled}
              onClick={openForceConfirm}
            >
              <Icon name="alert" size={15} />
            </ActionLimitButton>
          </div>
          <ActionLimitButton
            className="btn btn-secondary btn-sm"
            type="button"
            limitReason={accountBatchOverLimit ? accountBatchLimitReason : undefined}
            disabled={bulkSyncDisabled}
            title={
              bulkSyncDisabled
                ? bulkSyncDisabledReason || "当前不可更新全量刷新设置"
                : "将当前筛选内已勾选的真实账号设为跳过全量刷新"
            }
            aria-busy={pausePending || undefined}
            onClick={() => void updateSelectedPaused(true)}
          >
            跳过全量刷新（{selectedLiveCount}）
          </ActionLimitButton>
          <ActionLimitButton
            className="btn btn-secondary btn-sm"
            type="button"
            limitReason={accountBatchOverLimit ? accountBatchLimitReason : undefined}
            disabled={bulkSyncDisabled}
            title={
              bulkSyncDisabled
                ? bulkSyncDisabledReason || "当前不可更新全量刷新设置"
                : "恢复当前筛选内已勾选的真实账号参与全量刷新"
            }
            aria-busy={pausePending || undefined}
            onClick={() => void updateSelectedPaused(false)}
          >
            恢复全量刷新（{selectedLiveCount}）
          </ActionLimitButton>
          <button className="btn btn-secondary btn-sm" type="button" onClick={clearSelection}>
            <Icon name="x" size={12} /> 清除选择
          </button>
        </>
      }
    />
  ) : null;
  return (
    <div
      className={`page ${bulkMode.batchActive ? "page-with-bulk" : ""}`}
      style={
        stickyFooterHeight > 0
          ? ({ "--sticky-footer-height": `${stickyFooterHeight}px` } as CSSProperties)
          : undefined
      }
    >
      <PageHeader
        title="账号"
        description="Spaceship、Hostinger、OpenProvider、NameSilo、Wix、Ultahost 和 Dynadot 直连真实 API。凭据只存本地密文。"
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
          <span>
            {hasFilters ? `共 ${total} 个账号（全部 ${accounts.length} 个）` : `共 ${total} 个账号`}
            {" · "}Spaceship + Hostinger + OpenProvider + NameSilo + Wix + Ultahost + Dynadot
            已接真实 API
          </span>
        }
      />

      <SyncRunPanel />

      <DuplicateDomainsBanner />

      <PendingInitialSyncBanner />

      {!pageLoading && !pageError ? (
        <>
          <div className="summary-strip">
            <div className="summary-item">
              <strong>{accounts.length}</strong> 个账号
            </div>
            <div className="summary-item">
              <strong>{buckets.active.toLocaleString("zh-CN")}</strong> 活跃账号域名（去重）
            </div>
            <div className="summary-item">
              <strong>{buckets.accountBlocked.toLocaleString("zh-CN")}</strong> 账号认证失败（去重）
            </div>
            <div className="summary-item">
              <strong>{buckets.stopped.toLocaleString("zh-CN")}</strong> 被停止解析（去重）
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
              <strong>真实接入</strong>：Spaceship、Hostinger、OpenProvider、NameSilo、Wix、Ultahost
              和 Dynadot 账号会调用真实 API 同步域名。 Spaceship 读取需要 <code>domains:read</code>
              ，执行 NS 变更需要 <code>domains:write</code>； Hostinger 使用 API Token；OpenProvider
              支持用户名/密码或 API Token；NameSilo 使用 API Key；Wix 使用 Account ID + API
              Key，会自动读取该 Wix 账号下购买的域名与到期/续费信息，无需域名清单；Ultahost 使用 API
              Key（
              <code>x-api-key</code>），官方 API 不返回当前名称服务器与转移锁，NS 变更支持 2–5
              个但写入后无法回读确认。Ultahost 直连如被 Cloudflare 挑战，请在 <code>.env</code> 配置{" "}
              <code>ULTAHOST_PROXY</code>（本机可用
              <code>http://127.0.0.1:7897</code>）。Dynadot 使用 API Key + API Secret（RESTful v2
              签名认证），基于官方文档接入，尚未用真实账号验证；NS 变更支持 2–6 个并回读确认。
            </div>
          </div>
        </>
      ) : null}

      <div className="table-toolbar-dock" ref={stickyDockRef}>
        <div className="toolbar-card">
          <div
            ref={toolbarRef}
            className={`toolbar toolbar-compact${isNarrow ? " toolbar-narrow" : ""}`}
          >
            {isNarrow ? (
              <button
                ref={searchTriggerRef}
                className="btn btn-secondary search-trigger"
                type="button"
                aria-label={search ? "搜索账号，已有搜索条件" : "搜索账号"}
                aria-haspopup="dialog"
                aria-expanded={searchPanelOpen}
                aria-controls={searchPanelOpen ? ACCOUNT_SEARCH_PANEL_ID : undefined}
                title={search ? `搜索账号（当前：${search}）` : "搜索账号"}
                data-active={search ? "true" : undefined}
                onClick={toggleSearchPanel}
              >
                <Icon name="search" size={15} />
              </button>
            ) : (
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
            )}
            {showInlineToolbarActions ? (
              <>
                <button
                  ref={filterTriggerRef}
                  className="btn btn-secondary btn-sm toolbar-inline-action"
                  type="button"
                  aria-haspopup="dialog"
                  aria-expanded={filterOpen}
                  aria-controls={ACCOUNT_FILTER_PANEL_ID}
                  aria-label={
                    activeFilterCount > 0
                      ? `条件筛选，${activeFilterCount} 条条件已生效`
                      : "条件筛选"
                  }
                  title="按字段、操作符和值组合筛选账号，与列筛选同时生效"
                  onClick={toggleInlineFilterPanel}
                >
                  <Icon name="filter" size={14} />
                  <span>条件筛选</span>
                  {activeFilterCount > 0 ? (
                    <span className="filter-trigger-count" aria-hidden="true">
                      {activeFilterCount}
                    </span>
                  ) : null}
                </button>
                <button
                  ref={displayTriggerRef}
                  className="btn btn-secondary btn-sm toolbar-inline-action"
                  type="button"
                  aria-haspopup="dialog"
                  aria-expanded={displayOpen}
                  title="列显隐、列顺序与列宽"
                  onClick={toggleInlineDisplayPanel}
                >
                  <Icon name="columns" size={14} />
                  <span>显示选项</span>
                </button>
                <BulkActionTrigger
                  buttonRef={bulkInlineTriggerRef}
                  controlsId={bulkBarId}
                  expanded={bulkMode.batchActive}
                  className="btn btn-secondary btn-sm toolbar-inline-action"
                  onClick={() => bulkMode.open("inline")}
                />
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
              </>
            ) : null}
            {showInlineViewSwitch ? (
              <ViewModeToggle
                value={viewMode}
                onChange={handleViewModeChange}
                className="toolbar-inline-view-switch"
              />
            ) : null}
            {accountMorePlan.inlineItem ? (
              <ToolbarInlineAction item={accountMorePlan.inlineItem} />
            ) : null}
            <ToolbarMoreSheet
              open={moreOpen}
              onOpenChange={setMoreOpen}
              showTrigger={accountMorePlan.showMore}
              narrow={isNarrow}
              triggerRef={moreTriggerRef}
              triggerBadge={toolbarFilterCount}
              label={
                toolbarFilterCount > 0 ? `更多操作，${toolbarFilterCount} 项筛选已生效` : "更多操作"
              }
              title="更多操作"
              summary={toolbarCountText}
              onBeforeOpen={() => {
                setSearchPanelOpen(false);
                setColumnFilter(null);
                setFallbackFilterOpen(false);
                setDisplayOpen(false);
                setFilterOpen(false);
              }}
              items={accountMorePlan.moreItems}
            >
              {cardView ? (
                <CardListOptions
                  sortValue={`${filters.sort}:${filters.order}`}
                  sortOptions={accountCardSortOptions}
                  onSortChange={handleCardSortChange}
                  cardDisplayMode={cardDisplayMode}
                  onCardDisplayModeChange={handleCardDisplayModeChange}
                />
              ) : null}
              {showInlineViewSwitch ? null : (
                <div className="toolbar-sheet-section">
                  <span className="toolbar-sheet-section-label">列表视图</span>
                  <ViewModeToggle
                    value={viewMode}
                    onChange={handleViewModeChange}
                    className="toolbar-sheet-view-switch"
                  />
                </div>
              )}
            </ToolbarMoreSheet>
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
                    setSearchPanelOpen(false);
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
          {isNarrow && searchPanelOpen ? (
            <FilterBottomSheet
              id={ACCOUNT_SEARCH_PANEL_ID}
              title="搜索账号"
              closeLabel="关闭搜索"
              className="toolbar-sheet search-sheet"
              initialFocusRef={searchInputRef}
              onClose={closeSearchPanel}
              footer={
                <>
                  <button
                    className="btn btn-secondary btn-sm"
                    type="button"
                    disabled={!search}
                    onClick={() => {
                      setSearch("");
                      searchInputRef.current?.focus();
                    }}
                  >
                    清除搜索
                  </button>
                  <button
                    className="btn btn-primary btn-sm"
                    type="button"
                    onClick={closeSearchPanel}
                  >
                    完成
                  </button>
                </>
              }
            >
              <p className="toolbar-sheet-hint">
                输入账号标签、资料、ID 或注册商，结果会随输入即时更新并保留为搜索条件。
              </p>
              <label className="search-field search-panel-field">
                <span className="sr-only">搜索账号</span>
                <Icon name="search" size={15} />
                <input
                  ref={searchInputRef}
                  id={ACCOUNT_SEARCH_INPUT_ID}
                  type="search"
                  placeholder="搜索账号标签、资料、ID 或注册商"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter") return;
                    event.preventDefault();
                    closeSearchPanel();
                  }}
                />
                {search ? (
                  <button
                    className="search-clear"
                    type="button"
                    aria-label="清除搜索"
                    onClick={() => {
                      setSearch("");
                      searchInputRef.current?.focus();
                    }}
                  >
                    <Icon name="x" size={14} />
                  </button>
                ) : null}
              </label>
            </FilterBottomSheet>
          ) : null}
          {filterOpen ? (
            <FilterConditionsPanel
              key={filterPanelVersion}
              anchorRef={actionTriggerRef}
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
          {fallbackColumnFilterAvailable && fallbackFilterOpen ? (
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
              fit={fit}
              fitUnavailableReason={
                cardView
                  ? "当前为卡片视图，切换到表格视图后可用"
                  : pageAccounts.length === 0
                    ? "当前没有可调整列宽的表格数据"
                    : null
              }
              anchorRef={actionTriggerRef}
              onClose={() => setDisplayOpen(false)}
            />
          ) : null}
          <SelectionScopeMenu
            id={scopeMenuId}
            open={scopeOpen}
            anchorRef={actionTriggerRef}
            onOpenChange={setScopeOpen}
            selectedCount={selectionSummary.total}
            filteredCount={filteredAccounts.length}
            selectedInFilter={selectionSummary.inFilter}
            selectedOutside={selectionSummary.outside}
            allFilteredSelected={allFilteredSelected}
            pageCount={pageIds.length}
            selectedOnPage={selectedOnPage}
            summaryText={`已选 ${selectionSummary.total} · 当前筛选内 ${selectionSummary.inFilter}（本次参与 ${selectedLiveCount} 个 live） · 筛选外 ${selectionSummary.outside}（不参与）`}
            pageEmptyReason="当前页没有可选择的账号"
            filteredEmptyReason="当前筛选没有可选择的账号"
            onToggleFiltered={toggleFilteredSelection}
            onInvertPage={invertPageSelection}
            onInvertFiltered={invertFilteredSelection}
            onSelectOnlyFiltered={selectOnlyFiltered}
          />
        </div>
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

      {pageLoading ? (
        <LoadingScreen label="正在加载账号…" />
      ) : pageError ? (
        <div className="error-state">
          <span className="error-icon">
            <Icon name="alertCircle" size={20} />
          </span>
          <h3>账号列表加载失败</h3>
          <p>本地数据库暂时不可读，重试不会修改已有账号。</p>
          <button
            className="btn btn-primary"
            type="button"
            onClick={() => {
              void accountsQuery.refetch();
              void statsQuery.refetch();
            }}
          >
            <Icon name="refresh" size={15} /> 重试
          </button>
        </div>
      ) : accounts.length === 0 ? (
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
        <div
          className="table-card accounts-table-card table-viewport-card"
          data-bulk-mode={bulkMode.batchActive ? "true" : "false"}
        >
          <span className="sr-only" role="status" aria-live="polite">
            {drag.liveMessage}
          </span>
          {cardView ? (
            <AccountCardList
              items={pageAccounts}
              selectedIds={selectedIds}
              visibleColumns={prefs.visibleColumns}
              cardDisplayMode={cardDisplayMode}
              runItemByAccount={runItemByAccount}
              testingAccountId={testingAccountId}
              syncBusy={syncBusy}
              pausePending={pausePending}
              skipPendingAccountIds={skipPendingAccountIds}
              onToggleSelect={toggleAccountSelected}
              onSync={syncAccount}
              onTest={testAccountConnection}
              onEdit={(account) => openImportForAccount(account.id)}
              onRemove={openRemove}
              onBilling={(account) => setBillingAccount(account)}
              onToggleSkip={(account, skip) => void toggleSyncPaused(account, skip)}
              onCopyId={copyAccountId}
            />
          ) : (
            <div className="table-scroll-frame">
              <section
                ref={setTableScrollElement}
                className="table-scroll accounts-table-scroll"
                // biome-ignore lint/a11y/noNoninteractiveTabindex: horizontally scrollable table region must be keyboard reachable
                tabIndex={0}
                aria-label="账号列表，可横向滚动"
              >
                <table
                  ref={tableRef}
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
                          aria-label={
                            allPageSelected
                              ? `取消本页已选 ${pageAccounts.length} 个账号`
                              : `选择本页全部 ${pageAccounts.length} 个账号`
                          }
                          title={
                            allPageSelected
                              ? `取消本页已选 ${pageAccounts.length} 个账号`
                              : `选择本页全部 ${pageAccounts.length} 个账号`
                          }
                          checked={allPageSelected}
                          ref={(element) => {
                            if (element)
                              element.indeterminate = somePageSelected && !allPageSelected;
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
                                      active && filters.order === "asc"
                                        ? "chevronUp"
                                        : "chevronDown"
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
                              onAutoFit={() => fit.fitColumn(column.key)}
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
                      const testing =
                        testAccount.isPending && testAccount.variables?.id === account.id;
                      const runItem = runItemByAccount.get(account.id);
                      const itemPending =
                        runItem?.status === "running" || runItem?.status === "queued";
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
                                    className={
                                      display.prefilled ? `${baseClass} subtle` : baseClass
                                    }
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
                                    <AccountStatusCell
                                      account={account}
                                      runItem={runItem}
                                      testing={testing}
                                    />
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
                                  title={
                                    activeRun ? "同步任务进行中，请等待完成或先取消" : undefined
                                  }
                                  onClick={() => syncAccount(account)}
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
                                onClick={() => testAccountConnection(account)}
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
              <TableOverlayScrollbars
                targetRef={tableScrollRef}
                horizontalLabel="横向滚动账号列表"
                verticalLabel="纵向滚动账号列表"
              />
            </div>
          )}
          {bulkBar}
          <TableFooter
            className="accounts-table-footer"
            footerRef={setStickyFooterElement}
            summary={
              <>
                第 {total === 0 ? 0 : start + 1}–{Math.min(start + filters.pageSize, total)} 条，共{" "}
                {total.toLocaleString("zh-CN")} 个账号
              </>
            }
            pageSize={{
              value: filters.pageSize,
              options: LIST_PAGE_SIZE_OPTIONS,
              onChange: (size) => updateParams({ pageSize: String(size), page: "1" }),
            }}
            pagination={
              <TablePagination
                page={page}
                totalPages={totalPages}
                label="账号分页"
                onPageChange={(next) => updateParams({ page: String(next) })}
              />
            }
          />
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
