import { LIST_PAGE_SIZE_OPTIONS, type WhoisBatchItem } from "@domain-dashboard/shared";
import { type CSSProperties, useEffect, useId, useMemo, useRef, useState } from "react";
import { useSettings } from "../api/queries.js";
import {
  type BulkGuideListState,
  bulkGuideDisabledReason,
  bulkGuideSubText,
} from "../lib/bulk-mode.js";
import { downloadFilterCountsCsv, type FilterCountsExportPayload } from "../lib/filter-export.js";
import {
  normalizeOrderedFilterValues,
  summarizeFilterValues,
  toggleOrderedFilterValue,
} from "../lib/filter-values.js";
import { Icon } from "../lib/icons.js";
import { parseListPageSize, resolveDefaultListPageSize } from "../lib/list-page-size.js";
import {
  invertSelectionIds,
  replaceSelectionIds,
  retainSelectionIds,
  summarizeSelection,
  toggleSelectionIds,
} from "../lib/selection.js";
import { whoisResultSelectionStorageKey } from "../lib/selection-storage.js";
import { WHOIS_OPTIONAL_COLUMNS, WHOIS_RESULT_COLUMNS } from "../lib/table-prefs.js";
import { useBulkMode } from "../lib/use-bulk-mode.js";
import { useMediaQuery } from "../lib/use-media.js";
import { usePersistentSelectionIds } from "../lib/use-persistent-selection.js";
import { useStickyFooterHeight } from "../lib/use-sticky-footer-height.js";
import {
  countWhoisResultSources,
  countWhoisResultStatuses,
  DEFAULT_WHOIS_RESULT_FILTERS,
  filterWhoisResultItems,
  isWhoisResultFiltered,
  paginateWhoisResultItems,
  retryableWhoisSelectedDomains,
  selectedWhoisDomainsInTaskOrder,
  WHOIS_COLUMN_FILTER_KEYS,
  WHOIS_SOURCE_LABELS,
  WHOIS_SOURCE_VALUES,
  WHOIS_STATUS_VALUES,
  type WhoisColumnFilterKey,
  type WhoisResultFilters,
  type WhoisSourceValue,
  type WhoisStatusValue,
} from "../lib/whois-result.js";
import { Chip } from "./Chip.js";
import { DisplayPanel } from "./DisplayPanel.js";
import { useToast } from "./ToastProvider.js";
import {
  BulkActionBar,
  type BulkActionMenuItem,
  BulkActionTrigger,
} from "./table/BulkActionBar.js";
import { type ColumnFilterOption, ColumnFilterPopover } from "./table/ColumnFilterPopover.js";
import { type FilterGroupTab, FilterGroupTabsPanel } from "./table/FilterGroupTabsPanel.js";
import { SelectionScopeMenu, SelectionScopeTrigger } from "./table/SelectionScopeMenu.js";
import { TableFooter } from "./table/TableFooter.js";
import { TablePagination } from "./table/TablePagination.js";
import { useColumnAutoFit } from "./table/useColumnAutoFit.js";
import { type WhoisResultPrefsController, WhoisResultTable } from "./WhoisResultTable.js";
import { WHOIS_STATUS_LABELS } from "./WhoisStatusBadge.js";

const WHOIS_COLUMN_FILTER_LABELS: Record<WhoisColumnFilterKey, string> = {
  status: "状态",
  source: "来源",
};

const WHOIS_COLUMN_FILTER_RESIZE = {
  storageKey: "domain-dashboard.whois-result-filter-popover-width:column",
  label: "调整筛选面板宽度",
  defaultWidth: 320,
  minWidth: 280,
  maxWidth: 720,
};

export interface WhoisResultPanelProps {
  jobKey: string;
  items: WhoisBatchItem[];
  prefs: WhoisResultPrefsController;
  activeDomain: string | null;
  onOpen: (item: WhoisBatchItem) => void;
  label?: string;
  running: boolean;
  exporting: boolean;
  onExportSelected: (domains: string[]) => Promise<void> | void;
  onRetrySelected?: (domains: string[]) => Promise<void>;
  retrying?: boolean;
}

export function WhoisResultPanel({
  jobKey,
  items,
  prefs,
  activeDomain,
  onOpen,
  label = "注册局查询结果",
  running,
  exporting,
  onExportSelected,
  onRetrySelected,
  retrying = false,
}: WhoisResultPanelProps) {
  const settingsQuery = useSettings();
  const { notify } = useToast();
  const isNarrow = useMediaQuery("(max-width: 800px)");
  const tableRef = useRef<HTMLTableElement>(null);
  const fit = useColumnAutoFit({
    tableRef,
    columns: WHOIS_RESULT_COLUMNS,
    setWidth: (key, value) => prefs.setWidth(key, value),
  });
  const [filters, setFilters] = useState<WhoisResultFilters>({
    ...DEFAULT_WHOIS_RESULT_FILTERS,
  });
  const [queryDraft, setQueryDraft] = useState("");
  const composingRef = useRef(false);
  const [page, setPage] = useState(1);
  const [pageSizeOverride, setPageSizeOverride] = useState<number | null>(null);
  const [selectedDomains, setSelectedDomains] = usePersistentSelectionIds(
    whoisResultSelectionStorageKey(jobKey),
  );
  const [displayOpen, setDisplayOpen] = useState(false);
  const [scopeOpen, setScopeOpen] = useState(false);
  const scopeMenuId = useId();
  const bulkBarId = useId();
  const [columnFilter, setColumnFilter] = useState<WhoisColumnFilterKey | null>(null);
  const [fallbackFilterOpen, setFallbackFilterOpen] = useState(false);
  const filterAnchorsRef = useRef<Record<WhoisColumnFilterKey, HTMLButtonElement | null>>({
    status: null,
    source: null,
  });
  const fallbackFilterTriggerRef = useRef<HTMLButtonElement>(null);
  const scopeTriggerRef = useRef<HTMLButtonElement>(null);
  const bulkInlineTriggerRef = useRef<HTMLButtonElement>(null);
  const displayTriggerRef = useRef<HTMLButtonElement>(null);
  const scrollRef = useRef<HTMLElement>(null);
  const [setStickyFooterElement, stickyFooterHeight] = useStickyFooterHeight();
  const lastJobKeyRef = useRef(jobKey);
  const bulkMode = useBulkMode({
    selectedCount: selectedDomains.size,
    inlineTriggerRef: bulkInlineTriggerRef,
  });

  useEffect(() => {
    if (lastJobKeyRef.current === jobKey) return;
    lastJobKeyRef.current = jobKey;
    setFilters({ ...DEFAULT_WHOIS_RESULT_FILTERS });
    setQueryDraft("");
    composingRef.current = false;
    setPage(1);
    setPageSizeOverride(null);
    setDisplayOpen(false);
    setScopeOpen(false);
    setColumnFilter(null);
    setFallbackFilterOpen(false);
  }, [jobKey]);

  useEffect(() => {
    if (running) return;
    const existingDomains = new Set(items.map((item) => item.domain));
    setSelectedDomains((current) => {
      const next = retainSelectionIds(current, existingDomains);
      return next.size === current.size ? current : next;
    });
  }, [items, running, setSelectedDomains]);

  useEffect(() => {
    if (!isNarrow) setFallbackFilterOpen(false);
  }, [isNarrow]);

  const statusColumnVisible = prefs.visibleColumns.some((column) => column.key === "status");
  const sourceColumnVisible = prefs.visibleColumns.some((column) => column.key === "source");
  useEffect(() => {
    if (columnFilter === "status" && !statusColumnVisible) setColumnFilter(null);
    if (columnFilter === "source" && !sourceColumnVisible) setColumnFilter(null);
  }, [columnFilter, statusColumnVisible, sourceColumnVisible]);

  const defaultPageSize = resolveDefaultListPageSize(settingsQuery.data);
  const pageSize = pageSizeOverride ?? defaultPageSize;
  const statusFacetItems = useMemo(
    () =>
      filterWhoisResultItems(items, {
        query: filters.query,
        statuses: [],
        sources: filters.sources,
      }),
    [items, filters.query, filters.sources],
  );
  const sourceFacetItems = useMemo(
    () =>
      filterWhoisResultItems(items, {
        query: filters.query,
        statuses: filters.statuses,
        sources: [],
      }),
    [items, filters.query, filters.statuses],
  );
  const statusCounts = useMemo(
    () => countWhoisResultStatuses(statusFacetItems),
    [statusFacetItems],
  );
  const sourceCounts = useMemo(() => countWhoisResultSources(sourceFacetItems), [sourceFacetItems]);
  const filtersActive = isWhoisResultFiltered(filters);
  const filteredItems = useMemo(() => filterWhoisResultItems(items, filters), [items, filters]);
  const filteredDomains = useMemo(() => filteredItems.map((item) => item.domain), [filteredItems]);
  const pagination = useMemo(
    () => paginateWhoisResultItems(filteredItems, page, pageSize),
    [filteredItems, page, pageSize],
  );

  useEffect(() => {
    if (pagination.page !== page) setPage(pagination.page);
  }, [pagination.page, page]);

  const selectionSummary = useMemo(
    () => summarizeSelection(selectedDomains, filteredDomains),
    [selectedDomains, filteredDomains],
  );
  const selectedCount = selectionSummary.total;
  const selectedInFilter = selectionSummary.inFilter;
  const selectedOutside = selectionSummary.outside;
  const allFilteredSelected = selectionSummary.allFilteredSelected;
  const retryableDomains = useMemo(
    () => retryableWhoisSelectedDomains(items, selectedDomains),
    [items, selectedDomains],
  );
  const selectedDomainsList = useMemo(
    () => selectedWhoisDomainsInTaskOrder(items, selectedDomains),
    [items, selectedDomains],
  );
  const pageDomains = pagination.items.map((item) => item.domain);
  const selectedOnPage = pageDomains.filter((domain) => selectedDomains.has(domain)).length;
  const pageAllSelected = pageDomains.length > 0 && selectedOnPage === pageDomains.length;
  const pageSomeSelected = selectedOnPage > 0 && !pageAllSelected;
  const actionPending = Boolean(retrying || exporting);
  const activeColumnFilterValueCount = filters.statuses.length + filters.sources.length;
  const activeFilterAnchorRef = useMemo(
    () => ({
      get current() {
        return columnFilter ? (filterAnchorsRef.current[columnFilter] ?? null) : null;
      },
    }),
    [columnFilter],
  );

  function columnFilterOptionOrder(key: WhoisColumnFilterKey): readonly string[] {
    return key === "status" ? WHOIS_STATUS_VALUES : WHOIS_SOURCE_VALUES;
  }

  function columnFilterValues(key: WhoisColumnFilterKey): string[] {
    return key === "status" ? filters.statuses : filters.sources;
  }

  function buildStatusFilterOptions(selected: readonly string[]): ColumnFilterOption[] {
    return WHOIS_STATUS_VALUES.map((id) => ({
      id,
      label: WHOIS_STATUS_LABELS[id],
      count: statusCounts[id],
    })).filter((option) => selected.includes(option.id) || option.count > 0);
  }

  function buildSourceFilterOptions(selected: readonly string[]): ColumnFilterOption[] {
    return WHOIS_SOURCE_VALUES.map((id) => ({
      id,
      label: WHOIS_SOURCE_LABELS[id],
      count: sourceCounts[id],
    })).filter((option) => selected.includes(option.id) || option.count > 0);
  }

  function columnFilterOptions(key: WhoisColumnFilterKey): ColumnFilterOption[] {
    return key === "status"
      ? buildStatusFilterOptions(filters.statuses)
      : buildSourceFilterOptions(filters.sources);
  }

  function columnFilterLabels(key: WhoisColumnFilterKey): string[] {
    if (key === "status") return filters.statuses.map((id) => WHOIS_STATUS_LABELS[id]);
    return filters.sources.map((id) => WHOIS_SOURCE_LABELS[id]);
  }

  function updateColumnFilter(key: WhoisColumnFilterKey, values: readonly string[]) {
    const ordered = normalizeOrderedFilterValues(values, columnFilterOptionOrder(key)) ?? [];
    setFilters((current) =>
      key === "status"
        ? { ...current, statuses: ordered as WhoisStatusValue[] }
        : { ...current, sources: ordered as WhoisSourceValue[] },
    );
    setPage(1);
  }

  function toggleColumnFilterValue(key: WhoisColumnFilterKey, id: string) {
    const current = columnFilterValues(key);
    const next = toggleOrderedFilterValue(current, id, columnFilterOptionOrder(key)) ?? [];
    updateColumnFilter(key, next);
  }

  function setColumnFilterValues(key: WhoisColumnFilterKey, values: readonly string[]) {
    updateColumnFilter(key, values);
  }

  function clearColumnFilter(key: WhoisColumnFilterKey) {
    updateColumnFilter(key, []);
  }

  function clearAllColumnFilters() {
    setFilters((current) => ({ ...current, statuses: [], sources: [] }));
    setPage(1);
  }

  function clearAllFilters() {
    composingRef.current = false;
    setQueryDraft("");
    setFilters({ ...DEFAULT_WHOIS_RESULT_FILTERS });
    setPage(1);
    setColumnFilter(null);
    setFallbackFilterOpen(false);
  }

  function clearSearch() {
    composingRef.current = false;
    setQueryDraft("");
    setFilters((current) => ({ ...current, query: "" }));
    setPage(1);
  }

  function handleQueryChange(value: string) {
    setQueryDraft(value);
    if (composingRef.current) return;
    setFilters((current) => ({ ...current, query: value }));
    setPage(1);
  }

  function handleCompositionEnd(value: string) {
    composingRef.current = false;
    setQueryDraft(value);
    setFilters((current) => ({ ...current, query: value }));
    setPage(1);
  }

  function registerFilterAnchor(key: WhoisColumnFilterKey, element: HTMLButtonElement | null) {
    filterAnchorsRef.current[key] = element;
  }

  function closeColumnFilter(key: WhoisColumnFilterKey, reason?: "outside" | "escape") {
    setColumnFilter(null);
    if (reason !== "outside" || isNarrow) {
      window.requestAnimationFrame(() => filterAnchorsRef.current[key]?.focus());
    }
  }

  function toggleColumnFilter(key: WhoisColumnFilterKey) {
    setColumnFilter((current) => (current === key ? null : key));
    setFallbackFilterOpen(false);
    setDisplayOpen(false);
    setScopeOpen(false);
  }

  function closeFallbackFilter(reason?: "outside" | "escape") {
    setFallbackFilterOpen(false);
    if (reason !== "outside" || isNarrow) {
      window.requestAnimationFrame(() => fallbackFilterTriggerRef.current?.focus());
    }
  }

  function toggleFallbackFilter() {
    setFallbackFilterOpen((value) => !value);
    setColumnFilter(null);
    setDisplayOpen(false);
    setScopeOpen(false);
  }

  function openSelectionScope() {
    setScopeOpen(true);
    setColumnFilter(null);
    setFallbackFilterOpen(false);
    setDisplayOpen(false);
  }

  function toggleSelectionScope() {
    if (scopeOpen) {
      setScopeOpen(false);
      return;
    }
    openSelectionScope();
  }

  function openSelectionScopeFromNarrow(anchor: HTMLButtonElement) {
    scopeTriggerRef.current = anchor;
    openSelectionScope();
  }

  function exportColumnCounts(payload: FilterCountsExportPayload) {
    try {
      const result = downloadFilterCountsCsv({ source: "whois", ...payload });
      notify(
        "ok",
        `已导出「${payload.fieldLabel}」计数 CSV（${result.rowCount} 行）`,
        result.filename,
      );
    } catch (error) {
      notify("bad", "导出计数失败", error instanceof Error ? error.message : "请稍后重试。");
    }
  }

  async function exportFilteredFromPopover() {
    const domains = filteredItems.map((item) => item.domain);
    setColumnFilter(null);
    setFallbackFilterOpen(false);
    if (domains.length === 0) return;
    try {
      await onExportSelected(domains);
    } catch {
      /* 父级已提示错误 */
    }
  }

  function toggleRowSelection(domain: string) {
    if (actionPending) return;
    setSelectedDomains((current) => {
      const next = new Set(current);
      if (next.has(domain)) next.delete(domain);
      else next.add(domain);
      return next;
    });
  }

  function togglePageSelection() {
    if (actionPending) return;
    setSelectedDomains((current) => toggleSelectionIds(current, pageDomains));
  }

  function invertPageSelection() {
    if (actionPending || pageDomains.length === 0) return;
    setSelectedDomains((current) => invertSelectionIds(current, pageDomains));
  }

  function toggleFilteredSelection() {
    if (actionPending || filteredDomains.length === 0) return;
    setSelectedDomains((current) => toggleSelectionIds(current, filteredDomains));
  }

  function invertFilteredSelection() {
    if (actionPending || filteredDomains.length === 0) return;
    setSelectedDomains((current) => invertSelectionIds(current, filteredDomains));
  }

  function selectOnlyFiltered() {
    if (actionPending || filteredDomains.length === 0) return;
    setSelectedDomains(replaceSelectionIds(filteredDomains));
  }

  function clearSelection() {
    if (actionPending) return;
    setSelectedDomains(new Set());
    bulkMode.resetAfterEmpty();
  }

  async function handleRetrySelected() {
    if (!onRetrySelected || retryableDomains.length === 0 || actionPending) return;
    try {
      await onRetrySelected(retryableDomains);
      setSelectedDomains(new Set());
      bulkMode.resetAfterEmpty();
    } catch {
      /* 父级已提示错误，保留选择供再次操作 */
    }
  }

  async function handleExportSelected() {
    if (selectedDomainsList.length === 0 || actionPending) return;
    try {
      await onExportSelected(selectedDomainsList);
    } catch {
      /* 父级已提示错误，保留筛选与选择 */
    }
  }

  const resultCountText = filtersActive
    ? `共 ${items.length} 条，当前筛选 ${filteredItems.length} 条`
    : `共 ${items.length} 条`;
  const bulkSubParts = [
    filtersActive || selectedOutside > 0
      ? `当前筛选内 ${selectedInFilter} 条 · 筛选外 ${selectedOutside} 条`
      : null,
    onRetrySelected ? `可重试 ${retryableDomains.length} 条（仅失败/超时）` : null,
  ].filter((part): part is string => Boolean(part));
  const bulkSummaryText = [`已选 ${selectedCount} 条`, ...bulkSubParts].join(" · ");
  const retryDisabled = actionPending || running || retryableDomains.length === 0;
  const retryTitle = running
    ? "任务完成后才能重试"
    : retrying
      ? "正在重试…"
      : exporting
        ? "正在导出…"
        : retryableDomains.length === 0
          ? "所选记录中没有失败或超时项（仅失败或超时可重试）"
          : undefined;
  const exportDisabled = actionPending || running;
  const exportTitle = running
    ? "任务完成后才能导出 CSV"
    : exporting
      ? "正在导出…"
      : retrying
        ? "正在重试…"
        : undefined;

  const cardStyle = {
    "--sticky-footer-height": `${stickyFooterHeight}px`,
  } as CSSProperties;

  const columnFilterGroups: FilterGroupTab[] = WHOIS_COLUMN_FILTER_KEYS.map((key) => ({
    key,
    label: WHOIS_COLUMN_FILTER_LABELS[key],
    options: columnFilterOptions(key),
    selected: columnFilterValues(key),
    onToggle: (id: string) => toggleColumnFilterValue(key, id),
    onSelectionChange: (ids: readonly string[]) => setColumnFilterValues(key, ids),
  }));

  const bulkMobileActions: BulkActionMenuItem[] = [
    {
      id: "clear-selection",
      label: "清除选择",
      icon: "x",
      disabled: actionPending,
      disabledReason: actionPending ? "正在处理，请稍候" : null,
      onSelect: clearSelection,
    },
    ...(onRetrySelected
      ? [
          {
            id: "retry-selected",
            label: retrying ? "正在重试…" : `重试所选（${retryableDomains.length}）`,
            icon: "refresh" as const,
            disabled: retryDisabled,
            disabledReason: retryDisabled ? (retryTitle ?? "当前不可重试") : null,
            onSelect: () => void handleRetrySelected(),
          },
        ]
      : []),
    {
      id: "export-selected",
      label: exporting ? "正在导出…" : `导出所选 CSV（${selectedDomainsList.length}）`,
      icon: "fileDown",
      disabled: exportDisabled,
      disabledReason: exportDisabled ? (exportTitle ?? "当前不可导出") : null,
      onSelect: () => void handleExportSelected(),
    },
  ];

  const guideDisabledReason = bulkGuideDisabledReason("域名");
  const bulkGuideMobileActions: BulkActionMenuItem[] = [
    ...(onRetrySelected
      ? [
          {
            id: "retry-selected",
            label: "重试所选（0）",
            icon: "refresh" as const,
            disabled: true,
            disabledReason: guideDisabledReason,
            onSelect: () => {},
          },
        ]
      : []),
    {
      id: "export-selected",
      label: "导出所选 CSV（0）",
      icon: "fileDown",
      disabled: true,
      disabledReason: guideDisabledReason,
      onSelect: () => {},
    },
  ];
  const bulkGuideDesktopActions = (
    <>
      {onRetrySelected ? (
        <button
          className="btn btn-primary btn-sm"
          type="button"
          disabled
          title={guideDisabledReason}
          onClick={() => {}}
        >
          <Icon name="refresh" size={13} /> 重试所选（0）
        </button>
      ) : null}
      <button
        className={onRetrySelected ? "btn btn-secondary btn-sm" : "btn btn-primary btn-sm"}
        type="button"
        disabled
        title={guideDisabledReason}
        onClick={() => {}}
      >
        <Icon name="fileDown" size={13} /> 导出所选 CSV（0）
      </button>
    </>
  );
  const guideListState: BulkGuideListState =
    running && items.length === 0
      ? "loading"
      : items.length === 0 || filteredItems.length === 0
        ? "empty"
        : "ready";
  const guideSubText = bulkGuideSubText({ state: guideListState, objectNoun: "域名" });

  const bulkBar = bulkMode.batchActive ? (
    <BulkActionBar
      id={bulkBarId}
      dockRef={bulkMode.dockRef}
      ariaLabel="注册局查询结果批量操作"
      countText={`已选 ${selectedCount} 条`}
      subParts={bulkSubParts}
      srText={bulkSummaryText}
      actions={bulkMobileActions}
      guideMode={bulkMode.guideMode}
      guideSubText={guideSubText}
      guideActions={bulkGuideMobileActions}
      guideDesktopActions={bulkGuideDesktopActions}
      onCollapse={bulkMode.collapse}
      selectionScope={
        <SelectionScopeTrigger
          buttonRef={scopeTriggerRef}
          open={scopeOpen}
          controlsId={scopeMenuId}
          onClick={toggleSelectionScope}
        />
      }
      onOpenSelectionScope={openSelectionScopeFromNarrow}
      desktopActions={
        <>
          <button
            className="btn btn-secondary btn-sm"
            type="button"
            disabled={actionPending}
            onClick={clearSelection}
          >
            清除选择
          </button>
          {onRetrySelected ? (
            <button
              className="btn btn-primary btn-sm"
              type="button"
              disabled={retryDisabled}
              title={retryTitle}
              onClick={() => void handleRetrySelected()}
            >
              <Icon
                name={retrying ? "loader" : "refresh"}
                size={13}
                className={retrying ? "spin" : undefined}
              />
              {retrying ? "正在重试…" : `重试所选（${retryableDomains.length}）`}
            </button>
          ) : null}
          <button
            className={onRetrySelected ? "btn btn-secondary btn-sm" : "btn btn-primary btn-sm"}
            type="button"
            disabled={exportDisabled}
            title={exportTitle}
            onClick={() => void handleExportSelected()}
          >
            <Icon
              name={exporting ? "loader" : "fileDown"}
              size={13}
              className={exporting ? "spin" : undefined}
            />
            {exporting ? "正在导出…" : `导出所选 CSV（${selectedDomainsList.length}）`}
          </button>
        </>
      }
    />
  ) : null;

  const emptyState = (
    <div className="import-empty" style={{ border: 0, borderRadius: 0 }}>
      <p>{filtersActive ? "当前筛选没有域名记录。" : "暂无查询记录。"}</p>
      {filtersActive ? (
        <button className="btn btn-secondary btn-sm" type="button" onClick={clearAllFilters}>
          清除筛选
        </button>
      ) : null}
    </div>
  );

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "minmax(0, 1fr)",
        gap: 12,
        minWidth: 0,
      }}
    >
      <div className="toolbar-card" style={{ marginBottom: 0 }}>
        <div className="toolbar">
          <label className="search-field">
            <span className="sr-only">搜索域名或注册商</span>
            <Icon name="search" size={15} />
            <input
              type="search"
              placeholder="搜索域名或注册商"
              maxLength={200}
              autoComplete="off"
              value={queryDraft}
              onChange={(event) => handleQueryChange(event.target.value)}
              onCompositionStart={() => {
                composingRef.current = true;
              }}
              onCompositionEnd={(event) => handleCompositionEnd(event.currentTarget.value)}
            />
            {queryDraft ? (
              <button
                className="search-clear"
                type="button"
                aria-label="清除搜索"
                onClick={clearSearch}
              >
                <Icon name="x" size={14} />
              </button>
            ) : null}
          </label>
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
          <span className="field-help">{resultCountText}</span>
          <div className="toolbar-spacer" />
          <BulkActionTrigger
            buttonRef={bulkInlineTriggerRef}
            controlsId={bulkBarId}
            expanded={bulkMode.batchActive}
            className="btn btn-secondary"
            onClick={() => bulkMode.open("inline")}
          />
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
              setScopeOpen(false);
            }}
          >
            <Icon name="columns" size={15} /> 显示选项
          </button>
        </div>
        <span className="sr-only" role="status" aria-live="polite">
          {filtersActive
            ? `已应用筛选，共 ${filteredItems.length} 条，总计 ${items.length} 条`
            : `共 ${items.length} 条`}
        </span>
        {filtersActive ? (
          <div className="chips-row">
            {filters.query.trim() ? (
              <Chip label="搜索" value={filters.query.trim()} onRemove={clearSearch} />
            ) : null}
            {WHOIS_COLUMN_FILTER_KEYS.map((key) => {
              const selected = columnFilterValues(key);
              if (selected.length === 0) return null;
              const summary = summarizeFilterValues(columnFilterLabels(key));
              return (
                <Chip
                  key={key}
                  label={WHOIS_COLUMN_FILTER_LABELS[key]}
                  value={summary.text}
                  title={`${WHOIS_COLUMN_FILTER_LABELS[key]}：${summary.title}`}
                  onRemove={() => clearColumnFilter(key)}
                />
              );
            })}
            <button className="btn btn-secondary btn-sm" type="button" onClick={clearAllFilters}>
              <Icon name="x" size={12} /> 清除全部
            </button>
          </div>
        ) : null}
        {columnFilter ? (
          <ColumnFilterPopover
            key={columnFilter}
            columnLabel={WHOIS_COLUMN_FILTER_LABELS[columnFilter]}
            fieldKey={columnFilter}
            anchorRef={activeFilterAnchorRef}
            narrow={isNarrow}
            options={columnFilterOptions(columnFilter)}
            selected={columnFilterValues(columnFilter)}
            onToggle={(id) => toggleColumnFilterValue(columnFilter, id)}
            onSelectionChange={(ids) => setColumnFilterValues(columnFilter, ids)}
            onClear={() => clearColumnFilter(columnFilter)}
            onClose={(reason) => closeColumnFilter(columnFilter, reason)}
            exportCount={filteredItems.length}
            onExportCounts={exportColumnCounts}
            onExportResults={
              running || exporting ? undefined : () => void exportFilteredFromPopover()
            }
            entityNoun="域名"
            resize={WHOIS_COLUMN_FILTER_RESIZE}
          />
        ) : null}
        {isNarrow && fallbackFilterOpen ? (
          <FilterGroupTabsPanel
            label={`筛选${label}`}
            groups={columnFilterGroups}
            onClose={closeFallbackFilter}
            onClearAll={clearAllColumnFilters}
            exportCount={filteredItems.length}
            onExportCounts={exportColumnCounts}
            onExportResults={
              running || exporting ? undefined : () => void exportFilteredFromPopover()
            }
            entityNoun="域名"
          />
        ) : null}
        {displayOpen ? (
          <DisplayPanel
            prefs={prefs}
            columns={WHOIS_RESULT_COLUMNS}
            optionalColumns={WHOIS_OPTIONAL_COLUMNS}
            icon="globe"
            fit={fit}
            fitUnavailableReason={
              filteredItems.length === 0 ? "当前没有可调整列宽的表格数据" : null
            }
            anchorRef={displayTriggerRef}
            onClose={() => setDisplayOpen(false)}
          />
        ) : null}
        <SelectionScopeMenu
          id={scopeMenuId}
          open={scopeOpen}
          anchorRef={scopeTriggerRef}
          onOpenChange={setScopeOpen}
          selectedCount={selectedCount}
          filteredCount={filteredItems.length}
          selectedInFilter={selectedInFilter}
          selectedOutside={selectedOutside}
          allFilteredSelected={allFilteredSelected}
          pageCount={pageDomains.length}
          selectedOnPage={selectedOnPage}
          busy={actionPending}
          busyReason="正在处理所选结果"
          pageEmptyReason="当前页没有可选择的域名"
          filteredEmptyReason="当前筛选没有可选择的域名"
          onToggleFiltered={toggleFilteredSelection}
          onInvertPage={invertPageSelection}
          onInvertFiltered={invertFilteredSelection}
          onSelectOnlyFiltered={selectOnlyFiltered}
        />
      </div>

      <WhoisResultTable
        items={pagination.items}
        prefs={prefs}
        activeDomain={activeDomain}
        onOpen={onOpen}
        selectedDomains={selectedDomains}
        pageAllSelected={pageAllSelected}
        pageSomeSelected={pageSomeSelected}
        onTogglePage={togglePageSelection}
        onToggleSelect={toggleRowSelection}
        selectionDisabled={actionPending}
        scrollRef={scrollRef}
        cardStyle={cardStyle}
        batchActive={bulkMode.batchActive}
        bulkBar={bulkBar}
        emptyState={emptyState}
        label={label}
        activeColumnFilter={columnFilter}
        columnFilterCounts={{
          status: filters.statuses.length,
          source: filters.sources.length,
        }}
        onToggleColumnFilter={toggleColumnFilter}
        onFilterButtonRef={registerFilterAnchor}
        tableRef={tableRef}
        onAutoFitColumn={(key) => fit.fitColumn(key)}
        footer={
          filteredItems.length > 0 ? (
            <TableFooter
              footerRef={setStickyFooterElement}
              summary={`第 ${pagination.start}–${pagination.end} 条，共 ${filteredItems.length} 条`}
              pageSize={{
                value: pageSize,
                options: LIST_PAGE_SIZE_OPTIONS,
                onChange: (size) => {
                  const next = parseListPageSize(String(size));
                  if (!next) return;
                  setPageSizeOverride(next);
                  setPage(1);
                },
              }}
              pagination={
                <TablePagination
                  page={pagination.page}
                  totalPages={pagination.totalPages}
                  label={`${label}分页`}
                  onPageChange={(next) => setPage(next)}
                />
              }
            />
          ) : null
        }
      />
    </div>
  );
}
