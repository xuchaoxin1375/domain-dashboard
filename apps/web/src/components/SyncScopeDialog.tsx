import {
  type AccountSummary,
  LIST_PAGE_SIZE_OPTIONS,
  type ListPageSize,
  type SyncRunSkipReason,
} from "@domain-dashboard/shared";
import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react";
import { useAccounts, useSettings } from "../api/queries.js";
import { formatDateTime, relativeTime } from "../lib/format.js";
import { Icon } from "../lib/icons.js";
import { buildInitialSyncRequest, selectAccountsPendingInitialSync } from "../lib/initial-sync.js";
import { parseListPageSize, resolveDefaultListPageSize } from "../lib/list-page-size.js";
import {
  accountSkipPreview,
  buildSyncScopeRequest,
  createSyncScopeFilterDraft,
  DEFAULT_SYNC_SCOPE_SORT,
  EMPTY_SYNC_SCOPE_FILTER_STATE,
  filterSyncScopeAccounts,
  paginateSyncScopeAccounts,
  removeSyncScopeFilterCondition,
  resolveSyncScopeSelectionIds,
  SYNC_SCOPE_FILTER_SPEC,
  type SyncScopeFilterDraft,
  type SyncScopeFilterState,
  type SyncScopeSortKey,
  type SyncScopeSortOrder,
  sortSyncScopeAccounts,
  summarizeSyncScope,
  syncScopeFilterDraftContainsSkipFresh,
  syncScopeFilterStateContainsSkipFresh,
  syncScopeFiltersActive,
  toggleSyncScopeSelection,
} from "../lib/sync-scope.js";
import { tableMinWidth } from "../lib/table-geometry.js";
import { SYNC_SCOPE_COLUMNS, type SyncScopeColumnKey } from "../lib/table-prefs.js";
import { useColumnWidths } from "../lib/use-column-widths.js";
import { AccountStatusCell } from "./AccountStatusCell.js";
import { Chip } from "./Chip.js";
import { Dialog } from "./Dialog.js";
import { ProviderBadge } from "./ProviderBadge.js";
import { useSyncRunContext } from "./SyncRunProvider.js";
import { ColumnResizer } from "./table/ColumnResizer.js";
import { FilterConditionChips } from "./table/FilterConditionChips.js";
import {
  FilterConditionsPanel,
  type FilterConditionsPanelCloseReason,
} from "./table/FilterConditionsPanel.js";
import { TableFooter } from "./table/TableFooter.js";
import { TablePagination } from "./table/TablePagination.js";
import { FillerBodyCell, FillerHeaderCell, ResizableColgroup } from "./table/TableParts.js";

const SELECT_COLUMN_WIDTH = 44;
const SYNC_SCOPE_FILTER_PANEL_ID = "sync-scope-filter-panel";
const SYNC_SCOPE_SKIP_FRESH_NOTE = "未启用全量刷新新鲜度阈值，因此“近期已同步”不会匹配任何账号。";
const SYNC_SCOPE_ACCOUNT_SEARCH_OVERLAP_NOTE =
  "工具栏搜索与“账号”条件同时生效，结果需同时满足两者。";

function previewReasonLabel(reason: SyncRunSkipReason | null): string {
  if (reason === "paused") return "手动跳过";
  if (reason === "auth_blocked") return "认证失败阻断";
  if (reason === "fresh") return "近期已同步";
  return "已跳过";
}

function primaryLabelFor(
  selectedCount: number,
  force: boolean,
  starting: boolean,
  filtersActive = false,
): string {
  if (starting) return "启动中…";
  if (selectedCount === 0) return force ? "强制同步" : "刷新所选账号";
  if (filtersActive) {
    return force
      ? `强制同步筛选出的 ${selectedCount} 个账号`
      : `刷新筛选出的 ${selectedCount} 个账号`;
  }
  return force ? `强制同步 ${selectedCount} 个账号` : `刷新 ${selectedCount} 个账号`;
}

export function SyncScopeDialog({
  open,
  onClose,
  initialAccountIds,
}: {
  open: boolean;
  onClose: () => void;
  initialAccountIds?: readonly string[];
}) {
  const accountsQuery = useAccounts();
  const settingsQuery = useSettings();
  const { run, starting, start } = useSyncRunContext();
  const accounts = useMemo(() => accountsQuery.data?.items ?? [], [accountsQuery.data]);
  const liveAccounts = useMemo(
    () => accounts.filter((account) => account.kind === "live"),
    [accounts],
  );
  const liveIds = useMemo(() => liveAccounts.map((account) => account.id), [liveAccounts]);
  const liveIdSet = useMemo(() => new Set(liveIds), [liveIds]);
  const pendingInitialSyncAccounts = useMemo(
    () => selectAccountsPendingInitialSync(liveAccounts),
    [liveAccounts],
  );
  const skipFreshMinutes = settingsQuery.data?.sync.skipFreshMinutes ?? 0;
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<SyncScopeFilterState>({
    ...EMPTY_SYNC_SCOPE_FILTER_STATE,
    conditions: [],
  });
  const [filterOpen, setFilterOpen] = useState(false);
  const [filterDraft, setFilterDraft] = useState<SyncScopeFilterDraft>(() =>
    createSyncScopeFilterDraft(EMPTY_SYNC_SCOPE_FILTER_STATE),
  );
  const [filterFocusConditionId, setFilterFocusConditionId] = useState<number | null>(null);
  const [filterPanelVersion, setFilterPanelVersion] = useState(0);
  const [onlySelected, setOnlySelected] = useState(false);
  const [sortKey, setSortKey] = useState<SyncScopeSortKey>(DEFAULT_SYNC_SCOPE_SORT.key);
  const [sortOrder, setSortOrder] = useState<SyncScopeSortOrder>(DEFAULT_SYNC_SCOPE_SORT.order);
  const [page, setPage] = useState(1);
  const [pageSizeOverride, setPageSizeOverride] = useState<ListPageSize | null>(null);
  const [force, setForce] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wasOpenRef = useRef(false);
  const initializedRef = useRef(false);
  const initialFocusRef = useRef<HTMLElement | null>(null);
  const filterTriggerRef = useRef<HTMLButtonElement>(null);
  const chipsRowRef = useRef<HTMLDivElement>(null);
  const stickyHeadRef = useRef<HTMLDivElement>(null);
  const tableScrollRef = useRef<HTMLElement>(null);
  const formStackRef = useRef<HTMLDivElement>(null);
  const pendingChipFocusRef = useRef<number | null>(null);
  const [tableFits, setTableFits] = useState(false);
  const [stickyHeadHeight, setStickyHeadHeight] = useState(0);
  const columns = SYNC_SCOPE_COLUMNS;
  const { widths, setWidth } = useColumnWidths("sync-scope-dialog:accounts", columns);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      initializedRef.current = false;
      setFilterOpen(false);
      return;
    }
    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      setForce(false);
      setError(null);
      setQuery("");
      setFilter({ ...EMPTY_SYNC_SCOPE_FILTER_STATE, conditions: [] });
      setFilterOpen(false);
      setFilterDraft(createSyncScopeFilterDraft(EMPTY_SYNC_SCOPE_FILTER_STATE));
      setFilterFocusConditionId(null);
      setOnlySelected(false);
      setSortKey(DEFAULT_SYNC_SCOPE_SORT.key);
      setSortOrder(DEFAULT_SYNC_SCOPE_SORT.order);
      setPage(1);
      setPageSizeOverride(null);
      const scrollBody = formStackRef.current?.closest<HTMLElement>(".modal-body");
      if (scrollBody) scrollBody.scrollTop = 0;
    }
    if (!initializedRef.current && liveIds.length > 0) {
      initializedRef.current = true;
      const presetIds = (initialAccountIds ?? []).filter((id) => liveIdSet.has(id));
      setSelectedIds(presetIds.length > 0 ? new Set(presetIds) : new Set(liveIds));
    }
  }, [open, liveIds, liveIdSet, initialAccountIds]);

  useEffect(() => {
    if (onlySelected && selectedIds.size === 0) setOnlySelected(false);
  }, [onlySelected, selectedIds]);

  useEffect(() => {
    if (!filterOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      setFilterOpen(false);
      window.requestAnimationFrame(() => filterTriggerRef.current?.focus());
    };
    document.addEventListener("keydown", handleKeyDown, true);
    return () => document.removeEventListener("keydown", handleKeyDown, true);
  }, [filterOpen]);

  useEffect(() => {
    const pendingIndex = pendingChipFocusRef.current;
    if (pendingIndex === null) return;
    pendingChipFocusRef.current = null;
    const remaining = filter.conditions.length;
    if (remaining > 0) {
      const chips = chipsRowRef.current?.querySelectorAll<HTMLElement>(
        ".filter-condition-chip .chip-edit",
      );
      const targetIndex = Math.min(pendingIndex, remaining - 1);
      chips?.[targetIndex]?.focus();
    } else {
      filterTriggerRef.current?.focus();
    }
  }, [filter]);

  const baseFilteredAccounts = useMemo(
    () =>
      sortSyncScopeAccounts(
        filterSyncScopeAccounts(liveAccounts, { query, filter }, skipFreshMinutes),
        sortKey,
        sortOrder,
        skipFreshMinutes,
      ),
    [liveAccounts, query, filter, skipFreshMinutes, sortKey, sortOrder],
  );
  const filteredAccounts = useMemo(
    () =>
      onlySelected
        ? baseFilteredAccounts.filter((account) => selectedIds.has(account.id))
        : baseFilteredAccounts,
    [baseFilteredAccounts, onlySelected, selectedIds],
  );
  const defaultListPageSize = resolveDefaultListPageSize(settingsQuery.data);
  const pageSize = pageSizeOverride ?? defaultListPageSize;
  const pageResult = paginateSyncScopeAccounts(filteredAccounts, page, pageSize);
  const pageAccounts = pageResult.items;
  const pageIds = pageAccounts.map((account) => account.id);
  useEffect(() => {
    if (page > pageResult.totalPages) setPage(pageResult.totalPages);
  }, [page, pageResult.totalPages]);
  const hasLiveAccounts =
    !accountsQuery.isPending && !accountsQuery.isError && liveAccounts.length > 0;
  const tableRendered = hasLiveAccounts && filteredAccounts.length > 0;
  useEffect(() => {
    if (!open || !hasLiveAccounts) {
      setStickyHeadHeight(0);
      return;
    }
    const head = stickyHeadRef.current;
    if (!head) {
      setStickyHeadHeight(0);
      return;
    }
    let disposed = false;
    let frame = 0;
    const measure = () => {
      if (disposed) return;
      const height = head.offsetHeight;
      if (height <= 0) return;
      setStickyHeadHeight((current) => (current === height ? current : height));
    };
    const schedule = () => {
      if (frame) window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        measure();
      });
    };
    measure();
    schedule();
    const resizeObserver =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(() => {
            measure();
          });
    resizeObserver?.observe(head, { box: "border-box" });
    window.addEventListener("resize", measure);
    const dialog = head.closest("dialog");
    let dialogObserver: MutationObserver | null = null;
    if (dialog && typeof MutationObserver !== "undefined") {
      dialogObserver = new MutationObserver(() => {
        measure();
        schedule();
      });
      dialogObserver.observe(dialog, { attributes: true, attributeFilter: ["open"] });
    }
    return () => {
      disposed = true;
      if (frame) window.cancelAnimationFrame(frame);
      resizeObserver?.disconnect();
      dialogObserver?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [open, hasLiveAccounts]);
  useEffect(() => {
    if (!open || !tableRendered) {
      setTableFits(false);
      return;
    }
    const scroll = tableScrollRef.current;
    const table = scroll?.querySelector<HTMLTableElement>("table");
    if (!scroll || !table) {
      setTableFits(false);
      return;
    }
    let disposed = false;
    let frame = 0;
    const measure = () => {
      if (disposed) return;
      const viewportWidth = scroll.clientWidth;
      const tableWidth = table.offsetWidth;
      if (viewportWidth <= 0 || tableWidth <= 0) return;
      const next = tableWidth <= viewportWidth + 1;
      setTableFits((current) => (current === next ? current : next));
    };
    const schedule = () => {
      if (frame) window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        measure();
      });
    };
    measure();
    schedule();
    const resizeObserver =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(() => {
            measure();
          });
    resizeObserver?.observe(scroll);
    resizeObserver?.observe(table);
    window.addEventListener("resize", measure);
    const dialog = scroll.closest("dialog");
    let dialogObserver: MutationObserver | null = null;
    if (dialog && typeof MutationObserver !== "undefined") {
      dialogObserver = new MutationObserver(() => {
        measure();
        schedule();
      });
      dialogObserver.observe(dialog, { attributes: true, attributeFilter: ["open"] });
    }
    return () => {
      disposed = true;
      if (frame) window.cancelAnimationFrame(frame);
      resizeObserver?.disconnect();
      dialogObserver?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [open, tableRendered]);
  const activeFilterCount = filter.conditions.length;
  const filtersActive = syncScopeFiltersActive(query, filter);
  const filterPanelNoticeParts: string[] = [];
  if (
    query.trim() &&
    (filterDraft.conditions.some((row) => row.field === "account") ||
      filter.conditions.some((condition) => condition.field === "account"))
  ) {
    filterPanelNoticeParts.push(SYNC_SCOPE_ACCOUNT_SEARCH_OVERLAP_NOTE);
  }
  if (
    skipFreshMinutes <= 0 &&
    (syncScopeFilterDraftContainsSkipFresh(filterDraft) ||
      syncScopeFilterStateContainsSkipFresh(filter))
  ) {
    filterPanelNoticeParts.push(SYNC_SCOPE_SKIP_FRESH_NOTE);
  }
  const filterPanelNotice =
    filterPanelNoticeParts.length > 0 ? filterPanelNoticeParts.join(" ") : undefined;
  const filteredIds = useMemo(
    () => filteredAccounts.map((account) => account.id),
    [filteredAccounts],
  );
  const summary = useMemo(
    () => summarizeSyncScope(accounts, selectedIds, skipFreshMinutes),
    [accounts, selectedIds, skipFreshMinutes],
  );
  const request = useMemo(
    () => buildSyncScopeRequest(accounts, selectedIds, force),
    [accounts, selectedIds, force],
  );
  const allFilteredSelected =
    filteredIds.length > 0 && filteredIds.every((id) => selectedIds.has(id));
  const allPageSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.has(id));
  const somePageSelected = pageIds.some((id) => selectedIds.has(id));
  const skipParts = [
    summary.skipCounts.paused > 0 ? `${summary.skipCounts.paused} 个手动跳过` : null,
    summary.skipCounts.auth_blocked > 0
      ? `${summary.skipCounts.auth_blocked} 个认证失败阻断`
      : null,
    summary.skipCounts.fresh > 0 ? `${summary.skipCounts.fresh} 个近期已同步` : null,
  ].filter(Boolean);
  const activeRun = run?.status === "running" ? run : null;
  const quickSyncBlockedReason = activeRun
    ? "同步任务进行中，可在同步面板查看进度或取消"
    : starting
      ? "正在启动同步任务，请稍候"
      : null;
  const primaryLabel = primaryLabelFor(summary.selectedCount, force, starting, filtersActive);
  const primaryDisabled = !request || starting || accountsQuery.isPending || accountsQuery.isError;
  const footerHint = accountsQuery.isPending
    ? "正在加载账号…"
    : accountsQuery.isError
      ? "账号列表加载失败，请重试。"
      : liveAccounts.length === 0
        ? "没有可同步的真实账号。"
        : summary.selectedCount === 0
          ? filtersActive && baseFilteredAccounts.length === 0
            ? "当前筛选结果为空，请调整筛选或清除筛选。"
            : "请选择至少一个账号。"
          : "";

  function handleClose() {
    if (starting) return;
    setFilterOpen(false);
    onClose();
  }

  async function submit() {
    if (!request || starting) return;
    setError(null);
    const run = await start(request, {
      onError: (message) => {
        setError(message);
        void accountsQuery.refetch();
      },
    });
    if (run) onClose();
  }

  async function syncNewAccounts() {
    if (quickSyncBlockedReason) return;
    const pendingRequest = buildInitialSyncRequest(pendingInitialSyncAccounts);
    if (!pendingRequest) return;
    setError(null);
    const started = await start(pendingRequest, {
      onError: (message) => setError(message),
    });
    if (started) onClose();
  }

  function selectionForScope(nextQuery: string, nextFilter: SyncScopeFilterState): Set<string> {
    const active = syncScopeFiltersActive(nextQuery, nextFilter);
    const filteredIds = active
      ? filterSyncScopeAccounts(
          liveAccounts,
          { query: nextQuery, filter: nextFilter },
          skipFreshMinutes,
        ).map((account) => account.id)
      : [];
    return new Set(resolveSyncScopeSelectionIds(liveIds, filteredIds, active));
  }

  function updateQuery(value: string) {
    setQuery(value);
    setSelectedIds(selectionForScope(value, filter));
    setPage(1);
    setError(null);
  }

  function applyFilterState(next: SyncScopeFilterState) {
    setFilter(next);
    setSelectedIds(selectionForScope(query, next));
    setPage(1);
    setError(null);
    closeFilterPanel("close");
  }

  function resetFilters(focusSearch = false) {
    setQuery("");
    setFilter({ ...EMPTY_SYNC_SCOPE_FILTER_STATE, conditions: [] });
    setSelectedIds(new Set(liveIds));
    setFilterDraft(createSyncScopeFilterDraft(EMPTY_SYNC_SCOPE_FILTER_STATE));
    setFilterFocusConditionId(null);
    setFilterOpen(false);
    setOnlySelected(false);
    setPage(1);
    setError(null);
    if (focusSearch) {
      window.requestAnimationFrame(() => initialFocusRef.current?.focus());
    }
  }

  function openFilterPanel() {
    if (filterOpen) {
      setFilterOpen(false);
      return;
    }
    setFilterDraft(createSyncScopeFilterDraft(filter));
    setFilterFocusConditionId(null);
    setFilterPanelVersion((value) => value + 1);
    setFilterOpen(true);
  }

  function openFilterFromChip(index: number) {
    const draft = createSyncScopeFilterDraft(filter);
    const target = draft.conditions[Math.min(index, draft.conditions.length - 1)];
    setFilterDraft(draft);
    setFilterFocusConditionId(target?.id ?? null);
    setFilterPanelVersion((value) => value + 1);
    setFilterOpen(true);
  }

  function closeFilterPanel(reason?: FilterConditionsPanelCloseReason) {
    setFilterOpen(false);
    if (reason !== "outside") {
      window.requestAnimationFrame(() => filterTriggerRef.current?.focus());
    }
  }

  function clearAppliedFromPanel() {
    setError(null);
    const empty = { ...EMPTY_SYNC_SCOPE_FILTER_STATE, conditions: [] };
    setFilter(empty);
    setSelectedIds(selectionForScope(query, empty));
    setFilterDraft(createSyncScopeFilterDraft(EMPTY_SYNC_SCOPE_FILTER_STATE));
    setPage(1);
  }

  function removeConditionAt(index: number) {
    setError(null);
    const next = removeSyncScopeFilterCondition(filter, index);
    setFilter(next);
    setSelectedIds(selectionForScope(query, next));
    setPage(1);
    if (filterOpen) {
      setFilterDraft(createSyncScopeFilterDraft(next));
      setFilterFocusConditionId(null);
      setFilterPanelVersion((value) => value + 1);
      return;
    }
    pendingChipFocusRef.current = index;
  }

  function sortBy(key: SyncScopeSortKey) {
    setPage(1);
    if (sortKey === key) {
      setSortOrder((current) => (current === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortOrder("asc");
    }
  }

  function changePageSize(size: number) {
    const next = parseListPageSize(String(size));
    if (!next) return;
    setPageSizeOverride(next);
    setPage(1);
    setError(null);
  }

  function toggleFilteredSelection() {
    setSelectedIds((current) => toggleSyncScopeSelection(current, filteredIds));
    setError(null);
  }

  function togglePageSelection() {
    if (pageIds.length === 0) return;
    setSelectedIds((current) => toggleSyncScopeSelection(current, pageIds));
    setError(null);
  }

  function clearSelection() {
    setSelectedIds(new Set());
    setError(null);
  }

  function toggleAccount(accountId: string) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(accountId)) next.delete(accountId);
      else next.add(accountId);
      return next;
    });
    setError(null);
  }

  function renderCell(account: AccountSummary, key: SyncScopeColumnKey) {
    switch (key) {
      case "account":
        return (
          <td key={key}>
            <div className="account-name-copy">
              <strong title={account.label}>{account.label}</strong>
              <span title={account.id}>{account.id}</span>
            </div>
          </td>
        );
      case "provider":
        return (
          <td key={key}>
            <ProviderBadge provider={account.provider} />
          </td>
        );
      case "status":
        return (
          <td key={key}>
            <AccountStatusCell account={account} />
          </td>
        );
      case "domainCount":
        return (
          <td key={key} className="mono">
            {account.domainCount.toLocaleString("zh-CN")}
          </td>
        );
      case "lastSync": {
        const exact = formatDateTime(account.lastListSyncAt);
        return (
          <td key={key} className="expiry-cell truncate" title={`上次同步：${exact}`}>
            {account.lastListSyncAt ? (
              <>
                <span>{relativeTime(account.lastListSyncAt)}</span>
                <span className="expiry-relative">{exact}</span>
              </>
            ) : (
              "从未同步"
            )}
          </td>
        );
      }
      case "skipPreview": {
        const previewReason = accountSkipPreview(account, skipFreshMinutes);
        if (!previewReason) {
          return (
            <td key={key}>
              <span className="sync-scope-clear">不会跳过</span>
            </td>
          );
        }
        if (force) {
          return (
            <td key={key}>
              <span className="sync-scope-force-tag">
                将强制 · {previewReasonLabel(previewReason)}
              </span>
            </td>
          );
        }
        return (
          <td key={key}>
            <span className="sync-scope-skip">将跳过 · {previewReasonLabel(previewReason)}</span>
          </td>
        );
      }
    }
  }

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      title="选择同步范围"
      subtitle="只刷新所选账号的域名列表，不修改 DNS 或名称服务器。"
      width={1040}
      className={`sync-scope-dialog${tableFits ? " is-table-fit" : ""}`}
      initialFocusRef={initialFocusRef}
      footer={
        <>
          <div className="sync-scope-footer-leading">
            <label className="check-row sync-scope-force-option">
              <input
                type="checkbox"
                checked={force}
                onChange={(event) => {
                  setForce(event.target.checked);
                  setError(null);
                }}
              />
              <span className="sync-scope-force-copy">
                <strong>强制同步所选账号</strong>
                <span className="sync-scope-force-help">忽略跳过规则与新鲜度阈值</span>
              </span>
            </label>
            {footerHint ? (
              <span className="field-help sync-scope-footer-hint">{footerHint}</span>
            ) : null}
          </div>
          <button className="btn btn-ghost" type="button" onClick={handleClose} disabled={starting}>
            取消
          </button>
          <button
            className="btn btn-primary"
            type="button"
            onClick={() => void submit()}
            disabled={primaryDisabled}
          >
            {starting ? (
              <>
                <Icon name="loader" size={14} className="spin" /> 启动中…
              </>
            ) : (
              <>
                <Icon name="refresh" size={14} /> {primaryLabel}
              </>
            )}
          </button>
        </>
      }
    >
      <div
        ref={formStackRef}
        className="form-stack"
        style={{ "--sync-scope-sticky-head-height": `${stickyHeadHeight}px` } as CSSProperties}
      >
        {accountsQuery.isPending ? (
          <div className="sync-scope-state" role="status">
            <Icon name="loader" size={16} className="spin" /> 正在加载账号…
          </div>
        ) : accountsQuery.isError ? (
          <div className="alert alert-danger" role="alert">
            <Icon name="alertCircle" size={16} />
            <div>
              <strong>账号列表加载失败</strong>
              <br />
              无法读取本地账号，请重试；不会修改已有账号或域名数据。
            </div>
            <button
              className="btn btn-secondary btn-sm alert-action"
              type="button"
              onClick={() => void accountsQuery.refetch()}
            >
              <Icon name="refresh" size={13} /> 重试
            </button>
          </div>
        ) : liveAccounts.length === 0 ? (
          <div className="sync-scope-state">没有可同步的真实账号。</div>
        ) : (
          <>
            <div className="sync-scope-sticky-head" ref={stickyHeadRef}>
              <div className="sync-scope-summary">
                <div aria-live="polite">
                  <strong>
                    已选 {summary.selectedCount} / {liveAccounts.length} 个账号
                  </strong>
                  <span>
                    本地域名 {summary.domainCount.toLocaleString("zh-CN")} 个
                    {filtersActive
                      ? ` · 当前筛选范围 ${baseFilteredAccounts.length} 个（已选 ${summary.selectedCount} 个）`
                      : ""}
                  </span>
                </div>
                <div className="sync-scope-summary-actions">
                  {pendingInitialSyncAccounts.length > 0 ? (
                    <button
                      className="btn btn-secondary btn-sm"
                      type="button"
                      disabled={Boolean(quickSyncBlockedReason)}
                      title={
                        quickSyncBlockedReason ??
                        `立即同步 ${pendingInitialSyncAccounts.length} 个从未同步的新账号；不受当前筛选影响，不修改 DNS 或名称服务器`
                      }
                      onClick={() => void syncNewAccounts()}
                    >
                      <Icon
                        name={starting ? "loader" : "refresh"}
                        size={13}
                        className={starting ? "spin" : undefined}
                      />{" "}
                      {starting ? "启动中…" : `同步新账号（${pendingInitialSyncAccounts.length}）`}
                    </button>
                  ) : null}
                  <button
                    className="btn btn-secondary btn-sm"
                    type="button"
                    aria-pressed={onlySelected}
                    disabled={summary.selectedCount === 0}
                    onClick={() => {
                      setOnlySelected((value) => !value);
                      setPage(1);
                      setError(null);
                    }}
                  >
                    {onlySelected ? "显示全部" : `仅看已选（${summary.selectedCount}）`}
                  </button>
                  {filteredAccounts.length > 0 && !allFilteredSelected ? (
                    <button
                      className="btn btn-secondary btn-sm"
                      type="button"
                      title="选择当前筛选结果中的全部账号，不受分页影响"
                      onClick={toggleFilteredSelection}
                    >
                      全选当前结果（{filteredAccounts.length}）
                    </button>
                  ) : null}
                  <button
                    className="btn btn-secondary btn-sm"
                    type="button"
                    disabled={summary.selectedCount === 0}
                    onClick={clearSelection}
                  >
                    清空已选
                  </button>
                </div>
              </div>
              <div className="sync-scope-filter-area">
                <search className="toolbar sync-scope-filters" aria-label="搜索与条件筛选同步账号">
                  <label className="search-field">
                    <span className="sr-only">搜索账号标签或 ID</span>
                    <Icon name="search" size={15} />
                    <input
                      ref={(element) => {
                        initialFocusRef.current = element;
                      }}
                      type="search"
                      placeholder="搜索账号标签或 ID"
                      value={query}
                      onChange={(event) => updateQuery(event.target.value)}
                    />
                    {query ? (
                      <button
                        className="search-clear"
                        type="button"
                        aria-label="清除搜索"
                        onClick={() => {
                          updateQuery("");
                          window.requestAnimationFrame(() => initialFocusRef.current?.focus());
                        }}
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
                    aria-controls={SYNC_SCOPE_FILTER_PANEL_ID}
                    aria-label={
                      activeFilterCount > 0
                        ? `条件筛选，${activeFilterCount} 条条件已生效`
                        : "条件筛选"
                    }
                    title="按字段、操作符和值组合筛选同步账号"
                    onClick={openFilterPanel}
                  >
                    <Icon name="filter" size={15} /> 条件筛选
                    {activeFilterCount > 0 ? (
                      <span className="filter-trigger-count" aria-hidden="true">
                        {activeFilterCount}
                      </span>
                    ) : null}
                  </button>
                  <div className="toolbar-spacer" />
                  <span className="toolbar-count" role="status" aria-live="polite">
                    筛选出 {filteredAccounts.length} / {liveAccounts.length} 个账号
                  </span>
                </search>
                {filtersActive ? (
                  <div className="chips-row" ref={chipsRowRef}>
                    {query ? (
                      <Chip
                        label="搜索"
                        value={query}
                        onRemove={() => {
                          updateQuery("");
                          window.requestAnimationFrame(() => initialFocusRef.current?.focus());
                        }}
                      />
                    ) : null}
                    {activeFilterCount > 0 ? (
                      <FilterConditionChips
                        state={filter}
                        spec={SYNC_SCOPE_FILTER_SPEC}
                        onEdit={openFilterFromChip}
                        onRemove={removeConditionAt}
                        onClearAll={clearAppliedFromPanel}
                        showClearAll={false}
                      />
                    ) : null}
                    <button
                      className="btn btn-secondary btn-sm"
                      type="button"
                      onClick={() => resetFilters(true)}
                    >
                      <Icon name="x" size={12} /> 清除全部
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
            {filterOpen ? (
              <FilterConditionsPanel
                key={filterPanelVersion}
                anchorRef={filterTriggerRef}
                spec={SYNC_SCOPE_FILTER_SPEC}
                panelId={SYNC_SCOPE_FILTER_PANEL_ID}
                title="筛选账号"
                draft={filterDraft}
                appliedCount={activeFilterCount}
                focusConditionId={filterFocusConditionId}
                notice={filterPanelNotice}
                onChange={setFilterDraft}
                onApply={applyFilterState}
                onClearAll={clearAppliedFromPanel}
                onClose={closeFilterPanel}
              />
            ) : null}
            {error ? (
              <div className="alert alert-danger" role="alert">
                <Icon name="alertCircle" size={16} />
                <div>
                  <strong>无法开始同步</strong>
                  <br />
                  {error}
                </div>
              </div>
            ) : null}
            {!force && summary.skipTotal > 0 ? (
              <p className="callout sync-scope-note">
                按当前跳过规则，已选账号中预计跳过 {summary.skipTotal} 个账号：
                {skipParts.join("，")}。实际结果以服务端为准。
              </p>
            ) : null}
            {force ? (
              <div className="callout sync-scope-risk" role="status">
                <Icon name="alert" size={16} />
                <div>
                  <strong>强制同步已开启</strong>
                  <br />
                  将忽略手动跳过、认证失败阻断与新鲜度阈值，直接请求注册商；认证失败账号可能再次失败。
                  <br />
                  {summary.skipTotal > 0
                    ? `所选账号中 ${summary.skipTotal} 个原本会跳过：${skipParts.join("，")}。`
                    : "所选账号均不会触发跳过规则。"}
                </div>
              </div>
            ) : null}
            {filteredAccounts.length === 0 ? (
              <div className="sync-scope-empty" role="status">
                <span className="sync-scope-empty-icon">
                  <Icon name="search" size={18} />
                </span>
                <div>
                  <strong>没有符合筛选条件的账号</strong>
                  <span>
                    调整搜索、条件筛选或“仅看已选”条件，或清除全部筛选查看全部 live 账号。
                  </span>
                </div>
                <button
                  className="btn btn-secondary btn-sm"
                  type="button"
                  onClick={() => resetFilters(true)}
                >
                  清除全部筛选
                </button>
              </div>
            ) : (
              <div className="table-card">
                <section
                  ref={tableScrollRef}
                  className="table-scroll"
                  // biome-ignore lint/a11y/noNoninteractiveTabindex: horizontally scrollable table region must be keyboard reachable
                  tabIndex={0}
                  aria-label={tableFits ? "可同步账号列表" : "可同步账号列表，可横向滚动"}
                >
                  <table
                    className="data-table sync-scope-table"
                    style={{
                      minWidth: tableMinWidth(columns, widths, SELECT_COLUMN_WIDTH),
                    }}
                  >
                    <caption className="sr-only">
                      live 账号列表，支持搜索与条件筛选账号标签/ID、注册商、账号状态与跳过预览
                    </caption>
                    <ResizableColgroup
                      columns={columns}
                      widths={widths}
                      leadingWidth={SELECT_COLUMN_WIDTH}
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
                              if (element) {
                                element.indeterminate = somePageSelected && !allPageSelected;
                              }
                            }}
                            onChange={togglePageSelection}
                          />
                        </th>
                        {columns.map((column, index) => {
                          const width = widths[column.key] ?? column.width;
                          const active = sortKey === column.key;
                          const ariaSort = active
                            ? sortOrder === "asc"
                              ? "ascending"
                              : "descending"
                            : "none";
                          return (
                            <th
                              key={column.key}
                              scope="col"
                              className="data-col"
                              style={{ width }}
                              aria-sort={ariaSort}
                            >
                              <div className="th-head">
                                <button
                                  className="th-sort"
                                  type="button"
                                  onClick={() => sortBy(column.key)}
                                  aria-label={`按${column.label}${
                                    active && sortOrder === "asc" ? "降序" : "升序"
                                  }排序`}
                                >
                                  <span className="th-label" title={column.label}>
                                    {column.label}
                                  </span>
                                  <span className={`sort-icon ${active ? "active" : ""}`}>
                                    <Icon
                                      name={
                                        active && sortOrder === "asc" ? "chevronUp" : "chevronDown"
                                      }
                                      size={13}
                                    />
                                  </span>
                                </button>
                              </div>
                              <ColumnResizer
                                label={column.label}
                                width={width}
                                min={column.min}
                                max={column.max}
                                defaultWidth={column.width}
                                onChange={(value) => setWidth(column.key, value)}
                                isLast={index === columns.length - 1}
                              />
                            </th>
                          );
                        })}
                        <FillerHeaderCell />
                      </tr>
                    </thead>
                    <tbody>
                      {pageAccounts.map((account) => {
                        const selected = selectedIds.has(account.id);
                        return (
                          <tr key={account.id} className={selected ? "is-selected" : undefined}>
                            <td className="col-check">
                              <input
                                className="row-check"
                                type="checkbox"
                                aria-label={`选择账号 ${account.label}`}
                                checked={selected}
                                onChange={() => toggleAccount(account.id)}
                              />
                            </td>
                            {columns.map((column) => renderCell(account, column.key))}
                            <FillerBodyCell />
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </section>
                <TableFooter
                  summary={
                    <>
                      第 {pageResult.start}–{pageResult.end} 条，共{" "}
                      {pageResult.total.toLocaleString("zh-CN")} 个账号
                    </>
                  }
                  pageSize={{
                    value: pageSize,
                    options: LIST_PAGE_SIZE_OPTIONS,
                    onChange: changePageSize,
                  }}
                  pagination={
                    <TablePagination
                      page={pageResult.page}
                      totalPages={pageResult.totalPages}
                      label="同步范围账号分页"
                      onPageChange={setPage}
                    />
                  }
                />
              </div>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}
