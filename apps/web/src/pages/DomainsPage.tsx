import {
  DEFAULT_IGNORE_AUTH_FAILED_ACCOUNTS,
  DOMAIN_ACCOUNT_DISPLAY_STATUSES,
  DOMAIN_ACCOUNT_STATUS_LABELS,
  DOMAIN_BUCKET_FILTERS,
  DOMAIN_BUCKET_LABELS,
  DOMAIN_FILTER_SPEC,
  type DomainBucketFilter,
  type DomainFilterField,
  type DomainFilterState,
  type DomainListItem,
  type DomainListResponse,
  type DomainSort,
  type DomainSummary,
  domainFilterConditionSummary,
  EMPTY_DOMAIN_FILTER_STATE,
  LIST_PAGE_SIZE_OPTIONS,
  MAX_NAMESERVER_SELECTION,
  MAX_WHOIS_BATCH,
  NORMALIZED_STATUSES,
  normalizeDomainSearch,
  PROVIDER_LABELS,
  PROVIDERS,
  type SortOrder,
  STATUS_LABELS,
  STATUS_ORDER,
} from "@domain-dashboard/shared";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import {
  type CSSProperties,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import {
  type DomainExportFormat,
  getDomain,
  getDomainSelection,
  resolveDomainSelection,
} from "../api/client.js";
import {
  invalidateAccountConfigQueries,
  useAccounts,
  useDomainFacets,
  useDomains,
  useExportDomains,
  useResolveRegistrySnapshots,
  useSettings,
  useStats,
} from "../api/queries.js";
import { AccountImportDialog } from "../components/AccountImportDialog.js";
import type { PopoverDismissReason } from "../components/AnchoredPopover.js";
import { Chip } from "../components/Chip.js";
import { Dialog } from "../components/Dialog.js";
import { DisplayPanel } from "../components/DisplayPanel.js";
import { DomainDrawer } from "../components/DomainDrawer.js";
import { DomainListPasteDialog } from "../components/DomainListPasteDialog.js";
import { DomainTable } from "../components/DomainTable.js";
import { EmptyState } from "../components/EmptyState.js";
import { LoadingScreen } from "../components/LoadingScreen.js";
import { NameserverChangeDialog } from "../components/NameserverChangeDialog.js";
import { PageHeader } from "../components/PageHeader.js";
import { ProviderBadge } from "../components/ProviderBadge.js";
import { SplitButton } from "../components/SplitButton.js";
import { StatusHelpDialog } from "../components/StatusHelpButton.js";
import { useToast } from "../components/ToastProvider.js";
import { ActionLimitButton } from "../components/table/ActionLimitButton.js";
import {
  BulkActionBar,
  type BulkActionMenuItem,
  BulkActionTrigger,
} from "../components/table/BulkActionBar.js";
import {
  type ColumnFilterOption,
  ColumnFilterPopover,
} from "../components/table/ColumnFilterPopover.js";
import { DomainCardListOptions } from "../components/table/DomainCardListOptions.js";
import { FilterBottomSheet } from "../components/table/FilterBottomSheet.js";
import { FilterConditionChips } from "../components/table/FilterConditionChips.js";
import {
  FilterConditionsPanel,
  type FilterConditionsPanelCloseReason,
} from "../components/table/FilterConditionsPanel.js";
import {
  type FilterGroupTab,
  FilterGroupTabsPanel,
} from "../components/table/FilterGroupTabsPanel.js";
import type { RowContextMenuEntry } from "../components/table/RowContextMenu.js";
import {
  SelectionScopeMenu,
  SelectionScopeTrigger,
} from "../components/table/SelectionScopeMenu.js";
import { TableFooter } from "../components/table/TableFooter.js";
import { TableOverlayScrollbars } from "../components/table/TableOverlayScrollbars.js";
import { TablePagination } from "../components/table/TablePagination.js";
import {
  ToolbarInlineAction,
  ToolbarMoreSheet,
  type ToolbarMoreSheetItem,
} from "../components/table/ToolbarMoreSheet.js";
import { useColumnAutoFit } from "../components/table/useColumnAutoFit.js";
import { ViewModeToggle } from "../components/table/ViewModeToggle.js";
import { UnlistedDomainRegistryReference } from "../components/UnlistedDomainRegistryReference.js";
import { accountDataLabel } from "../lib/accounts.js";
import {
  type BulkGuideListState,
  bulkGuideDisabledReason,
  bulkGuideSubText,
} from "../lib/bulk-mode.js";
import {
  type CardDisplayMode,
  DOMAINS_CARD_DISPLAY_MODE_STORAGE_KEY,
} from "../lib/card-display-mode.js";
import { copyText } from "../lib/clipboard.js";
import {
  CONDITION_PANEL_COLUMN_OVERLAP_NOTE,
  columnConditionOverlapNote,
  countSelectedColumnFilterValues,
  createDomainFilterSpec,
  DOMAIN_COLUMN_FILTERS,
  type DomainColumnFilterKey,
  type DomainFacetKey,
  domainFilterStateQueryValues,
  domainSelectionFilterQuery,
  getChipOrder,
  getDomainColumnFilter,
  hasActiveColumnFilters,
  hasOverlappingConditionForColumn,
  matchesDomainClientFilters,
  normalizeOrderedFilterValues,
  readDomainFilterState,
  readDomainFilters,
  setDomainFilterParam,
  summarizeFilterValues,
  toggleOrderedFilterValue,
} from "../lib/domain-filters.js";
import { domainWebsiteUrl } from "../lib/domain-website.js";
import {
  createFilterConditionDraft,
  type FilterConditionDraft,
  removeFilterConditionAt,
} from "../lib/filter-conditions.js";
import { downloadFilterCountsCsv, type FilterCountsExportPayload } from "../lib/filter-export.js";
import { relativeTime } from "../lib/format.js";
import { Icon } from "../lib/icons.js";
import { resolveDefaultListPageSize } from "../lib/list-page-size.js";
import { parseNameserverChangeLocationState } from "../lib/nameserver-change.js";
import type { PopoverWidthConfig } from "../lib/popover-width.js";
import {
  mergeRegistrySnapshotResults,
  pendingRegistrySnapshotDomainIds,
} from "../lib/registry-domain.js";
import { deriveRegistryReferenceCandidate } from "../lib/registry-reference.js";
import {
  invertSelectionIds,
  removeSelectionIds,
  replaceSelectionIds,
  toggleSelectionIds,
} from "../lib/selection.js";
import { DOMAINS_SELECTION_STORAGE_KEY, readStoredSelectionIds } from "../lib/selection-storage.js";
import { OPTIONAL_COLUMNS, TABLE_COLUMNS, useTablePrefs } from "../lib/table-prefs.js";
import { planToolbarOverflow } from "../lib/toolbar-overflow.js";
import { useBulkMode } from "../lib/use-bulk-mode.js";
import { useCardDisplayMode } from "../lib/use-card-display-mode.js";
import { usePersistentSelectionIds } from "../lib/use-persistent-selection.js";
import { useStickyFooterHeight } from "../lib/use-sticky-footer-height.js";
import { useStickyTableHead } from "../lib/use-sticky-table-head.js";
import { useToolbarTier } from "../lib/use-toolbar-tier.js";
import { useViewMode } from "../lib/use-view-mode.js";
import { DOMAINS_VIEW_MODE_STORAGE_KEY, type ListViewMode } from "../lib/view-mode.js";

const EXPORT_FORMAT_LABELS: Record<DomainExportFormat, string> = {
  xlsx: "XLSX",
  csv: "CSV",
};
const FILTER_TOAST_KEY = "domains-filter-result";
const DOMAIN_CONDITION_PANEL_ID = "domain-condition-filter-panel";
const DOMAIN_SEARCH_PANEL_ID = "domain-search-panel";
const DOMAIN_SEARCH_INPUT_ID = "domain-search-input";

const COLUMN_FILTER_RESIZE = {
  storageKey: "domain-dashboard.filter-popover-width:column",
  label: "调整筛选面板宽度",
  defaultWidth: 320,
  minWidth: 280,
  maxWidth: 720,
} satisfies PopoverWidthConfig;

function describeDomainConditionValueHint(condition: {
  field: DomainFilterField;
  operator: "contains" | "equals" | "startsWith" | "endsWith";
  value: string;
}): string | null {
  if (condition.field !== "domain") return null;
  const resolved = normalizeDomainSearch(condition.value);
  return resolved.normalized ? `将按 ${resolved.term} 匹配（原值：${resolved.raw}）` : null;
}

function expiryLabel(value: string): string {
  if (value === "expired") return "已过期";
  if (value === "grace") return "宽限期";
  if (value === "redemption") return "赎回期";
  return value.endsWith("d") ? `${value.slice(0, -1)} 天内` : value;
}

function compareDomainSummaries(
  left: DomainSummary,
  right: DomainSummary,
  sort: DomainSort,
  order: SortOrder,
): number {
  const direction = order === "desc" ? -1 : 1;
  if (sort === "name") return left.name.localeCompare(right.name) * direction;

  let result = 0;
  if (sort === "expiresAt") {
    const leftTime = left.expiresAt ? Date.parse(left.expiresAt) : Number.NEGATIVE_INFINITY;
    const rightTime = right.expiresAt ? Date.parse(right.expiresAt) : Number.NEGATIVE_INFINITY;
    result = leftTime - rightTime;
  } else if (sort === "provider") {
    result = left.provider.localeCompare(right.provider);
  } else if (sort === "status") {
    result = (STATUS_ORDER[left.statusNorm] ?? 99) - (STATUS_ORDER[right.statusNorm] ?? 99);
  } else if (sort === "updatedAt") {
    result = Date.parse(left.lastSyncedAt) - Date.parse(right.lastSyncedAt);
  }
  if (result !== 0) return result * direction;
  return left.name.localeCompare(right.name);
}

export function DomainsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const settingsQuery = useSettings();
  const defaultListPageSize = resolveDefaultListPageSize(settingsQuery.data);
  const filters = useMemo(
    () => readDomainFilters(params, defaultListPageSize),
    [params, defaultListPageSize],
  );
  const queryClient = useQueryClient();
  const query = useDomains(filters, { enabled: !settingsQuery.isPending });
  const resolveRegistrySnapshots = useResolveRegistrySnapshots();
  const registryRequestKeysRef = useRef(new Set<string>());
  const statsQuery = useStats({});
  const accountsQuery = useAccounts();
  const accounts = accountsQuery.data?.items ?? [];
  const prefs = useTablePrefs();
  const tableRef = useRef<HTMLTableElement>(null);
  const fit = useColumnAutoFit({
    tableRef,
    columns: TABLE_COLUMNS,
    setWidth: (key, value) => prefs.setWidth(key, value),
  });
  const { viewMode, setViewMode, isNarrow } = useViewMode(DOMAINS_VIEW_MODE_STORAGE_KEY);
  const { cardDisplayMode, setCardDisplayMode } = useCardDisplayMode(
    DOMAINS_CARD_DISPLAY_MODE_STORAGE_KEY,
  );
  const toolbarRef = useRef<HTMLDivElement>(null);
  const toolbarTier = useToolbarTier(toolbarRef);
  const showInlineToolbarActions = !isNarrow && toolbarTier !== "compact";
  const showInlineViewSwitch = !isNarrow && toolbarTier === "wide";
  const cardView = viewMode === "card";
  const fallbackColumnFilterAvailable = isNarrow || cardView;
  const { notify, dismiss } = useToast();
  const exportMutation = useExportDomains();
  const ignoreAuthFailedAccounts =
    settingsQuery.data?.domains.ignoreAuthFailedAccounts ?? DEFAULT_IGNORE_AUTH_FAILED_ACCOUNTS;
  const defaultBucket: DomainBucketFilter = ignoreAuthFailedAccounts ? "active" : "all";
  const effectiveBucket: DomainBucketFilter = filters.bucket ?? defaultBucket;
  const selectionFilterQuery = useMemo(() => domainSelectionFilterQuery(filters), [filters]);
  const selectionFilterSignature = useMemo(
    () => JSON.stringify({ ...selectionFilterQuery, ignoreAuthFailedAccounts }),
    [selectionFilterQuery, ignoreAuthFailedAccounts],
  );

  const [search, setSearch] = useState(filters.q ?? "");
  const appliedSearchNormalization = useMemo(
    () => normalizeDomainSearch(filters.q ?? ""),
    [filters.q],
  );
  const draftSearchNormalization = useMemo(() => normalizeDomainSearch(search), [search]);
  const hasSearchTerm = Boolean(appliedSearchNormalization.term);
  const [searchPanelOpen, setSearchPanelOpen] = useState(false);
  const searchTriggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [pendingMoreAction, setPendingMoreAction] = useState<
    "condition" | "column" | "display" | "bulk" | "status-help" | null
  >(null);
  const [statusHelpOpen, setStatusHelpOpen] = useState(false);
  const [setStickyFooterElement, stickyFooterHeight] = useStickyFooterHeight();
  const restoredSelectionIdsRef = useRef<string[] | null>(null);
  if (restoredSelectionIdsRef.current === null) {
    restoredSelectionIdsRef.current = readStoredSelectionIds(DOMAINS_SELECTION_STORAGE_KEY);
  }
  const [selected, setSelected] = usePersistentSelectionIds(DOMAINS_SELECTION_STORAGE_KEY);
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const [selectedDetails, setSelectedDetails] = useState<Map<string, DomainListItem>>(new Map());
  const [selectionRestoreStatus, setSelectionRestoreStatus] = useState<
    "idle" | "loading" | "error"
  >(() => ((restoredSelectionIdsRef.current?.length ?? 0) > 0 ? "loading" : "idle"));
  const [selectionRestoreRetryNonce, setSelectionRestoreRetryNonce] = useState(0);
  const [unresolvedRestoreIds, setUnresolvedRestoreIds] = useState<Set<string>>(
    () => new Set(restoredSelectionIdsRef.current ?? []),
  );
  const selectionRestoreAbortRef = useRef<AbortController | null>(null);
  const selectionRestoreRequestIdRef = useRef(0);
  const restorePending = selectionRestoreStatus === "loading";
  const restoreFailed = selectionRestoreStatus === "error";
  const restoreActionReason = restorePending
    ? "正在恢复上次选择，请稍候"
    : restoreFailed
      ? "恢复已选域名失败，请重试"
      : null;
  const [selectedOnly, setSelectedOnly] = useState(false);
  const [selectionBusy, setSelectionBusy] = useState(false);
  const [selectionError, setSelectionError] = useState<string | null>(null);
  const selectionBusyRef = useRef(false);
  const selectionRequestIdRef = useRef(0);
  const selectionAbortRef = useRef<AbortController | null>(null);
  const selectionFilterSignatureRef = useRef(selectionFilterSignature);
  selectionFilterSignatureRef.current = selectionFilterSignature;
  const [nameserverDialogOpen, setNameserverDialogOpen] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [accountConfigOpen, setAccountConfigOpen] = useState(false);
  const [accountConfigFocusId, setAccountConfigFocusId] = useState<string | null>(null);
  const [columnFilter, setColumnFilter] = useState<DomainColumnFilterKey | null>(null);
  const filterAnchorsRef = useRef<Partial<Record<DomainColumnFilterKey, HTMLButtonElement | null>>>(
    {},
  );
  const [fallbackFilterOpen, setFallbackFilterOpen] = useState(false);
  const [displayOpen, setDisplayOpen] = useState(false);
  const [scopeOpen, setScopeOpen] = useState(false);
  const scopeMenuId = useId();
  const bulkBarId = useId();
  const moreTriggerRef = useRef<HTMLButtonElement>(null);
  const conditionInlineTriggerRef = useRef<HTMLButtonElement>(null);
  const displayInlineTriggerRef = useRef<HTMLButtonElement>(null);
  const scopeInlineTriggerRef = useRef<HTMLButtonElement>(null);
  const bulkInlineTriggerRef = useRef<HTMLButtonElement>(null);
  const actionTriggerRef = useRef<HTMLButtonElement>(null);
  const bulkMode = useBulkMode({
    selectedCount: selected.size,
    inlineTriggerRef: bulkInlineTriggerRef,
    moreTriggerRef,
  });
  const [filterOpen, setFilterOpen] = useState(false);
  const conditionChipsRowRef = useRef<HTMLDivElement>(null);
  const pendingConditionChipFocusRef = useRef<number | null>(null);
  const [filterDraft, setFilterDraft] = useState<FilterConditionDraft<DomainFilterField>>(() =>
    createFilterConditionDraft(EMPTY_DOMAIN_FILTER_STATE, DOMAIN_FILTER_SPEC),
  );
  const [filterFocusConditionId, setFilterFocusConditionId] = useState<number | null>(null);
  const [filterPanelVersion, setFilterPanelVersion] = useState(0);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportScope, setExportScope] = useState<"filtered" | "selected">("filtered");
  const [exportFormat, setExportFormat] = useState<DomainExportFormat>("xlsx");
  const selectedIds = useMemo(() => [...selected], [selected]);
  const missingSelectedIds = useMemo(
    () => selectedIds.filter((id) => !selectedDetails.has(id) && !unresolvedRestoreIds.has(id)),
    [selectedDetails, selectedIds, unresolvedRestoreIds],
  );
  const missingDetailQueries = useQueries({
    queries: missingSelectedIds.map((id) => ({
      queryKey: ["domain", id],
      queryFn: () => getDomain(id),
      staleTime: 30_000,
    })),
  });
  const selectedDetailsLoading =
    restorePending ||
    (missingSelectedIds.length > 0 &&
      missingDetailQueries.some((query) => query.isPending || query.isSuccess));
  const selectedDetailsError =
    !restorePending &&
    (restoreFailed ||
      (missingSelectedIds.length > 0 && missingDetailQueries.some((query) => query.isError)));

  useEffect(() => {
    const requestIds =
      selectionRestoreRetryNonce === 0
        ? (restoredSelectionIdsRef.current ?? [])
        : [...selectedRef.current];
    if (requestIds.length === 0) {
      setSelectionRestoreStatus("idle");
      setUnresolvedRestoreIds((current) => (current.size > 0 ? new Set() : current));
      return;
    }
    const controller = new AbortController();
    selectionRestoreAbortRef.current?.abort();
    selectionRestoreAbortRef.current = controller;
    const requestId = ++selectionRestoreRequestIdRef.current;
    setSelectionRestoreStatus("loading");
    void resolveDomainSelection(requestIds, controller.signal)
      .then((result) => {
        if (requestId !== selectionRestoreRequestIdRef.current || controller.signal.aborted) {
          return;
        }
        const existing = new Set(result.items.map((item) => item.id));
        const missing = new Set(requestIds.filter((id) => !existing.has(id)));
        setSelected((current) => {
          if (missing.size === 0) return current;
          const next = removeSelectionIds(current, missing);
          return next.size === current.size ? current : next;
        });
        setSelectedDetails((current) => {
          let changed = false;
          const next = new Map(current);
          for (const item of result.items) {
            if (next.get(item.id) === item) continue;
            next.set(item.id, item);
            changed = true;
          }
          return changed ? next : current;
        });
        setUnresolvedRestoreIds(new Set());
        setSelectionRestoreStatus("idle");
      })
      .catch((error) => {
        if (requestId !== selectionRestoreRequestIdRef.current || controller.signal.aborted) {
          return;
        }
        if (error instanceof DOMException && error.name === "AbortError") return;
        setSelectionRestoreStatus("error");
      });
    return () => controller.abort();
  }, [selectionRestoreRetryNonce, setSelected]);

  useEffect(() => {
    const seed = parseNameserverChangeLocationState(location.state);
    if (seed.domainIds.length === 0) return;
    selectionRestoreAbortRef.current?.abort();
    selectionRestoreAbortRef.current = null;
    selectionRestoreRequestIdRef.current += 1;
    setSelectionRestoreStatus("idle");
    setUnresolvedRestoreIds(new Set());
    setSelected(new Set(seed.domainIds));
    setSelectedDetails(new Map());
    setSelectedOnly(false);
    if (seed.open) setNameserverDialogOpen(true);
    navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
  }, [location.pathname, location.search, location.state, navigate, setSelected]);

  useEffect(() => {
    const loaded = missingDetailQueries.flatMap((query) => (query.data ? [query.data] : []));
    if (loaded.length === 0) return;
    setSelectedDetails((current) => {
      let changed = false;
      const next = new Map(current);
      for (const detail of loaded) {
        if (!selected.has(detail.id) || next.has(detail.id)) continue;
        next.set(detail.id, { ...detail, registryDomain: null });
        changed = true;
      }
      return changed ? next : current;
    });
  }, [missingDetailQueries, selected]);

  const facetsEnabled =
    Boolean(columnFilter) || (fallbackColumnFilterAvailable && fallbackFilterOpen);
  const facetFilters = useMemo(
    () => ({
      q: filters.q,
      provider: filters.provider,
      accountId: filters.accountId,
      accountDisplayStatus: filters.accountDisplayStatus,
      status: filters.status,
      expiry: filters.expiry,
      condition: filters.condition,
      match: filters.match,
      attention: filters.attention,
      bucket: filters.bucket,
    }),
    [filters],
  );
  const facetsQuery = useDomainFacets(facetFilters, {
    enabled: !settingsQuery.isPending && facetsEnabled,
  });
  const appliedConditionState = useMemo(() => readDomainFilterState(filters), [filters]);
  const activeConditionCount = appliedConditionState.conditions.length;
  const selectedColumnFilterCount = countSelectedColumnFilterValues(filters);
  const activeToolbarFilterCount = activeConditionCount + selectedColumnFilterCount;
  const conditionAccountValues = useMemo(() => {
    const values = appliedConditionState.conditions
      .filter((condition) => condition.field === "account")
      .map((condition) => condition.value);
    if (filterOpen) {
      for (const row of filterDraft.conditions) {
        if (row.field === "account") values.push(row.value);
      }
    }
    return values;
  }, [appliedConditionState, filterOpen, filterDraft]);
  const domainFilterPanelSpec = useMemo(
    () => createDomainFilterSpec(accounts, conditionAccountValues),
    [accounts, conditionAccountValues],
  );
  const domainFilterChipsSpec = useMemo(() => createDomainFilterSpec(accounts), [accounts]);
  const activeFilterAnchorRef = useMemo(
    () => ({
      get current() {
        return columnFilter ? (filterAnchorsRef.current[columnFilter] ?? null) : null;
      },
    }),
    [columnFilter],
  );

  const updateParams = useCallback(
    (
      values: Record<string, string | readonly string[] | undefined>,
      options: { preservePopovers?: boolean } = {},
    ) => {
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          for (const [key, value] of Object.entries(values)) {
            setDomainFilterParam(next, key, value);
          }
          return next;
        },
        { replace: true },
      );
      // Keep the current selection when search, filters or pagination change.
      // The bulk bar reports how many selected domains are outside the current result.
      if (!options.preservePopovers) {
        setColumnFilter(null);
        setFallbackFilterOpen(false);
        setDisplayOpen(false);
        setScopeOpen(false);
      }
    },
    [setParams],
  );

  const registerFilterAnchor = useCallback(
    (key: DomainColumnFilterKey, element: HTMLButtonElement | null) => {
      filterAnchorsRef.current[key] = element;
    },
    [],
  );

  function closeColumnFilter(key: DomainColumnFilterKey, reason?: PopoverDismissReason) {
    setColumnFilter(null);
    if (reason !== "outside" || isNarrow) {
      window.requestAnimationFrame(() => filterAnchorsRef.current[key]?.focus());
    }
  }

  function toggleColumnFilter(key: DomainColumnFilterKey) {
    setColumnFilter((current) => (current === key ? null : key));
    setFallbackFilterOpen(false);
    setDisplayOpen(false);
    setFilterOpen(false);
    setScopeOpen(false);
  }

  function closeFallbackFilter(reason?: PopoverDismissReason) {
    setFallbackFilterOpen(false);
    if (reason !== "outside" || isNarrow) {
      window.requestAnimationFrame(() => moreTriggerRef.current?.focus());
    }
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

  function requestMoreAction(action: "condition" | "column" | "display" | "bulk" | "status-help") {
    actionTriggerRef.current = moreTriggerRef.current;
    setMoreOpen(false);
    setPendingMoreAction(action);
  }

  function openConditionFilterFromToolbar(trigger: HTMLButtonElement | null) {
    actionTriggerRef.current = trigger ?? moreTriggerRef.current;
    setFilterDraft(createFilterConditionDraft(appliedConditionState, domainFilterPanelSpec));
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

  function toggleInlineConditionFilter() {
    if (filterOpen) {
      setFilterOpen(false);
      return;
    }
    openConditionFilterFromToolbar(conditionInlineTriggerRef.current);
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
    openDisplayPanelFromToolbar(displayInlineTriggerRef.current);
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

  function handleCardSortChange(nextSort: DomainSort, nextOrder: SortOrder) {
    updateParams({ sort: nextSort, order: nextOrder, page: "1" });
    setMoreOpen(false);
  }

  function handleCardDisplayModeChange(mode: CardDisplayMode) {
    setCardDisplayMode(mode);
    setMoreOpen(false);
  }

  function openConditionFilterFromChip(index: number) {
    const draft = createFilterConditionDraft(appliedConditionState, domainFilterPanelSpec);
    const target = draft.conditions[Math.min(index, draft.conditions.length - 1)];
    actionTriggerRef.current = moreTriggerRef.current;
    setFilterDraft(draft);
    setFilterFocusConditionId(target?.id ?? null);
    setFilterPanelVersion((value) => value + 1);
    setColumnFilter(null);
    setFallbackFilterOpen(false);
    setDisplayOpen(false);
    setScopeOpen(false);
    setFilterOpen(true);
  }

  function closeConditionFilterPanel(reason?: FilterConditionsPanelCloseReason) {
    setFilterOpen(false);
    if (reason !== "outside") {
      const trigger = actionTriggerRef.current ?? moreTriggerRef.current;
      window.requestAnimationFrame(() => trigger?.focus());
    }
  }

  function applyConditionFilterState(next: DomainFilterState) {
    updateParams(
      {
        ...domainFilterStateQueryValues(next),
        page: "1",
      },
      { preservePopovers: true },
    );
    closeConditionFilterPanel("close");
  }

  function clearConditionFilterFromPanel() {
    if (activeConditionCount > 0) {
      updateParams(
        {
          ...domainFilterStateQueryValues(EMPTY_DOMAIN_FILTER_STATE),
          page: "1",
        },
        { preservePopovers: true },
      );
    }
    setFilterDraft(createFilterConditionDraft(EMPTY_DOMAIN_FILTER_STATE, domainFilterPanelSpec));
    setFilterFocusConditionId(null);
  }

  function clearConditionFilterFromChips() {
    setFilterDraft(createFilterConditionDraft(EMPTY_DOMAIN_FILTER_STATE, domainFilterPanelSpec));
    if (activeConditionCount > 0) {
      updateParams(
        {
          ...domainFilterStateQueryValues(EMPTY_DOMAIN_FILTER_STATE),
          page: "1",
        },
        { preservePopovers: true },
      );
    }
    if (filterOpen) {
      setFilterFocusConditionId(null);
      setFilterPanelVersion((value) => value + 1);
    } else {
      window.requestAnimationFrame(() => moreTriggerRef.current?.focus());
    }
  }

  function removeConditionFilterAt(index: number) {
    const next = removeFilterConditionAt(appliedConditionState, index, domainFilterPanelSpec);
    updateParams(
      {
        ...domainFilterStateQueryValues(next),
        page: "1",
      },
      { preservePopovers: true },
    );
    if (filterOpen) {
      setFilterDraft(createFilterConditionDraft(next, domainFilterPanelSpec));
      setFilterFocusConditionId(null);
      setFilterPanelVersion((value) => value + 1);
      return;
    }
    pendingConditionChipFocusRef.current = index;
  }

  function clearAllFiltersAndSearch() {
    setFilterOpen(false);
    setFilterFocusConditionId(null);
    setFilterDraft(createFilterConditionDraft(EMPTY_DOMAIN_FILTER_STATE, DOMAIN_FILTER_SPEC));
    setColumnFilter(null);
    setFallbackFilterOpen(false);
    setDisplayOpen(false);
    setScopeOpen(false);
    setParams(new URLSearchParams({ page: "1", pageSize: String(pageSize) }), {
      replace: true,
    });
  }

  function columnFilterValues(key: DomainColumnFilterKey): string[] {
    switch (key) {
      case "status":
        return filters.status ?? [];
      case "accountStatus":
        return filters.accountDisplayStatus ?? [];
      case "provider":
        return filters.provider ?? [];
      case "account":
        return filters.accountId ?? [];
    }
  }

  function columnFilterOptionOrder(key: DomainColumnFilterKey): readonly string[] {
    switch (key) {
      case "status":
        return NORMALIZED_STATUSES;
      case "accountStatus":
        return DOMAIN_ACCOUNT_DISPLAY_STATUSES;
      case "provider":
        return PROVIDERS;
      case "account":
        return accounts.map((account) => account.id);
    }
  }

  function columnFilterChipLabels(key: DomainColumnFilterKey): string[] {
    switch (key) {
      case "provider":
        return (filters.provider ?? []).map((value) => PROVIDER_LABELS[value]);
      case "account":
        return (filters.accountId ?? []).map(
          (id) => accounts.find((account) => account.id === id)?.label ?? id,
        );
      case "accountStatus":
        return (filters.accountDisplayStatus ?? []).map(
          (value) => DOMAIN_ACCOUNT_STATUS_LABELS[value],
        );
      case "status":
        return (filters.status ?? []).map((value) => STATUS_LABELS[value]);
    }
  }

  function toggleColumnFilterValue(key: DomainColumnFilterKey, value: string) {
    const meta = getDomainColumnFilter(key);
    const next = toggleOrderedFilterValue(
      columnFilterValues(key),
      value,
      columnFilterOptionOrder(key),
    );
    updateParams({ [meta.param]: next, page: "1" }, { preservePopovers: true });
  }

  function setColumnFilterValues(key: DomainColumnFilterKey, values: readonly string[]) {
    const meta = getDomainColumnFilter(key);
    const next = normalizeOrderedFilterValues(values, columnFilterOptionOrder(key));
    updateParams({ [meta.param]: next, page: "1" }, { preservePopovers: true });
  }

  function clearColumnFilter(
    key: DomainColumnFilterKey,
    options: { preservePopovers?: boolean } = {},
  ) {
    const meta = getDomainColumnFilter(key);
    updateParams(
      { [meta.param]: undefined, page: "1" },
      { preservePopovers: options.preservePopovers },
    );
  }

  function clearAllColumnFilters() {
    updateParams(
      {
        provider: undefined,
        accountId: undefined,
        accountDisplayStatus: undefined,
        status: undefined,
        expiry: undefined,
        page: "1",
      },
      { preservePopovers: true },
    );
  }

  useEffect(() => {
    setSearch(filters.q ?? "");
  }, [filters.q]);

  useEffect(() => {
    if (search === (params.get("q") ?? "")) return;
    const timer = window.setTimeout(() => {
      updateParams({ q: search, page: "1" });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [search, params, updateParams]);

  useEffect(() => {
    if (selectedOnly && selected.size === 0) setSelectedOnly(false);
  }, [selectedOnly, selected.size]);

  useEffect(() => {
    if (prefs.visibleColumns.some((column) => column.sortKey === filters.sort)) return;
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete("sort");
        next.delete("order");
        next.set("page", "1");
        return next;
      },
      { replace: true },
    );
  }, [prefs.visibleColumns, filters.sort, setParams]);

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
        setFilterDraft(createFilterConditionDraft(appliedConditionState, domainFilterPanelSpec));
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
      } else if (action === "status-help") {
        setStatusHelpOpen(true);
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [appliedConditionState, bulkMode.open, domainFilterPanelSpec, moreOpen, pendingMoreAction]);

  useEffect(() => {
    const pendingIndex = pendingConditionChipFocusRef.current;
    if (pendingIndex === null) return;
    pendingConditionChipFocusRef.current = null;
    const remaining = appliedConditionState.conditions.length;
    if (remaining > 0) {
      const chips = conditionChipsRowRef.current?.querySelectorAll<HTMLElement>(
        ".filter-condition-chip .chip-edit",
      );
      const targetIndex = Math.min(pendingIndex, remaining - 1);
      chips?.[targetIndex]?.focus();
    } else {
      moreTriggerRef.current?.focus();
    }
  }, [appliedConditionState]);

  function openDrawer(id: string) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.set("domain", id);
        return next;
      },
      { replace: true },
    );
  }

  function closeDrawer() {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete("domain");
        return next;
      },
      { replace: true },
    );
  }

  function retrySelectionRestore() {
    setSelectionRestoreStatus("loading");
    setSelectionRestoreRetryNonce((value) => value + 1);
  }

  function retrySelectedDetails() {
    if (restoreFailed) {
      retrySelectionRestore();
      return;
    }
    void Promise.all(missingDetailQueries.map((query) => query.refetch()));
  }

  function openWhoisQuery() {
    if (selected.size > MAX_WHOIS_BATCH) return;
    const names = [...selected]
      .map((id) => selectedDetails.get(id)?.name)
      .filter((name): name is string => Boolean(name));
    navigate(names.length > 0 ? `/whois?domains=${encodeURIComponent(names.join(","))}` : "/whois");
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: 筛选签名变化时中止在途选择请求并重置忙态
  useEffect(() => {
    selectionAbortRef.current?.abort();
    selectionAbortRef.current = null;
    selectionRequestIdRef.current += 1;
    selectionBusyRef.current = false;
    setSelectionBusy(false);
    setSelectionError(null);
  }, [selectionFilterSignature]);

  function toggleSelect(domain: DomainListItem) {
    if (selectionBusyRef.current) return;
    const adding = !selected.has(domain.id);
    setSelected((current) => {
      const next = new Set(current);
      if (adding) next.add(domain.id);
      else next.delete(domain.id);
      return next;
    });
    setSelectedDetails((current) => {
      const next = new Map(current);
      if (adding) next.set(domain.id, domain);
      else next.delete(domain.id);
      return next;
    });
  }

  function togglePage() {
    if (selectionBusyRef.current) return;
    const eligible = pageItems;
    const allSelected = eligible.length > 0 && eligible.every((domain) => selected.has(domain.id));
    setSelected((current) => {
      const next = new Set(current);
      if (allSelected) {
        eligible.forEach((domain) => {
          next.delete(domain.id);
        });
      } else {
        eligible.forEach((domain) => {
          next.add(domain.id);
        });
      }
      return next;
    });
    setSelectedDetails((current) => {
      const next = new Map(current);
      if (allSelected) {
        eligible.forEach((domain) => {
          next.delete(domain.id);
        });
      } else {
        eligible.forEach((domain) => {
          next.set(domain.id, domain);
        });
      }
      return next;
    });
  }

  function invertPageSelection() {
    if (selectionBusyRef.current) return;
    const eligible = pageItems;
    if (eligible.length === 0) return;
    const ids = eligible.map((domain) => domain.id);
    setSelected((current) => invertSelectionIds(current, ids));
    setSelectedDetails((current) => {
      const next = new Map(current);
      for (const domain of eligible) {
        if (next.has(domain.id)) next.delete(domain.id);
        else next.set(domain.id, domain);
      }
      return next;
    });
  }

  type FilteredSelectionAction = "toggle" | "invert" | "only";

  async function runFilteredSelection(action: FilteredSelectionAction) {
    if (selectionBusyRef.current) return;
    const querySnapshot = selectionFilterQuery;
    const signatureSnapshot = selectionFilterSignature;
    const requestId = ++selectionRequestIdRef.current;
    selectionAbortRef.current?.abort();
    const controller = new AbortController();
    selectionAbortRef.current = controller;
    selectionBusyRef.current = true;
    setSelectionBusy(true);
    setSelectionError(null);
    try {
      const result = await getDomainSelection(querySnapshot, controller.signal);
      if (
        requestId !== selectionRequestIdRef.current ||
        signatureSnapshot !== selectionFilterSignatureRef.current
      ) {
        return;
      }
      const filteredIds = result.items.map((item) => item.id);
      setSelected((current) => {
        if (action === "toggle") return toggleSelectionIds(current, filteredIds);
        if (action === "invert") return invertSelectionIds(current, filteredIds);
        return replaceSelectionIds(filteredIds);
      });
      setSelectedDetails((current) => {
        const next = action === "only" ? new Map<string, DomainListItem>() : new Map(current);
        for (const item of result.items) next.set(item.id, item);
        return next;
      });
    } catch (error) {
      if (controller.signal.aborted || requestId !== selectionRequestIdRef.current) return;
      if (error instanceof DOMException && error.name === "AbortError") return;
      setSelectionError("读取当前筛选结果失败，请重试");
      notify(
        "bad",
        "读取当前筛选结果失败",
        error instanceof Error ? error.message : "请稍后重试。",
      );
    } finally {
      if (requestId === selectionRequestIdRef.current) {
        selectionBusyRef.current = false;
        setSelectionBusy(false);
        if (selectionAbortRef.current === controller) selectionAbortRef.current = null;
      }
    }
  }

  function toggleFilteredSelection() {
    void runFilteredSelection("toggle");
  }

  function invertFilteredSelection() {
    void runFilteredSelection("invert");
  }

  function selectOnlyFiltered() {
    void runFilteredSelection("only");
  }

  function applyPastedDomains(
    domains: DomainSummary[],
    { replaceExisting }: { replaceExisting: boolean },
  ) {
    if (selectionBusyRef.current) return;
    setSelected((current) => {
      const next = replaceExisting ? new Set<string>() : new Set(current);
      for (const domain of domains) next.add(domain.id);
      return next;
    });
    setSelectedDetails((current) => {
      const next = replaceExisting ? new Map<string, DomainListItem>() : new Map(current);
      for (const domain of domains) {
        next.set(domain.id, { ...domain, registryDomain: null });
      }
      return next;
    });
    setSelectedOnly(true);
    // 清单始终全库匹配；进入仅看已选时清掉分类/搜索/筛选并切到“全部域名”，
    // 保证命中并勾选的域名全部可见，不被当前视图隐藏。
    updateParams({
      bucket: "all",
      q: undefined,
      provider: undefined,
      accountId: undefined,
      accountDisplayStatus: undefined,
      status: undefined,
      expiry: undefined,
      attention: undefined,
      page: "1",
    });
  }

  function clearSelection() {
    if (selectionBusyRef.current) return;
    selectionRestoreAbortRef.current?.abort();
    selectionRestoreAbortRef.current = null;
    selectionRestoreRequestIdRef.current += 1;
    setSelectionRestoreStatus("idle");
    setUnresolvedRestoreIds(new Set());
    setSelected(new Set());
    setSelectedDetails(new Map());
    setSelectedOnly(false);
    setSelectionError(null);
    bulkMode.resetAfterEmpty();
  }

  function copyDomain(domain: DomainSummary) {
    void copyText(domain.name).then((copied) => {
      if (copied) notify("ok", "已复制", domain.name);
      else notify("bad", "复制失败", "请手动选择文本复制。");
    });
  }

  function buildDomainActions(domain: DomainListItem): RowContextMenuEntry[] {
    const selectedDomain = selected.has(domain.id);
    const websiteUrl = domainWebsiteUrl(domain.name);
    return [
      {
        kind: "item",
        id: "copy",
        label: "复制域名",
        icon: "copy",
        onSelect: () => copyDomain(domain),
      },
      websiteUrl
        ? {
            kind: "item",
            id: "website",
            label: "打开网站",
            icon: "externalLink",
            href: websiteUrl,
            external: true,
          }
        : {
            kind: "item",
            id: "website",
            label: "打开网站",
            icon: "externalLink",
            disabled: true,
            disabledReason: "域名格式无效",
          },
      {
        kind: "item",
        id: "edit",
        label: "编辑名称服务器",
        icon: "pencil",
        onSelect: () => openDrawer(domain.id),
      },
      {
        kind: "item",
        id: "registry",
        label: "注册局查询",
        icon: "search",
        onSelect: () => navigate(`/whois?domain=${encodeURIComponent(domain.name)}`),
      },
      {
        kind: "item",
        id: "select",
        label: selectedDomain ? "取消勾选此域名" : "勾选此域名",
        icon: selectedDomain ? "checkSquare" : "square",
        onSelect: () => toggleSelect(domain),
      },
    ];
  }

  function openExportDialog(format: DomainExportFormat, scope?: "filtered" | "selected") {
    const requested = scope ?? (selectedOnly && selected.size > 0 ? "selected" : "filtered");
    setExportFormat(format);
    setExportScope(requested === "selected" && selected.size === 0 ? "filtered" : requested);
    setExportOpen(true);
  }

  function openAccountConfig(accountId: string | null = null) {
    setAccountConfigFocusId(accountId);
    setAccountConfigOpen(true);
  }

  function closeAccountConfig() {
    setAccountConfigOpen(false);
    setAccountConfigFocusId(null);
  }

  function handleAccountConfigImported() {
    invalidateAccountConfigQueries(queryClient);
  }

  function exportFilteredFromPopover() {
    setColumnFilter(null);
    setFallbackFilterOpen(false);
    openExportDialog("xlsx", "filtered");
  }

  function domainColumnSortKey(key: DomainColumnFilterKey): "status" | "provider" | null {
    switch (key) {
      case "status":
        return "status";
      case "provider":
        return "provider";
      default:
        return null;
    }
  }

  function domainColumnSortOrder(key: DomainColumnFilterKey): SortOrder | null {
    const sortKey = domainColumnSortKey(key);
    return sortKey && filters.sort === sortKey ? filters.order : null;
  }

  function sortDomainColumnFromPopover(key: DomainColumnFilterKey, order: SortOrder) {
    const sortKey = domainColumnSortKey(key);
    if (!sortKey) return;
    updateParams({ sort: sortKey, order, page: "1" }, { preservePopovers: true });
  }

  function exportColumnCounts(payload: FilterCountsExportPayload) {
    try {
      const result = downloadFilterCountsCsv({ source: "domains", ...payload });
      notify(
        "ok",
        `已导出「${payload.fieldLabel}」计数 CSV（${result.rowCount} 行）`,
        result.filename,
      );
    } catch (error) {
      notify("bad", "导出计数失败", error instanceof Error ? error.message : "请稍后重试。");
    }
  }

  async function doExport() {
    if (exportScope === "selected" && selected.size === 0) return;
    try {
      const result = await exportMutation.mutateAsync({
        ...filters,
        format: exportFormat,
        scope: exportScope,
        ids: exportScope === "selected" ? [...selected].join(",") : undefined,
      });
      setExportOpen(false);
      notify(
        "ok",
        `已导出 ${exportScope === "selected" ? selected.size : (query.data?.total ?? 0)} 个域名（${EXPORT_FORMAT_LABELS[exportFormat]}）`,
        result.filename,
      );
    } catch (error) {
      notify("bad", "导出失败", error instanceof Error ? error.message : "请稍后重试。");
    }
  }

  async function exportSelectedNow(format: DomainExportFormat = "xlsx") {
    if (selected.size === 0) return;
    try {
      const result = await exportMutation.mutateAsync({
        format,
        scope: "selected",
        ids: [...selected].join(","),
      });
      notify(
        "ok",
        `已导出 ${selected.size} 个已选域名（${EXPORT_FORMAT_LABELS[format]}）`,
        result.filename,
      );
    } catch (error) {
      notify("bad", "导出失败", error instanceof Error ? error.message : "请稍后重试。");
    }
  }

  const items = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  const pageSize = filters.pageSize;
  const registryReferenceCandidate = useMemo(
    () => deriveRegistryReferenceCandidate(filters.q),
    [filters.q],
  );
  const showRegistryReference =
    Boolean(registryReferenceCandidate) &&
    !selectedOnly &&
    !settingsQuery.isPending &&
    query.isSuccess &&
    !query.isFetching &&
    !query.isPlaceholderData &&
    query.data !== undefined &&
    query.data.total === 0 &&
    query.data.items.length === 0;
  const selectedItems = useMemo(
    () => [...selectedDetails.values()].filter((domain) => selected.has(domain.id)),
    [selectedDetails, selected],
  );
  const selectionSummary = useMemo(() => {
    const inFilter = selectedItems.filter((domain) =>
      matchesDomainClientFilters(domain, filters, ignoreAuthFailedAccounts),
    ).length;
    const selectionTotal = selected.size;
    const outside = Math.max(0, selectionTotal - inFilter);
    return {
      total: selectionTotal,
      inFilter,
      outside,
      allFilteredSelected: total > 0 && inFilter === total,
    };
  }, [selectedItems, selected.size, filters, ignoreAuthFailedAccounts, total]);
  const selectedViewItems = useMemo(() => {
    if (!selectedOnly) return [];
    return selectedItems
      .filter((domain) => matchesDomainClientFilters(domain, filters, ignoreAuthFailedAccounts))
      .sort((left, right) => compareDomainSummaries(left, right, filters.sort, filters.order));
  }, [selectedOnly, selectedItems, filters, ignoreAuthFailedAccounts]);
  const viewTotal = selectedOnly ? selectedViewItems.length : total;
  const toolbarCountText = selectedOnly
    ? `仅看已选 · ${viewTotal.toLocaleString("zh-CN")} 个`
    : `共 ${total.toLocaleString("zh-CN")} 个域名`;
  const totalPages = Math.max(1, Math.ceil(viewTotal / pageSize));
  const page = Math.min(filters.page, totalPages);
  const start = (page - 1) * pageSize;
  const pageItems = selectedOnly ? selectedViewItems.slice(start, start + pageSize) : items;
  const selectedOnPage = pageItems.filter((domain) => selected.has(domain.id)).length;
  const allPageSelected = pageItems.length > 0 && selectedOnPage === pageItems.length;

  useEffect(() => {
    if (query.isSuccess && filters.page > totalPages) updateParams({ page: String(totalPages) });
  }, [filters.page, query.isSuccess, totalPages, updateParams]);
  const hasFilters = Boolean(
    hasSearchTerm ||
      hasActiveColumnFilters(filters) ||
      activeConditionCount > 0 ||
      filters.attention ||
      (filters.bucket !== undefined && filters.bucket !== defaultBucket),
  );
  const filterSignature = useMemo(
    () =>
      JSON.stringify({
        q: filters.q ?? "",
        provider: filters.provider ?? [],
        accountId: filters.accountId ?? [],
        accountDisplayStatus: filters.accountDisplayStatus ?? [],
        status: filters.status ?? [],
        expiry: filters.expiry ?? [],
        condition: filters.condition ?? [],
        match: filters.match ?? "",
        attention: filters.attention ?? "",
        bucket: effectiveBucket,
      }),
    [filters, effectiveBucket],
  );
  const lastSeenFilterSignature = useRef(filterSignature);
  const pendingFilterSignature = useRef<string | null>(null);
  const immediateFilterPanelOpen =
    Boolean(columnFilter) || (fallbackColumnFilterAvailable && fallbackFilterOpen);

  useEffect(() => {
    if (settingsQuery.isPending || query.isPending || query.isPlaceholderData) return;
    const pendingIds = pendingRegistrySnapshotDomainIds(pageItems);
    if (pendingIds.length === 0) return;
    const requestKey = `${JSON.stringify(filters)}::${pendingIds.join("|")}`;
    if (registryRequestKeysRef.current.has(requestKey)) return;
    registryRequestKeysRef.current.add(requestKey);
    const targetKey = ["domains", filters] as const;
    void resolveRegistrySnapshots
      .mutateAsync(pendingIds)
      .then((response) => {
        queryClient.setQueryData<DomainListResponse>(targetKey, (current) => {
          if (!current) return current;
          const merged = mergeRegistrySnapshotResults(current.items, response);
          return merged === current.items ? current : { ...current, items: merged };
        });
        setSelectedDetails((current) => {
          let changed = false;
          const next = new Map(current);
          for (const item of response.items) {
            if (!item.registryDomain) continue;
            const existing = next.get(item.domainId);
            if (!existing) continue;
            next.set(item.domainId, {
              ...existing,
              registryDomain: item.registryDomain,
            });
            changed = true;
          }
          return changed ? next : current;
        });
      })
      .catch(() => {
        // 补齐失败不阻断列表；保留现有 API 值、`—` 或旧缓存，下次加载重新尝试。
      });
  }, [
    filters,
    pageItems,
    query.isPending,
    query.isPlaceholderData,
    queryClient,
    resolveRegistrySnapshots,
    settingsQuery.isPending,
  ]);
  useEffect(() => {
    if (lastSeenFilterSignature.current !== filterSignature) {
      lastSeenFilterSignature.current = filterSignature;
      pendingFilterSignature.current = filterSignature;
    }
    // 列头/窄屏分组筛选逐项即时生效，面板保持打开；结果计数与 chips 已直接反馈，
    // 不在面板打开期间叠加“筛选出 N 个域名”toast，避免遮挡窄屏气泡正文/底栏。
    if (immediateFilterPanelOpen) {
      pendingFilterSignature.current = null;
      dismiss(FILTER_TOAST_KEY);
      return;
    }
    if (pendingFilterSignature.current !== filterSignature) return;
    if (!hasFilters) {
      pendingFilterSignature.current = null;
      dismiss(FILTER_TOAST_KEY);
      return;
    }
    const resultReady =
      selectedOnly || (query.isSuccess && !query.isFetching && !query.isPlaceholderData);
    if (!resultReady) return;
    pendingFilterSignature.current = null;
    const filteredCount = selectedOnly ? selectedViewItems.length : (query.data?.total ?? 0);
    if (filteredCount === 0) {
      notify("info", "筛选出 0 个域名", "当前筛选条件没有匹配的域名。", {
        key: FILTER_TOAST_KEY,
      });
      return;
    }
    notify("info", `筛选出 ${filteredCount.toLocaleString("zh-CN")} 个域名`, undefined, {
      key: FILTER_TOAST_KEY,
    });
  }, [
    filterSignature,
    hasFilters,
    selectedOnly,
    selectedViewItems.length,
    query.isSuccess,
    query.isFetching,
    query.isPlaceholderData,
    query.data?.total,
    immediateFilterPanelOpen,
    dismiss,
    notify,
  ]);
  const bucketExcludesAuthFailed =
    effectiveBucket === "active" || (effectiveBucket === "stopped" && ignoreAuthFailedAccounts);
  const bucketConflictAccount =
    Boolean(filters.accountDisplayStatus?.includes("auth_failed")) && bucketExcludesAuthFailed;
  const suggestedBucket = bucketConflictAccount ? "account_blocked" : null;
  const scopedAccountId = filters.accountId?.length === 1 ? filters.accountId[0] : undefined;
  const accountScoped = Boolean(scopedAccountId);
  const scopedAccount = scopedAccountId
    ? accounts.find((account) => account.id === scopedAccountId)
    : undefined;
  const activeDomainId = params.get("domain");
  const bucketCounts = statsQuery.data?.buckets;
  const bucketCount = (value: DomainBucketFilter): number | undefined => {
    if (!bucketCounts) return undefined;
    if (value === "all") return bucketCounts.total;
    if (value === "account_blocked") return bucketCounts.accountBlocked;
    if (value === "active") return bucketCounts.active;
    return bucketCounts.stopped;
  };

  const filterValueCounts: Record<DomainColumnFilterKey, number> = {
    status: filters.status?.length ?? 0,
    accountStatus: filters.accountDisplayStatus?.length ?? 0,
    provider: filters.provider?.length ?? 0,
    account: filters.accountId?.length ?? 0,
  };
  const expiryChipSummary = filters.expiry?.length
    ? summarizeFilterValues(filters.expiry.map(expiryLabel))
    : null;

  function facetCounts(facetKey: DomainFacetKey): Map<string, number> {
    const entries = facetsQuery.data?.[facetKey] ?? [];
    return new Map(entries.map((entry) => [entry.value, entry.count]));
  }

  function buildColumnFilterOptions(key: DomainColumnFilterKey): ColumnFilterOption[] {
    const meta = getDomainColumnFilter(key);
    const counts = facetCounts(meta.facetKey);
    const selected = columnFilterValues(key);
    const selectedSet = new Set(selected);
    const hasCounts = Boolean(facetsQuery.data);
    const visible = (id: string) => selectedSet.has(id) || !hasCounts || (counts.get(id) ?? 0) > 0;

    if (key === "account") {
      const labels = new Map<string, string>();
      for (const account of accounts) labels.set(account.id, account.label);
      for (const entry of facetsQuery.data?.accountId ?? []) {
        if (!labels.has(entry.value)) labels.set(entry.value, entry.value);
      }
      for (const id of selected) {
        if (!labels.has(id)) labels.set(id, id);
      }
      return [...labels.entries()]
        .filter(([id]) => visible(id))
        .map(([id, label]) => ({ id, label, count: counts.get(id) }));
    }

    let entries: ReadonlyArray<readonly [string, string]> = [];
    if (key === "status") {
      entries = NORMALIZED_STATUSES.map((value) => [value, STATUS_LABELS[value]] as const);
    } else if (key === "accountStatus") {
      entries = DOMAIN_ACCOUNT_DISPLAY_STATUSES.map(
        (value) => [value, DOMAIN_ACCOUNT_STATUS_LABELS[value]] as const,
      );
    } else if (key === "provider") {
      entries = PROVIDERS.map((value) => [value, PROVIDER_LABELS[value]] as const);
    }
    return entries
      .filter(([id]) => visible(id))
      .map(([id, label]) => ({ id, label, count: counts.get(id) }));
  }

  function columnFilterState(key: DomainColumnFilterKey): {
    loading: boolean;
    error: string | null;
    onRetry?: () => void;
  } {
    let loading = facetsQuery.isPending;
    let error: string | null = facetsQuery.isError ? "无法加载出现次数，请重试。" : null;
    let onRetry: (() => void) | undefined = facetsQuery.isError
      ? () => void facetsQuery.refetch()
      : undefined;
    if (key === "account") {
      if (accountsQuery.isPending) loading = true;
      if (accountsQuery.isError) {
        error = "无法加载账号列表，请重试。";
        onRetry = () => void accountsQuery.refetch();
      }
    }
    return { loading, error, onRetry };
  }

  const activeColumnFilterMeta = columnFilter ? getDomainColumnFilter(columnFilter) : null;
  const activeColumnFilterState = columnFilter ? columnFilterState(columnFilter) : null;
  const columnFilterGroups: FilterGroupTab[] = DOMAIN_COLUMN_FILTERS.map((meta) => {
    const state = columnFilterState(meta.key);
    return {
      key: meta.key,
      label: meta.columnLabel,
      options: buildColumnFilterOptions(meta.key),
      selected: columnFilterValues(meta.key),
      onToggle: (id: string) => toggleColumnFilterValue(meta.key, id),
      onSelectionChange: (ids: readonly string[]) => setColumnFilterValues(meta.key, ids),
      loading: state.loading,
      error: state.error,
      onRetry: state.onRetry,
      sortable: Boolean(domainColumnSortKey(meta.key)),
      sortOrder: domainColumnSortOrder(meta.key),
      onSortChange: (order: SortOrder) => sortDomainColumnFromPopover(meta.key, order),
    };
  });

  const whoisQueryOverLimit = selected.size > MAX_WHOIS_BATCH;
  const whoisQueryLimitReason = `一次最多查询 ${MAX_WHOIS_BATCH} 个域名，请缩小选择范围`;
  const bulkSubParts = [
    restorePending ? "正在恢复上次选择…" : null,
    restoreFailed ? "恢复已选域名失败，请重试" : null,
    selectionRestoreStatus === "idle" && (hasFilters || selectionSummary.outside > 0)
      ? `当前筛选内 ${selectionSummary.inFilter} 个 · 筛选外 ${selectionSummary.outside} 个`
      : null,
    selectionBusy ? "正在读取当前筛选结果…" : null,
    selectionError,
  ].filter((part): part is string => Boolean(part));

  function toggleSelectedOnlyView() {
    if (selectionRestoreStatus !== "idle") return;
    if (selectedOnly) {
      setSelectedOnly(false);
    } else {
      setSelectedOnly(true);
      updateParams({ page: "1" });
    }
  }

  const bulkMobileActions: BulkActionMenuItem[] = [
    ...(restoreFailed
      ? [
          {
            id: "retry-restore",
            label: "重试",
            icon: "refresh" as const,
            description: "重试校验已选域名",
            onSelect: retrySelectionRestore,
          },
        ]
      : []),
    {
      id: "toggle-selected-only",
      label: selectedOnly ? "退出已选视图" : "仅看已选",
      icon: selectedOnly ? "x" : "eye",
      disabled: selectionRestoreStatus !== "idle",
      disabledReason: restoreActionReason,
      onSelect: toggleSelectedOnlyView,
    },
    {
      id: "clear-selection",
      label: "清除选择",
      icon: "x",
      disabled: selectionBusy,
      disabledReason: selectionBusy ? "正在读取当前筛选结果…" : null,
      onSelect: clearSelection,
    },
    {
      id: "whois-query",
      label: `注册局查询（${selected.size}）`,
      icon: "search",
      disabled: Boolean(restoreActionReason || whoisQueryOverLimit),
      disabledReason: restoreActionReason ?? (whoisQueryOverLimit ? whoisQueryLimitReason : null),
      onSelect: () => openWhoisQuery(),
    },
    {
      id: "change-nameservers",
      label: "变更名称服务器",
      icon: "network",
      description:
        selectionRestoreStatus === "idle" && selected.size > MAX_NAMESERVER_SELECTION
          ? `已选超过 ${MAX_NAMESERVER_SELECTION} 个域名，可打开弹窗查看阻断原因`
          : undefined,
      disabled: selectionRestoreStatus !== "idle",
      disabledReason: restoreActionReason,
      onSelect: () => setNameserverDialogOpen(true),
    },
    {
      id: "export-selected-xlsx",
      label: exportMutation.isPending ? "正在导出…" : "导出已选 XLSX",
      icon: "fileDown",
      description: "Excel 工作簿（默认）",
      disabled: exportMutation.isPending,
      disabledReason: exportMutation.isPending ? "正在导出…" : null,
      onSelect: () => void exportSelectedNow("xlsx"),
    },
    {
      id: "export-selected-csv",
      label: "导出已选 CSV",
      icon: "fileDown",
      description: "UTF-8 BOM，兼容表格工具",
      disabled: exportMutation.isPending,
      disabledReason: exportMutation.isPending ? "正在导出…" : null,
      onSelect: () => void exportSelectedNow("csv"),
    },
  ];

  const guideDisabledReason = bulkGuideDisabledReason("域名");
  const bulkGuideMobileActions: BulkActionMenuItem[] = [
    {
      id: "whois-query",
      label: "注册局查询（0）",
      icon: "search",
      disabled: true,
      disabledReason: guideDisabledReason,
      onSelect: () => {},
    },
    {
      id: "change-nameservers",
      label: "变更名称服务器",
      icon: "network",
      disabled: true,
      disabledReason: guideDisabledReason,
      onSelect: () => {},
    },
    {
      id: "export-selected-xlsx",
      label: "导出已选 XLSX",
      icon: "fileDown",
      description: "Excel 工作簿（默认）",
      disabled: true,
      disabledReason: guideDisabledReason,
      onSelect: () => {},
    },
    {
      id: "export-selected-csv",
      label: "导出已选 CSV",
      icon: "fileDown",
      description: "UTF-8 BOM，兼容表格工具",
      disabled: true,
      disabledReason: guideDisabledReason,
      onSelect: () => {},
    },
  ];
  const bulkGuideDesktopActions = (
    <>
      <ActionLimitButton
        className="btn btn-secondary btn-sm"
        type="button"
        limitReason={guideDisabledReason}
        title={guideDisabledReason}
        onClick={() => {}}
      >
        <Icon name="search" size={13} /> 注册局查询（0）
      </ActionLimitButton>
      <button
        className="btn btn-primary btn-sm"
        type="button"
        disabled
        title={guideDisabledReason}
        onClick={() => {}}
      >
        <Icon name="network" size={13} /> 变更名称服务器
      </button>
      <SplitButton
        buttonClassName="btn-secondary btn-sm"
        menuPlacement="top"
        label="导出已选 XLSX"
        icon="fileDown"
        menuLabel="选择导出已选格式"
        menuTitle={guideDisabledReason}
        primaryTitle={guideDisabledReason}
        disabled
        onPrimary={() => {}}
        items={[
          {
            id: "export-selected-xlsx",
            label: "导出已选 XLSX",
            description: "Excel 工作簿（默认）",
            badge: "默认",
            onSelect: () => {},
          },
          {
            id: "export-selected-csv",
            label: "导出已选 CSV",
            description: "UTF-8 BOM，兼容表格工具",
            onSelect: () => {},
          },
        ]}
      />
    </>
  );
  const guideListState: BulkGuideListState = query.isPending
    ? "loading"
    : query.isError && items.length === 0
      ? "error"
      : pageItems.length === 0
        ? "empty"
        : "ready";
  const guideSubText = bulkGuideSubText({
    state: guideListState,
    objectNoun: "域名",
    cardView,
  });

  const bulkBar = bulkMode.batchActive ? (
    <BulkActionBar
      id={bulkBarId}
      dockRef={bulkMode.dockRef}
      ariaLabel="批量操作"
      countText={`已选 ${selected.size} 个域名`}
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
          {restoreFailed ? (
            <button
              className="btn btn-secondary btn-sm"
              type="button"
              onClick={retrySelectionRestore}
            >
              重试
            </button>
          ) : null}
          <button
            className="btn btn-secondary btn-sm"
            type="button"
            aria-pressed={selectedOnly}
            disabled={selectionRestoreStatus !== "idle"}
            title={restoreActionReason ?? undefined}
            onClick={toggleSelectedOnlyView}
          >
            <Icon name={selectedOnly ? "x" : "eye"} size={12} />{" "}
            {selectedOnly ? "退出已选视图" : "仅看已选"}
          </button>
          <button
            className="btn btn-secondary btn-sm"
            type="button"
            disabled={selectionBusy}
            onClick={clearSelection}
          >
            <Icon name="x" size={12} /> 清除选择
          </button>
          <ActionLimitButton
            className="btn btn-secondary btn-sm"
            type="button"
            limitReason={
              restoreActionReason ?? (whoisQueryOverLimit ? whoisQueryLimitReason : undefined)
            }
            title={`为已选 ${selected.size} 个域名打开注册局查询`}
            onClick={() => openWhoisQuery()}
          >
            <Icon name="search" size={13} /> 注册局查询（{selected.size}）
          </ActionLimitButton>
          <button
            className="btn btn-primary btn-sm"
            type="button"
            aria-haspopup="dialog"
            disabled={selectionRestoreStatus !== "idle"}
            title={
              restoreActionReason ??
              (selected.size > MAX_NAMESERVER_SELECTION
                ? `已选超过 ${MAX_NAMESERVER_SELECTION} 个域名，可打开弹窗查看阻断原因`
                : `为已选 ${selected.size} 个域名批量变更名称服务器`)
            }
            onClick={() => setNameserverDialogOpen(true)}
          >
            <Icon name="network" size={13} /> 变更名称服务器
          </button>
          <SplitButton
            buttonClassName="btn-secondary btn-sm"
            menuPlacement="top"
            label={exportMutation.isPending ? "正在导出…" : "导出已选 XLSX"}
            icon="fileDown"
            menuLabel="选择导出已选格式"
            primaryTitle="导出全部已勾选域名，不受当前搜索、筛选或仅看已选视图影响"
            disabled={exportMutation.isPending}
            onPrimary={() => void exportSelectedNow("xlsx")}
            items={[
              {
                id: "export-selected-xlsx",
                label: "导出已选 XLSX",
                description: "Excel 工作簿（默认）",
                badge: "默认",
                onSelect: () => void exportSelectedNow("xlsx"),
              },
              {
                id: "export-selected-csv",
                label: "导出已选 CSV",
                description: "UTF-8 BOM，兼容表格工具",
                onSelect: () => void exportSelectedNow("csv"),
              },
            ]}
          />
        </>
      }
    />
  ) : null;

  const tableShown = selectedOnly
    ? viewTotal > 0
    : !query.isPending && !query.isError && items.length > 0;
  const fitUnavailableReason = cardView
    ? "当前为卡片视图，切换到表格视图后可用"
    : query.isPending || query.isPlaceholderData
      ? "正在读取域名，加载完成后可用"
      : !tableShown
        ? "当前没有可调整列宽的表格数据"
        : null;
  // 表格改为独立滚动视口（表头在滚动区内吸顶），不再启用页面级吸顶表头。
  const { stickyDockRef, tableScrollRef, setTableScrollElement } = useStickyTableHead(false);

  const tableCard = (
    <div className="domains-table-region">
      <div
        className="table-card domains-table-card table-viewport-card"
        data-bulk-mode={bulkMode.batchActive ? "true" : "false"}
      >
        <div className="table-scroll-frame">
          <DomainTable
            items={pageItems}
            selected={selected}
            activeId={activeDomainId}
            prefs={prefs}
            sort={filters.sort}
            order={filters.order}
            selectAllLabel={
              allPageSelected
                ? `取消本页已选 ${pageItems.length} 个域名`
                : `选择本页全部 ${pageItems.length} 个域名`
            }
            onSort={(sort) =>
              updateParams({
                sort,
                order: filters.sort === sort && filters.order === "asc" ? "desc" : "asc",
                page: "1",
              })
            }
            onOpen={openDrawer}
            onToggleSelect={toggleSelect}
            onTogglePage={togglePage}
            onCopy={copyDomain}
            viewMode={viewMode}
            cardDisplayMode={cardDisplayMode}
            rowActions={buildDomainActions}
            activeFilterColumn={columnFilter}
            filterValueCounts={filterValueCounts}
            onToggleFilter={toggleColumnFilter}
            onFilterButtonRef={registerFilterAnchor}
            scrollRef={setTableScrollElement}
            tableRef={tableRef}
            onAutoFitColumn={(key) => fit.fitColumn(key)}
          />
          {viewMode === "table" ? (
            <TableOverlayScrollbars
              targetRef={tableScrollRef}
              horizontalLabel="横向滚动域名列表"
              verticalLabel="纵向滚动域名列表"
            />
          ) : null}
        </div>
        {bulkBar}
        <TableFooter
          className="domains-table-footer"
          footerRef={setStickyFooterElement}
          summary={
            <>
              第 {viewTotal === 0 ? 0 : start + 1}–{Math.min(start + pageSize, viewTotal)} 条，共{" "}
              {viewTotal.toLocaleString("zh-CN")} 个{selectedOnly ? "已选域名" : "域名"}
            </>
          }
          pageSize={{
            value: pageSize,
            options: LIST_PAGE_SIZE_OPTIONS,
            onChange: (size) => updateParams({ pageSize: String(size), page: "1" }),
          }}
          pagination={
            <TablePagination
              page={page}
              totalPages={totalPages}
              label="分页"
              onPageChange={(next) => updateParams({ page: String(next) })}
            />
          }
        />
      </div>
      {columnFilter && activeColumnFilterMeta && activeColumnFilterState ? (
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
          entityNoun="域名"
          resize={COLUMN_FILTER_RESIZE}
          notice={
            hasOverlappingConditionForColumn(filters, columnFilter)
              ? columnConditionOverlapNote(activeColumnFilterMeta.columnLabel)
              : undefined
          }
          loading={activeColumnFilterState.loading}
          error={activeColumnFilterState.error}
          onRetry={activeColumnFilterState.onRetry}
          sortable={Boolean(domainColumnSortKey(columnFilter))}
          sortOrder={domainColumnSortOrder(columnFilter)}
          onSortChange={(order) => sortDomainColumnFromPopover(columnFilter, order)}
        />
      ) : null}
    </div>
  );

  const domainMoreHasSections = cardView || !showInlineViewSwitch;
  const domainMoreItems: ToolbarMoreSheetItem[] = [
    ...(showInlineToolbarActions
      ? []
      : [
          {
            id: "condition-filter",
            label: "条件筛选",
            icon: "filter" as const,
            description: "按字段、操作符和值组合筛选域名，与列筛选同时生效",
            badge: activeConditionCount,
            ariaLabel:
              activeConditionCount > 0
                ? `条件筛选，${activeConditionCount} 条条件已生效`
                : undefined,
            onSelect: () => requestMoreAction("condition"),
          },
        ]),
    ...(fallbackColumnFilterAvailable
      ? [
          {
            id: "column-filter",
            label: "列筛选",
            icon: "filter" as const,
            description: "按域名状态、账号状态、注册商、账号快速筛选",
            badge: selectedColumnFilterCount,
            ariaLabel:
              selectedColumnFilterCount > 0
                ? `列筛选，已选 ${selectedColumnFilterCount} 项`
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
    {
      id: "paste-domains",
      label: "按清单勾选",
      icon: "check" as const,
      description: "粘贴或导入域名清单，批量勾选",
      onSelect: () => setPasteOpen(true),
    },
    ...(cardView
      ? [
          ...(pageItems.length > 0
            ? [
                {
                  id: "select-page",
                  label: allPageSelected
                    ? `取消本页已选 ${pageItems.length} 个域名`
                    : `选择本页全部 ${pageItems.length} 个域名`,
                  icon: allPageSelected ? ("checkSquare" as const) : ("square" as const),
                  description: `当前页 ${pageItems.length} 个域名，不影响其他页已选`,
                  onSelect: togglePage,
                },
              ]
            : []),
          {
            id: "status-help",
            label: "查看判断标准",
            icon: "info" as const,
            description: "域名状态 · 账号状态",
            onSelect: () => requestMoreAction("status-help"),
          },
        ]
      : []),
  ];
  const domainMorePlan = planToolbarOverflow(domainMoreItems, domainMoreHasSections);

  return (
    <div
      className={`page ${bulkMode.batchActive ? "page-with-bulk" : ""}`}
      data-view-mode={viewMode}
      style={
        stickyFooterHeight > 0
          ? ({ "--sticky-footer-height": `${stickyFooterHeight}px` } as CSSProperties)
          : undefined
      }
    >
      <PageHeader
        title="域名"
        description="服务端分页与筛选；列表只读取本地缓存，不触发注册商同步。默认只显示正常域名，可在工具栏切换分类查看账号认证失败、被停止解析或全部域名。单击行打开详情或编辑。"
        actions={
          <>
            <fieldset className="split-btn" aria-label="账号入口">
              <Link
                className="btn btn-secondary split-btn-main"
                to="/accounts"
                title="查看与管理账号"
              >
                <Icon name="users" size={15} /> 账号
              </Link>
              <button
                className="btn btn-secondary split-btn-toggle"
                type="button"
                aria-label="账号配置"
                title="账号配置"
                onClick={() => openAccountConfig()}
              >
                <Icon name="sliders" size={15} />
              </button>
            </fieldset>
            <SplitButton
              label="导出 XLSX"
              icon="fileDown"
              menuLabel="选择导出格式"
              disabled={exportMutation.isPending}
              onPrimary={() => openExportDialog("xlsx")}
              items={[
                {
                  id: "export-xlsx",
                  label: "导出 XLSX",
                  description: "Excel 工作簿（默认）",
                  badge: "默认",
                  onSelect: () => openExportDialog("xlsx"),
                },
                {
                  id: "export-csv",
                  label: "导出 CSV",
                  description: "UTF-8 BOM，兼容表格工具",
                  onSelect: () => openExportDialog("csv"),
                },
              ]}
            />
          </>
        }
        meta={
          <>
            <span className="mock-pill">
              <i />
              {accountDataLabel(accounts)}
            </span>
            <span>
              {selectedOnly
                ? `${selected.size.toLocaleString("zh-CN")} 个已选域名`
                : `${total.toLocaleString("zh-CN")} 个域名`}{" "}
              · {accounts.length} 个账号
            </span>
          </>
        }
      />

      {accountScoped ? (
        <section className="scope-banner" aria-label="当前账号作用域">
          <div className="scope-main">
            <span className="scope-label">账号域名</span>
            {scopedAccount ? (
              <>
                <strong className="scope-account">{scopedAccount.label}</strong>
                <ProviderBadge provider={scopedAccount.provider} />
                <span className={`kind-badge ${scopedAccount.kind}`}>
                  {scopedAccount.kind === "live" ? "真实" : "Mock"}
                </span>
                <span
                  className={`connection ${
                    scopedAccount.status === "connected"
                      ? "ok"
                      : scopedAccount.status === "error"
                        ? "bad"
                        : "unknown"
                  }`}
                >
                  <span className="status-dot" />
                  {scopedAccount.status === "connected"
                    ? "正常"
                    : scopedAccount.status === "error" &&
                        scopedAccount.lastErrorCode === "PROVIDER_AUTH"
                      ? "认证失败"
                      : scopedAccount.status === "error"
                        ? "需要处理"
                        : "未检查"}
                </span>
                <span className="scope-meta">
                  {scopedAccount.domainCount.toLocaleString("zh-CN")} 个域名 · 最后同步{" "}
                  {relativeTime(scopedAccount.lastListSyncAt)}
                </span>
              </>
            ) : accountsQuery.isPending ? (
              <span className="scope-loading">
                <Icon name="loader" size={14} className="spin" /> 正在读取账号信息…
              </span>
            ) : (
              <span className="scope-warning">
                <Icon name="alert" size={14} /> 账号不存在或已删除，当前显示可能为空。
              </span>
            )}
          </div>
          <div className="scope-actions">
            {scopedAccount ? (
              <button
                className="btn btn-secondary btn-sm"
                type="button"
                title="打开账号配置并定位当前账号"
                onClick={() => openAccountConfig(scopedAccount.id)}
              >
                <Icon name="pencil" size={13} /> 编辑账号配置
              </button>
            ) : null}
            <Link className="btn btn-secondary btn-sm" to="/accounts">
              <Icon name="arrowLeft" size={13} /> 返回账号列表
            </Link>
            <button
              className="btn btn-secondary btn-sm"
              type="button"
              onClick={() => clearColumnFilter("account")}
            >
              <Icon name="globe" size={13} /> 查看全部域名
            </button>
          </div>
        </section>
      ) : null}

      <div className="table-toolbar-dock" ref={stickyDockRef}>
        <div className="toolbar-card">
          <div
            ref={toolbarRef}
            className={`toolbar toolbar-compact${isNarrow ? " toolbar-narrow" : ""}`}
          >
            <label
              className="bucket-select"
              title="分类数量按唯一域名去重统计；下方列表仍按账号域名记录展示"
            >
              <span className="sr-only" id="domain-bucket-count-note">
                域名分类；分类数量按唯一域名去重统计，下方列表仍按账号域名记录展示
              </span>
              <select
                className="select"
                aria-label="域名分类"
                aria-describedby="domain-bucket-count-note"
                title="分类数量按唯一域名去重统计；下方列表仍按账号域名记录展示"
                value={effectiveBucket}
                onChange={(event) => {
                  const next = event.target.value as DomainBucketFilter;
                  updateParams({
                    bucket: next === defaultBucket ? undefined : next,
                    page: "1",
                  });
                }}
              >
                {DOMAIN_BUCKET_FILTERS.map((value) => {
                  const count = bucketCount(value);
                  return (
                    <option key={value} value={value}>
                      {DOMAIN_BUCKET_LABELS[value]}
                      {count !== undefined ? `（${count.toLocaleString("zh-CN")}）` : null}
                    </option>
                  );
                })}
              </select>
            </label>
            {isNarrow ? (
              <button
                ref={searchTriggerRef}
                className="btn btn-secondary search-trigger"
                type="button"
                aria-label={search ? "搜索域名，已有搜索条件" : "搜索域名"}
                aria-haspopup="dialog"
                aria-expanded={searchPanelOpen}
                aria-controls={searchPanelOpen ? DOMAIN_SEARCH_PANEL_ID : undefined}
                title={search ? `搜索域名（当前：${search}）` : "搜索域名"}
                data-active={search ? "true" : undefined}
                onClick={toggleSearchPanel}
              >
                <Icon name="search" size={15} />
              </button>
            ) : (
              <label className="search-field">
                <span className="sr-only">搜索域名</span>
                <Icon name="search" size={15} />
                <input
                  type="search"
                  placeholder="搜索域名、Unicode 名称或粘贴网址"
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
                  ref={conditionInlineTriggerRef}
                  className="btn btn-secondary btn-sm toolbar-inline-action"
                  type="button"
                  aria-haspopup="dialog"
                  aria-expanded={filterOpen}
                  aria-controls={filterOpen ? DOMAIN_CONDITION_PANEL_ID : undefined}
                  aria-label={
                    activeConditionCount > 0
                      ? `条件筛选，${activeConditionCount} 条条件已生效`
                      : "条件筛选"
                  }
                  title={
                    activeConditionCount > 0
                      ? `条件筛选（${activeConditionCount} 条条件已生效）`
                      : "按字段、操作符和值组合筛选域名"
                  }
                  onClick={toggleInlineConditionFilter}
                >
                  <Icon name="filter" size={14} />
                  <span>条件筛选</span>
                  {activeConditionCount > 0 ? (
                    <span className="filter-trigger-count" aria-hidden="true">
                      {activeConditionCount}
                    </span>
                  ) : null}
                </button>
                <button
                  ref={displayInlineTriggerRef}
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
              </>
            ) : null}
            {showInlineViewSwitch ? (
              <ViewModeToggle
                value={viewMode}
                onChange={handleViewModeChange}
                className="toolbar-inline-view-switch"
              />
            ) : null}
            {domainMorePlan.inlineItem ? (
              <ToolbarInlineAction item={domainMorePlan.inlineItem} />
            ) : null}
            <ToolbarMoreSheet
              open={moreOpen}
              onOpenChange={setMoreOpen}
              showTrigger={domainMorePlan.showMore}
              narrow={isNarrow}
              triggerRef={moreTriggerRef}
              triggerBadge={activeToolbarFilterCount}
              label={
                activeToolbarFilterCount > 0
                  ? `更多操作，${activeToolbarFilterCount} 项筛选已生效`
                  : "更多操作"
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
              items={domainMorePlan.moreItems}
            >
              {cardView ? (
                <DomainCardListOptions
                  sort={filters.sort}
                  order={filters.order}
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
          {hasFilters || selectedOnly ? (
            <div className="chips-row" ref={conditionChipsRowRef}>
              {selectedOnly ? (
                <Chip label="视图" value="仅看已选" onRemove={() => setSelectedOnly(false)} />
              ) : null}
              {hasSearchTerm ? (
                <Chip
                  label="搜索"
                  value={
                    appliedSearchNormalization.normalized
                      ? appliedSearchNormalization.term
                      : appliedSearchNormalization.raw
                  }
                  note={
                    appliedSearchNormalization.normalized
                      ? `由 ${appliedSearchNormalization.raw} 规范化`
                      : undefined
                  }
                  title={
                    appliedSearchNormalization.normalized
                      ? `搜索：${appliedSearchNormalization.term}；原始输入：${appliedSearchNormalization.raw}`
                      : `搜索：${appliedSearchNormalization.raw}`
                  }
                  onRemove={() => updateParams({ q: undefined, page: "1" })}
                />
              ) : null}
              {activeConditionCount > 0 ? (
                <FilterConditionChips
                  state={appliedConditionState}
                  spec={domainFilterChipsSpec}
                  summarizeCondition={domainFilterConditionSummary}
                  onEdit={openConditionFilterFromChip}
                  onRemove={removeConditionFilterAt}
                  onClearAll={clearConditionFilterFromChips}
                  showClearAll={false}
                />
              ) : null}
              {getChipOrder().map((key) => {
                const labels = columnFilterChipLabels(key);
                if (labels.length === 0) return null;
                const meta = getDomainColumnFilter(key);
                const summary = summarizeFilterValues(labels);
                return (
                  <Chip
                    key={key}
                    label={meta.chipLabel}
                    value={summary.text}
                    title={summary.title}
                    onRemove={() => clearColumnFilter(key)}
                  />
                );
              })}
              {expiryChipSummary ? (
                <Chip
                  label="到期时间"
                  value={expiryChipSummary.text}
                  title={expiryChipSummary.title}
                  onRemove={() => updateParams({ expiry: undefined, page: "1" })}
                />
              ) : null}
              {filters.attention ? (
                <Chip
                  label="视图"
                  value="需要关注"
                  onRemove={() => updateParams({ attention: undefined, page: "1" })}
                />
              ) : null}
              {filters.bucket && filters.bucket !== defaultBucket ? (
                <Chip
                  label="分类"
                  value={DOMAIN_BUCKET_LABELS[filters.bucket]}
                  onRemove={() => updateParams({ bucket: undefined, page: "1" })}
                />
              ) : null}
              <button
                className="btn btn-secondary btn-sm"
                type="button"
                onClick={clearAllFiltersAndSearch}
              >
                <Icon name="x" size={12} /> 清除全部
              </button>
            </div>
          ) : null}
          {isNarrow && searchPanelOpen ? (
            <FilterBottomSheet
              id={DOMAIN_SEARCH_PANEL_ID}
              title="搜索域名"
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
                输入域名、Unicode 名称或粘贴网址，结果会随输入即时更新并保留为搜索条件。
              </p>
              {draftSearchNormalization.normalized ? (
                <p
                  className="toolbar-sheet-hint search-normalize-hint"
                  role="status"
                  aria-live="polite"
                >
                  将按 {draftSearchNormalization.term} 搜索（原始输入：
                  {draftSearchNormalization.raw}）
                </p>
              ) : null}
              <label className="search-field search-panel-field">
                <span className="sr-only">搜索域名</span>
                <Icon name="search" size={15} />
                <input
                  ref={searchInputRef}
                  id={DOMAIN_SEARCH_INPUT_ID}
                  type="search"
                  placeholder="搜索域名、Unicode 名称或粘贴网址"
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
          {fallbackColumnFilterAvailable && fallbackFilterOpen ? (
            <FilterGroupTabsPanel
              label="筛选域名"
              groups={columnFilterGroups}
              onClose={closeFallbackFilter}
              onClearAll={clearAllColumnFilters}
              exportCount={total}
              onExportCounts={exportColumnCounts}
              onExportResults={exportFilteredFromPopover}
              entityNoun="域名"
            />
          ) : null}
          {filterOpen ? (
            <FilterConditionsPanel
              key={filterPanelVersion}
              anchorRef={actionTriggerRef}
              spec={domainFilterPanelSpec}
              panelId={DOMAIN_CONDITION_PANEL_ID}
              title="条件筛选"
              draft={filterDraft}
              appliedCount={activeConditionCount}
              focusConditionId={filterFocusConditionId}
              notice={
                countSelectedColumnFilterValues(filters) > 0
                  ? CONDITION_PANEL_COLUMN_OVERLAP_NOTE
                  : undefined
              }
              describeValueHint={describeDomainConditionValueHint}
              onChange={setFilterDraft}
              onApply={applyConditionFilterState}
              onClearAll={clearConditionFilterFromPanel}
              onClose={closeConditionFilterPanel}
            />
          ) : null}
          {displayOpen ? (
            <DisplayPanel
              prefs={prefs}
              columns={TABLE_COLUMNS}
              optionalColumns={OPTIONAL_COLUMNS}
              icon="globe"
              fit={fit}
              fitUnavailableReason={fitUnavailableReason}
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
            filteredCount={total}
            selectedInFilter={selectionSummary.inFilter}
            selectedOutside={selectionSummary.outside}
            allFilteredSelected={selectionSummary.allFilteredSelected}
            pageCount={pageItems.length}
            selectedOnPage={selectedOnPage}
            filteredLoading={selectionBusy}
            busy={
              query.isPending ||
              query.isFetching ||
              query.isError ||
              selectionRestoreStatus !== "idle"
            }
            busyReason={
              restorePending
                ? "正在恢复上次选择，请稍候"
                : restoreFailed
                  ? "恢复上次选择失败，请重试"
                  : query.isError
                    ? "域名列表加载失败，请重试"
                    : "正在更新域名列表，请稍候"
            }
            summaryText={
              restorePending
                ? "正在恢复上次选择…"
                : restoreFailed
                  ? "恢复上次选择失败，请重试"
                  : undefined
            }
            pageEmptyReason="当前页没有可选择的域名"
            filteredEmptyReason="当前筛选没有可选择的域名"
            onToggleFiltered={toggleFilteredSelection}
            onInvertPage={invertPageSelection}
            onInvertFiltered={invertFilteredSelection}
            onSelectOnlyFiltered={selectOnlyFiltered}
          />
        </div>
      </div>

      {selectedOnly ? (
        viewTotal === 0 ? (
          <EmptyState
            icon="search"
            title="没有匹配的已选域名"
            description={
              hasFilters
                ? `当前搜索或筛选条件没有匹配的已勾选域名。${
                    appliedSearchNormalization.normalized
                      ? `已按 ${appliedSearchNormalization.term} 搜索（原始输入：${appliedSearchNormalization.raw}）。`
                      : ""
                  }清除筛选，或退出仅看已选查看全部域名。`
                : "已勾选的域名不在本地缓存中；请重新勾选，或刷新域名列表后重试。"
            }
            action={
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
                {hasFilters ? (
                  <button
                    className="btn btn-secondary"
                    type="button"
                    onClick={clearAllFiltersAndSearch}
                  >
                    清除筛选
                  </button>
                ) : null}
                <button
                  className="btn btn-primary"
                  type="button"
                  onClick={() => setSelectedOnly(false)}
                >
                  退出仅看已选
                </button>
              </div>
            }
          />
        ) : (
          tableCard
        )
      ) : query.isPending ? (
        <LoadingScreen label="正在加载域名列表…" />
      ) : query.isError ? (
        <div className="error-state">
          <span className="error-icon">
            <Icon name="alertCircle" size={20} />
          </span>
          <h3>域名列表加载失败</h3>
          <p>筛选条件已保留，可以直接重试。</p>
          <button className="btn btn-primary" type="button" onClick={() => void query.refetch()}>
            <Icon name="refresh" size={15} /> 重试
          </button>
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={hasFilters ? "search" : "globe"}
          title={hasFilters ? "没有匹配的域名" : "还没有域名"}
          description={
            accountScoped &&
            scopedAccount &&
            scopedAccount.domainCount === 0 &&
            !hasSearchTerm &&
            !filters.provider &&
            !filters.accountDisplayStatus &&
            !filters.status &&
            !filters.expiry &&
            activeConditionCount === 0 &&
            !filters.attention &&
            filters.bucket === undefined
              ? "该账号下还没有域名；可到账号页同步该账号，或清除账号筛选查看全部域名。"
              : accountScoped &&
                  scopedAccount &&
                  effectiveBucket === "active" &&
                  scopedAccount.domainCount > 0
                ? "该账号的域名不在“活跃账号”默认口径；切换分类为“账号认证失败”或“全部域名”查看。"
                : bucketConflictAccount
                  ? "当前分类不包含账号认证失败的域名；账号状态为“认证失败”的域名归在“账号认证失败”分类，请切换分类查看。"
                  : hasFilters
                    ? `当前筛选条件没有结果。${
                        appliedSearchNormalization.normalized
                          ? `已按 ${appliedSearchNormalization.term} 搜索（原始输入：${appliedSearchNormalization.raw}）。`
                          : ""
                      }若按被停止解析、赎回期或宽限期等标准状态，或按账号状态筛选，目标域名可能位于“账号认证失败”或“全部域名”分类，可切换分类查看。`
                    : "先添加一个账号；Spaceship、Hostinger 和 OpenProvider 会同步真实域名。"
          }
          action={
            <>
              {hasFilters ? (
                <button
                  className="btn btn-primary"
                  type="button"
                  onClick={() =>
                    suggestedBucket
                      ? updateParams({ bucket: suggestedBucket, page: "1" })
                      : clearAllFiltersAndSearch()
                  }
                >
                  {bucketConflictAccount ? "查看账号认证失败" : "清除筛选"}
                </button>
              ) : (
                <button
                  className="btn btn-primary"
                  type="button"
                  onClick={() => navigate("/accounts")}
                >
                  添加账号
                </button>
              )}
              {showRegistryReference && registryReferenceCandidate ? (
                <UnlistedDomainRegistryReference
                  key={`${registryReferenceCandidate.input}\u0000${registryReferenceCandidate.normalized}`}
                  candidate={registryReferenceCandidate}
                  onOpenLocalDomain={openDrawer}
                />
              ) : null}
            </>
          }
        />
      ) : (
        tableCard
      )}

      {!tableShown ? bulkBar : null}

      <DomainDrawer
        domainId={activeDomainId}
        onClose={closeDrawer}
        onEditAccountConfig={openAccountConfig}
      />

      <AccountImportDialog
        open={accountConfigOpen}
        focusAccountId={accountConfigFocusId}
        onClose={closeAccountConfig}
        onImported={handleAccountConfigImported}
      />

      <StatusHelpDialog open={statusHelpOpen} onClose={() => setStatusHelpOpen(false)} />

      <DomainListPasteDialog
        open={pasteOpen}
        onClose={() => setPasteOpen(false)}
        onApply={applyPastedDomains}
        selectedIds={selected}
      />

      <NameserverChangeDialog
        open={nameserverDialogOpen}
        onClose={() => setNameserverDialogOpen(false)}
        selectedIds={selectedIds}
        selectedDomains={selectedItems}
        detailsLoading={selectedDetailsLoading}
        detailsError={selectedDetailsError}
        onRetryDetails={retrySelectedDetails}
      />

      <Dialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        title="导出域名"
        subtitle="默认导出 XLSX（Excel 工作簿），可选 CSV（UTF-8 BOM）；文件名带来源与运行时间。"
        width={480}
        footer={
          <>
            <button className="btn btn-ghost" type="button" onClick={() => setExportOpen(false)}>
              取消
            </button>
            <button
              className="btn btn-primary"
              type="button"
              onClick={() => void doExport()}
              disabled={
                exportMutation.isPending || (exportScope === "selected" && selected.size === 0)
              }
            >
              {exportMutation.isPending ? (
                "正在生成…"
              ) : (
                <>
                  <Icon name="fileDown" size={14} /> 导出 {EXPORT_FORMAT_LABELS[exportFormat]}
                </>
              )}
            </button>
          </>
        }
      >
        <div className="form-stack">
          <label className="check-row">
            <input
              type="radio"
              name="export-scope"
              checked={exportScope === "filtered"}
              onChange={() => setExportScope("filtered")}
            />
            <span>
              <strong>全部域名（当前筛选）</strong>
              <br />
              <span className="subtle">
                {total.toLocaleString("zh-CN")} 个域名，当前分类：
                {DOMAIN_BUCKET_LABELS[effectiveBucket]}
                ，不受当前页限制。{selectedOnly ? "不受仅看已选视图影响。" : ""}
              </span>
            </span>
          </label>
          <label className="check-row">
            <input
              type="radio"
              name="export-scope"
              checked={exportScope === "selected"}
              onChange={() => setExportScope("selected")}
              disabled={selected.size === 0}
            />
            <span>
              <strong>已选域名</strong>
              <br />
              <span className="subtle">
                {selected.size} 个域名
                {selected.size === 0 ? "（先在列表中勾选）" : "，包含不在当前筛选结果中的已选项。"}
              </span>
            </span>
          </label>
          <div className="field">
            <span className="field-label">导出格式</span>
            <fieldset className="segmented">
              <legend className="sr-only">导出格式</legend>
              <label>
                <input
                  type="radio"
                  name="export-format"
                  value="xlsx"
                  checked={exportFormat === "xlsx"}
                  onChange={() => setExportFormat("xlsx")}
                />
                XLSX
              </label>
              <label>
                <input
                  type="radio"
                  name="export-format"
                  value="csv"
                  checked={exportFormat === "csv"}
                  onChange={() => setExportFormat("csv")}
                />
                CSV
              </label>
            </fieldset>
            <span className="field-help">
              {exportFormat === "xlsx"
                ? "Excel 工作簿：日期与布尔为原生单元格，表头加粗并冻结首行、启用自动筛选。"
                : "CSV：UTF-8 BOM，Excel 可直接打开；与既有 CSV 导出保持一致。"}
            </span>
          </div>
          <div className="callout">
            导出内容包含分类、状态、到期、账号、注册商、NS、自动续费、锁定与隐私字段。凭据与原始密钥不会出现在导出文件中。
            {effectiveBucket === "active"
              ? " 当前仅导出活跃账号分类（不含账号认证失败账号）；需要包含全部域名，请先把分类切换为“全部域名”。"
              : effectiveBucket === "all"
                ? ignoreAuthFailedAccounts
                  ? " 当前导出全部域名，包含已忽略的账号认证失败账号。"
                  : ""
                : effectiveBucket === "account_blocked"
                  ? " 当前导出“账号认证失败”的全部域名，包含其中被停止解析的域名。"
                  : ` 当前导出范围限于“${DOMAIN_BUCKET_LABELS[effectiveBucket]}”分类。`}
          </div>
        </div>
      </Dialog>
    </div>
  );
}
