import {
  LIST_PAGE_SIZE_OPTIONS,
  MAX_WHOIS_HISTORY_DELETE,
  WHOIS_JOB_STATUSES,
  type WhoisBatchItem,
  type WhoisHistoryListQuery,
  type WhoisJobStatus,
} from "@domain-dashboard/shared";
import {
  type CSSProperties,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { useSearchParams } from "react-router";
import { ApiError, getWhoisHistorySelection, resolveWhoisHistorySelection } from "../api/client.js";
import {
  useClearWhoisHistory,
  useDeleteWhoisHistory,
  useDeleteWhoisHistoryBatch,
  useExportWhoisHistory,
  useSettings,
  useWhoisHistory,
  useWhoisHistoryJob,
} from "../api/queries.js";
import {
  type BulkGuideListState,
  bulkGuideDisabledReason,
  bulkGuideSubText,
} from "../lib/bulk-mode.js";
import { formatDateTime } from "../lib/format.js";
import { Icon } from "../lib/icons.js";
import { parseListPageSize, resolveDefaultListPageSize } from "../lib/list-page-size.js";
import {
  invertSelectionIds,
  removeSelectionIds,
  replaceSelectionIds,
  summarizeSelection,
  toggleSelectionIds,
} from "../lib/selection.js";
import {
  readStoredSelectionIds,
  WHOIS_HISTORY_SELECTION_STORAGE_KEY,
} from "../lib/selection-storage.js";
import { useWhoisResultTablePrefs } from "../lib/table-prefs.js";
import { useBulkMode } from "../lib/use-bulk-mode.js";
import { usePersistentSelectionIds } from "../lib/use-persistent-selection.js";
import { useStickyFooterHeight } from "../lib/use-sticky-footer-height.js";
import { Dialog } from "./Dialog.js";
import { EmptyState } from "./EmptyState.js";
import { useToast } from "./ToastProvider.js";
import { ActionLimitButton } from "./table/ActionLimitButton.js";
import {
  BulkActionBar,
  type BulkActionMenuItem,
  BulkActionTrigger,
} from "./table/BulkActionBar.js";
import { SelectionScopeMenu, SelectionScopeTrigger } from "./table/SelectionScopeMenu.js";
import { TableFooter } from "./table/TableFooter.js";
import { TablePagination } from "./table/TablePagination.js";
import { WhoisDetailDrawer } from "./WhoisDetailDrawer.js";
import { WhoisHistoryTable } from "./WhoisHistoryTable.js";
import { WhoisJobProgress } from "./WhoisJobProgress.js";
import { WhoisResultPanel } from "./WhoisResultPanel.js";
import { WHOIS_JOB_STATUS_LABELS, WhoisJobStatusBadge } from "./WhoisStatusBadge.js";

type DeleteConfirmState = { kind: "batch"; ids: string[] } | { kind: "clear" } | null;

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

function readPage(value: string | null): number {
  const page = Number(value ?? "1");
  return Number.isInteger(page) && page > 0 ? page : 1;
}

function readStatus(value: string | null): WhoisJobStatus | "" {
  return WHOIS_JOB_STATUSES.includes(value as WhoisJobStatus) ? (value as WhoisJobStatus) : "";
}

export function WhoisHistoryPanel({
  onBackfillDomains,
  onOpenInSingle,
  onGoBatch,
}: {
  onBackfillDomains: (domains: string[]) => void;
  onOpenInSingle: (domain: string) => void;
  onGoBatch: () => void;
}) {
  const [params, setParams] = useSearchParams();
  const jobId = params.get("historyJob");
  const historyPage = readPage(params.get("historyPage"));
  const explicitPageSize = parseListPageSize(params.get("historyPageSize"));
  const historyStatus = readStatus(params.get("historyStatus"));
  const historyQ = (params.get("historyQ") ?? "").trim();
  const filterActive = Boolean(historyQ || historyStatus);
  const filterSignature = `${historyQ}\u0000${historyStatus}`;
  const settingsQuery = useSettings();
  const pageSize = explicitPageSize ?? resolveDefaultListPageSize(settingsQuery.data);
  const listQuery = useWhoisHistory(
    {
      page: historyPage,
      pageSize,
      ...(historyStatus ? { status: historyStatus } : {}),
      ...(historyQ ? { q: historyQ } : {}),
    } satisfies WhoisHistoryListQuery,
    {
      enabled: !jobId && (explicitPageSize !== undefined || !settingsQuery.isPending),
    },
  );
  const batchDelete = useDeleteWhoisHistoryBatch();
  const clearMutation = useClearWhoisHistory();
  const { notify } = useToast();
  const restoredSelectionIdsRef = useRef<string[] | null>(null);
  if (restoredSelectionIdsRef.current === null) {
    restoredSelectionIdsRef.current = readStoredSelectionIds(WHOIS_HISTORY_SELECTION_STORAGE_KEY);
  }
  const [selectedIds, setSelectedIds] = usePersistentSelectionIds(
    WHOIS_HISTORY_SELECTION_STORAGE_KEY,
  );
  const [restoreStatus, setRestoreStatus] = useState<"idle" | "loading" | "error">(() =>
    (restoredSelectionIdsRef.current?.length ?? 0) > 0 ? "loading" : "idle",
  );
  const [restoreRetryNonce, setRestoreRetryNonce] = useState(0);
  const restoreAbortRef = useRef<AbortController | null>(null);
  const restoreRequestIdRef = useRef(0);
  const selectedIdsRef = useRef(selectedIds);
  selectedIdsRef.current = selectedIds;
  const [searchDraft, setSearchDraft] = useState(historyQ);
  const [confirm, setConfirm] = useState<DeleteConfirmState>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [selectionBusy, setSelectionBusy] = useState(false);
  const [selectionError, setSelectionError] = useState<string | null>(null);
  const [scopeOpen, setScopeOpen] = useState(false);
  const [resolvedSelection, setResolvedSelection] = useState<{
    signature: string;
    ids: string[];
  } | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [summaryRetryNonce, setSummaryRetryNonce] = useState(0);
  const selectionBusyRef = useRef(false);
  const selectionRequestIdRef = useRef(0);
  const selectionAbortRef = useRef<AbortController | null>(null);
  const filterSignatureRef = useRef(filterSignature);
  filterSignatureRef.current = filterSignature;
  const cancelRef = useRef<HTMLButtonElement>(null);
  const scopeTriggerRef = useRef<HTMLButtonElement>(null);
  const bulkInlineTriggerRef = useRef<HTMLButtonElement>(null);
  const searchInputId = useId();
  const scopeMenuId = useId();
  const bulkBarId = useId();
  const [setStickyFooterElement, stickyFooterHeight] = useStickyFooterHeight();
  const bulkMode = useBulkMode({
    selectedCount: selectedIds.size,
    inlineTriggerRef: bulkInlineTriggerRef,
  });

  const updateParams = useCallback(
    (values: Record<string, string | undefined>) => {
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          for (const [key, value] of Object.entries(values)) {
            if (value === undefined || value === "") next.delete(key);
            else next.set(key, value);
          }
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  const applySearch = useCallback(
    (value: string) => {
      updateParams({ historyQ: value.trim() || undefined, historyPage: "1" });
    },
    [updateParams],
  );

  useEffect(() => {
    setSearchDraft(historyQ);
  }, [historyQ]);

  useEffect(() => {
    const trimmed = searchDraft.trim();
    if (trimmed === historyQ) return undefined;
    const timer = window.setTimeout(() => applySearch(trimmed), 300);
    return () => window.clearTimeout(timer);
  }, [searchDraft, historyQ, applySearch]);

  const total = listQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(historyPage, totalPages);
  const items = useMemo(() => listQuery.data?.items ?? [], [listQuery.data]);

  useEffect(() => {
    if (!listQuery.data) return;
    if (historyPage > totalPages && historyPage !== 1) {
      updateParams({ historyPage: String(totalPages) });
    }
  }, [listQuery.data, historyPage, totalPages, updateParams]);

  const hasSelection = selectedIds.size > 0;
  const resolvedSignature = resolvedSelection?.signature;

  useEffect(() => {
    const requestIds =
      restoreRetryNonce === 0
        ? (restoredSelectionIdsRef.current ?? [])
        : [...selectedIdsRef.current];
    if (requestIds.length === 0) {
      setRestoreStatus("idle");
      return;
    }
    const controller = new AbortController();
    restoreAbortRef.current?.abort();
    restoreAbortRef.current = controller;
    const requestId = ++restoreRequestIdRef.current;
    setRestoreStatus("loading");
    void resolveWhoisHistorySelection(requestIds, controller.signal)
      .then((result) => {
        if (requestId !== restoreRequestIdRef.current || controller.signal.aborted) return;
        const existing = new Set(result.ids);
        const missing = new Set(requestIds.filter((id) => !existing.has(id)));
        setSelectedIds((current) => {
          if (missing.size === 0) return current;
          const next = removeSelectionIds(current, missing);
          return next.size === current.size ? current : next;
        });
        setRestoreStatus("idle");
      })
      .catch((error) => {
        if (requestId !== restoreRequestIdRef.current || controller.signal.aborted) return;
        if (error instanceof DOMException && error.name === "AbortError") return;
        setRestoreStatus("error");
      });
    return () => controller.abort();
  }, [restoreRetryNonce, setSelectedIds]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: 筛选签名变化时中止在途选择请求并重置忙态
  useEffect(() => {
    selectionAbortRef.current?.abort();
    selectionAbortRef.current = null;
    selectionRequestIdRef.current += 1;
    selectionBusyRef.current = false;
    setSelectionBusy(false);
    setSelectionError(null);
    setScopeOpen(false);
  }, [filterSignature]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: summaryRetryNonce 用于显式重试重新读取筛选范围
  useEffect(() => {
    if (!hasSelection || !filterActive) {
      setResolvedSelection(null);
      setSummaryLoading(false);
      setSummaryError(null);
      return;
    }
    if (resolvedSignature === filterSignature) return;
    const controller = new AbortController();
    setSummaryLoading(true);
    setSummaryError(null);
    void getWhoisHistorySelection(
      {
        ...(historyQ ? { q: historyQ } : {}),
        ...(historyStatus ? { status: historyStatus } : {}),
      },
      controller.signal,
    )
      .then((result) => {
        if (controller.signal.aborted) return;
        setResolvedSelection({ signature: filterSignature, ids: result.ids });
        setSummaryLoading(false);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setSummaryLoading(false);
        setSummaryError("读取当前筛选结果失败，请重试");
      });
    return () => controller.abort();
  }, [
    filterActive,
    filterSignature,
    historyQ,
    historyStatus,
    hasSelection,
    resolvedSignature,
    summaryRetryNonce,
  ]);

  if (jobId) {
    return (
      <WhoisHistoryDetail
        jobId={jobId}
        onBack={() => updateParams({ historyJob: undefined })}
        onBackfill={onBackfillDomains}
        onOpenInSingle={onOpenInSingle}
      />
    );
  }

  const hasFilters = filterActive;
  const pageIds = items.map((item) => item.id);
  const selectedOnPage = pageIds.filter((id) => selectedIds.has(id)).length;
  const allPageSelected = pageIds.length > 0 && selectedOnPage === pageIds.length;
  const somePageSelected = selectedOnPage > 0;
  const selectedCount = selectedIds.size;
  const deleting = batchDelete.isPending || clearMutation.isPending;
  const resolvedMatches = resolvedSignature === filterSignature;
  const summaryPending = filterActive && hasSelection && !resolvedMatches;
  const selectionSummary = filterActive
    ? resolvedMatches && resolvedSelection
      ? summarizeSelection(selectedIds, resolvedSelection.ids)
      : {
          total: selectedCount,
          inFilter: 0,
          outside: selectedCount,
          allFilteredSelected: false,
        }
    : {
        total: selectedCount,
        inFilter: selectedCount,
        outside: 0,
        allFilteredSelected: total > 0 && selectedCount >= total,
      };
  const restorePending = restoreStatus === "loading";
  const restoreFailed = restoreStatus === "error";
  const deleteOverLimit = selectedCount > MAX_WHOIS_HISTORY_DELETE;
  const deleteLimitReason = `单次最多删除 ${MAX_WHOIS_HISTORY_DELETE} 条，请缩小选择范围`;

  function cancelSelectionRestore() {
    restoreAbortRef.current?.abort();
    restoreAbortRef.current = null;
    restoreRequestIdRef.current += 1;
    setRestoreStatus("idle");
  }

  function retrySelectionRestore() {
    setRestoreStatus("loading");
    setRestoreRetryNonce((value) => value + 1);
  }

  function clearSelection(options: { focusEntry?: boolean } = {}) {
    cancelSelectionRestore();
    setSelectedIds(new Set());
    setSelectionError(null);
    if (options.focusEntry === false) bulkMode.reset();
    else bulkMode.resetAfterEmpty();
  }

  function toggleSelection(id: string) {
    if (deleting || selectionBusyRef.current) return;
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function togglePageSelection() {
    if (deleting || selectionBusyRef.current || pageIds.length === 0) return;
    setSelectedIds((current) => toggleSelectionIds(current, pageIds));
  }

  function invertPageSelection() {
    if (deleting || selectionBusyRef.current || pageIds.length === 0) return;
    setSelectedIds((current) => invertSelectionIds(current, pageIds));
  }

  type FilteredSelectionAction = "toggle" | "invert" | "only";

  async function runFilteredSelection(action: FilteredSelectionAction) {
    if (deleting || selectionBusyRef.current) return;
    const signatureSnapshot = filterSignature;
    const querySnapshot = {
      ...(historyQ ? { q: historyQ } : {}),
      ...(historyStatus ? { status: historyStatus } : {}),
    };
    const requestId = ++selectionRequestIdRef.current;
    selectionAbortRef.current?.abort();
    const controller = new AbortController();
    selectionAbortRef.current = controller;
    selectionBusyRef.current = true;
    setSelectionBusy(true);
    setSelectionError(null);
    try {
      const result = await getWhoisHistorySelection(querySnapshot, controller.signal);
      if (
        requestId !== selectionRequestIdRef.current ||
        signatureSnapshot !== filterSignatureRef.current
      ) {
        return;
      }
      setResolvedSelection({ signature: signatureSnapshot, ids: result.ids });
      setSummaryError(null);
      setSelectedIds((current) => {
        if (action === "toggle") return toggleSelectionIds(current, result.ids);
        if (action === "invert") return invertSelectionIds(current, result.ids);
        return replaceSelectionIds(result.ids);
      });
    } catch (error) {
      if (controller.signal.aborted || requestId !== selectionRequestIdRef.current) return;
      if (error instanceof DOMException && error.name === "AbortError") return;
      const message = errorMessage(error, "请稍后重试。");
      setSelectionError("读取当前筛选结果失败，请重试");
      notify("bad", "读取当前筛选结果失败", message);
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

  function retrySummary() {
    setSummaryError(null);
    setSummaryRetryNonce((value) => value + 1);
  }

  function openDetail(id: string) {
    clearSelection({ focusEntry: false });
    updateParams({ historyJob: id });
  }

  function requestBatchDelete() {
    if (selectedIds.size === 0 || selectedIds.size > MAX_WHOIS_HISTORY_DELETE) return;
    setConfirmError(null);
    setConfirm({ kind: "batch", ids: [...selectedIds] });
  }

  function requestClearAll() {
    setConfirmError(null);
    setConfirm({ kind: "clear" });
  }

  async function confirmDelete() {
    if (!confirm || deleting) return;
    const hadBulkMode = bulkMode.batchActive;
    setConfirmError(null);
    try {
      if (confirm.kind === "batch") {
        const result = await batchDelete.mutateAsync(confirm.ids);
        setSelectedIds(new Set());
        notify("ok", "已删除查询历史", `已删除 ${result.deleted} 条记录。`);
      } else {
        const result = await clearMutation.mutateAsync();
        setSelectedIds(new Set());
        notify("ok", "已清理查询历史", `已清理 ${result.deleted} 条记录。`);
      }
      if (hadBulkMode) bulkMode.resetAfterEmpty();
      else bulkMode.reset();
      setConfirm(null);
    } catch (error) {
      setConfirmError(errorMessage(error, "删除失败，请稍后重试。"));
    }
  }

  const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, total);
  const confirmTitle = confirm?.kind === "batch" ? "删除所选历史记录" : "清理全部查询历史";
  const listBusyReason = listQuery.isPending
    ? "正在读取查询历史…"
    : !listQuery.data && listQuery.isError
      ? "查询历史加载失败，请重试"
      : null;
  const summaryCountsText =
    restoreStatus === "idle" && (!filterActive || resolvedMatches)
      ? hasFilters || selectionSummary.outside > 0
        ? `当前筛选内 ${selectionSummary.inFilter} 条 · 筛选外 ${selectionSummary.outside} 条`
        : null
      : null;
  const bulkSubParts = [
    restorePending ? "正在校验已选记录…" : null,
    restoreFailed ? "恢复已选记录失败，请重试" : null,
    summaryCountsText,
    summaryPending && !summaryError ? "正在读取当前筛选范围…" : null,
    summaryError,
    selectionError,
    selectionBusy ? "正在读取当前筛选结果…" : null,
  ].filter((part): part is string => Boolean(part));
  function openSelectionScope() {
    setScopeOpen(true);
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

  const deleteDisabled = deleting || restoreStatus !== "idle" || deleteOverLimit;
  const deleteDisabledReason = deleteOverLimit
    ? deleteLimitReason
    : restorePending
      ? "正在校验已选记录，请稍候"
      : restoreFailed
        ? "恢复已选记录失败，请重试后再删除"
        : deleting
          ? "正在处理所选记录，请稍候"
          : null;
  const bulkMobileActions: BulkActionMenuItem[] = [
    ...(summaryError || restoreFailed
      ? [
          {
            id: "retry",
            label: "重试",
            icon: "refresh" as const,
            description: restoreFailed ? "重试校验已选记录" : "重试读取当前筛选范围",
            onSelect: () => {
              if (summaryError) retrySummary();
              if (restoreFailed) retrySelectionRestore();
            },
          },
        ]
      : []),
    {
      id: "clear-selection",
      label: "清除选择",
      icon: "x",
      disabled: deleting || selectionBusy,
      disabledReason: deleting
        ? "正在处理所选记录，请稍候"
        : selectionBusy
          ? "正在读取当前筛选结果…"
          : null,
      onSelect: () => clearSelection(),
    },
    {
      id: "delete-selected",
      label: `删除所选（${selectedCount}）`,
      icon: "trash",
      disabled: deleteDisabled,
      disabledReason: deleteDisabledReason,
      onSelect: requestBatchDelete,
    },
  ];
  const guideDisabledReason = bulkGuideDisabledReason("历史记录");
  const bulkGuideMobileActions: BulkActionMenuItem[] = [
    {
      id: "delete-selected",
      label: "删除所选（0）",
      icon: "trash",
      disabled: true,
      disabledReason: guideDisabledReason,
      onSelect: () => {},
    },
  ];
  const bulkGuideDesktopActions = (
    <ActionLimitButton
      className="btn btn-primary btn-sm"
      type="button"
      limitReason={guideDisabledReason}
      title={guideDisabledReason}
      onClick={() => {}}
    >
      <Icon name="trash" size={13} /> 删除所选（0）
    </ActionLimitButton>
  );
  const guideListState: BulkGuideListState =
    listQuery.isPending || (settingsQuery.isPending && explicitPageSize === undefined)
      ? "loading"
      : listQuery.isError && !listQuery.data
        ? "error"
        : items.length === 0
          ? "empty"
          : "ready";
  const guideSubText = bulkGuideSubText({ state: guideListState, objectNoun: "历史记录" });

  return (
    <div
      className={bulkMode.batchActive ? "page-with-bulk" : undefined}
      style={
        stickyFooterHeight > 0
          ? ({ "--sticky-footer-height": `${stickyFooterHeight}px` } as CSSProperties)
          : undefined
      }
    >
      <div className="toolbar-card">
        <div className="toolbar">
          <label className="search-field">
            <span className="sr-only">搜索查询历史</span>
            <Icon name="search" size={15} />
            <input
              id={searchInputId}
              type="search"
              placeholder="搜索域名或任务 ID"
              maxLength={200}
              value={searchDraft}
              onChange={(event) => setSearchDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  applySearch(searchDraft);
                }
              }}
            />
            {searchDraft ? (
              <button
                className="search-clear"
                type="button"
                aria-label="清除搜索"
                onClick={() => {
                  setSearchDraft("");
                  applySearch("");
                }}
              >
                <Icon name="x" size={14} />
              </button>
            ) : null}
          </label>
          <label className="bucket-select">
            <span className="sr-only">按状态筛选查询历史</span>
            <select
              className="select"
              aria-label="按状态筛选查询历史"
              value={historyStatus}
              style={{ width: 150 }}
              onChange={(event) =>
                updateParams({
                  historyStatus: event.target.value || undefined,
                  historyPage: "1",
                })
              }
            >
              <option value="">全部状态</option>
              {WHOIS_JOB_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {WHOIS_JOB_STATUS_LABELS[value]}
                </option>
              ))}
            </select>
          </label>
          <button
            className="btn btn-secondary"
            type="button"
            disabled={listQuery.isFetching}
            onClick={() => void listQuery.refetch()}
          >
            <Icon
              name={listQuery.isFetching ? "loader" : "refresh"}
              size={14}
              className={listQuery.isFetching ? "spin" : undefined}
            />
            {listQuery.isFetching ? "刷新中…" : "刷新"}
          </button>
          <div className="toolbar-spacer" />
          <span className="toolbar-count" role="status">
            共 {total.toLocaleString("zh-CN")} 条{hasFilters ? "（已筛选）" : ""}
          </span>
          <BulkActionTrigger
            buttonRef={bulkInlineTriggerRef}
            controlsId={bulkBarId}
            expanded={bulkMode.batchActive}
            className="btn btn-secondary"
            onClick={() => bulkMode.open("inline")}
          />
          <button
            className="btn btn-danger"
            type="button"
            disabled={deleting || (total === 0 && !hasFilters && listQuery.isSuccess)}
            onClick={requestClearAll}
          >
            <Icon name="trash" size={14} /> 清理全部
          </button>
        </div>
        <SelectionScopeMenu
          id={scopeMenuId}
          open={scopeOpen}
          anchorRef={scopeTriggerRef}
          onOpenChange={setScopeOpen}
          selectedCount={selectionSummary.total}
          filteredCount={total}
          selectedInFilter={selectionSummary.inFilter}
          selectedOutside={selectionSummary.outside}
          allFilteredSelected={selectionSummary.allFilteredSelected}
          pageCount={pageIds.length}
          selectedOnPage={selectedOnPage}
          filteredLoading={selectionBusy || summaryLoading || (summaryPending && !summaryError)}
          busy={
            deleting || Boolean(summaryError) || Boolean(listBusyReason) || restoreStatus !== "idle"
          }
          busyReason={
            restorePending
              ? "正在校验已选记录，请稍候"
              : restoreFailed
                ? "恢复已选记录失败，请重试"
                : (summaryError ??
                  (deleting ? "正在处理所选记录" : listBusyReason ? listBusyReason : undefined))
          }
          summaryText={
            restorePending
              ? "正在校验已选记录…"
              : restoreFailed
                ? "恢复已选记录失败，请重试"
                : undefined
          }
          pageEmptyReason="当前页没有可选择的历史记录"
          filteredEmptyReason="当前筛选没有可选择的记录"
          onToggleFiltered={toggleFilteredSelection}
          onInvertPage={invertPageSelection}
          onInvertFiltered={invertFilteredSelection}
          onSelectOnlyFiltered={selectOnlyFiltered}
        />
      </div>

      {listQuery.isError && listQuery.data ? (
        <div className="alert alert-warning" role="alert" style={{ marginBottom: 16 }}>
          <Icon name="alert" size={16} />
          <div>
            <strong>无法刷新查询历史</strong>，当前显示的是上次读取的结果。
            <div style={{ marginTop: 8 }}>
              <button
                className="btn btn-secondary btn-sm"
                type="button"
                disabled={listQuery.isFetching}
                onClick={() => void listQuery.refetch()}
              >
                <Icon name="refresh" size={13} /> 重试
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {listQuery.isPending || (settingsQuery.isPending && explicitPageSize === undefined) ? (
        <div className="callout" role="status">
          <Icon name="loader" size={14} className="spin" /> 正在读取查询历史…
        </div>
      ) : listQuery.isError && !listQuery.data ? (
        <div className="error-state">
          <span className="error-icon">
            <Icon name="alertCircle" size={20} />
          </span>
          <h3>查询历史加载失败</h3>
          <p>本地数据库暂时不可读，重试不会删除已有历史记录。</p>
          <button
            className="btn btn-primary"
            type="button"
            onClick={() => void listQuery.refetch()}
          >
            <Icon name="refresh" size={15} /> 重试
          </button>
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={hasFilters ? "search" : "clock"}
          title={hasFilters ? "没有匹配的查询历史" : "还没有查询历史"}
          description={
            hasFilters
              ? "当前搜索或状态筛选没有结果，可以清除筛选查看全部历史。"
              : "完成一次批量注册局查询后，任务摘要与结构化结果会保存在本地，服务重启后仍可查看。"
          }
          action={
            hasFilters ? (
              <button
                className="btn btn-primary"
                type="button"
                onClick={() => {
                  setSearchDraft("");
                  updateParams({
                    historyQ: undefined,
                    historyStatus: undefined,
                    historyPage: "1",
                  });
                }}
              >
                清除筛选
              </button>
            ) : (
              <button className="btn btn-primary" type="button" onClick={onGoBatch}>
                去批量查询
              </button>
            )
          }
        />
      ) : (
        <WhoisHistoryTable
          items={items}
          selectedIds={selectedIds}
          onToggleSelect={toggleSelection}
          pageAllSelected={allPageSelected}
          pageSomeSelected={somePageSelected}
          onTogglePage={togglePageSelection}
          onOpen={openDetail}
          batchActive={bulkMode.batchActive}
          footer={
            <TableFooter
              footerRef={setStickyFooterElement}
              summary={
                total === 0
                  ? "共 0 条记录"
                  : `第 ${start}–${end} 条，共 ${total.toLocaleString("zh-CN")} 条记录`
              }
              pageSize={{
                value: pageSize,
                options: LIST_PAGE_SIZE_OPTIONS,
                onChange: (size) =>
                  updateParams({
                    historyPageSize: String(size),
                    historyPage: "1",
                  }),
              }}
              pagination={
                <TablePagination
                  page={page}
                  totalPages={totalPages}
                  label="注册局查询历史分页"
                  onPageChange={(next) => updateParams({ historyPage: String(next) })}
                />
              }
            />
          }
        />
      )}

      <p className="meta-line" style={{ marginTop: 12 }}>
        <Icon name="info" size={14} /> 查询历史保存在本地
        SQLite，默认保留，不会自动清理；仅保存结构化公开结果与
        尝试路径，不保存原始响应与完整联系人对象。
      </p>

      {bulkMode.batchActive ? (
        <BulkActionBar
          id={bulkBarId}
          dockRef={bulkMode.dockRef}
          ariaLabel="注册局查询历史批量操作"
          countText={`已选 ${selectedCount} 条`}
          subParts={bulkSubParts}
          srText={`已选 ${selectedCount} 条${bulkSubParts.length > 0 ? ` · ${bulkSubParts.join(" · ")}` : ""}`}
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
              {summaryError || restoreFailed ? (
                <button
                  className="btn btn-secondary btn-sm"
                  type="button"
                  title={restoreFailed ? "重试校验已选记录" : "重试读取当前筛选范围"}
                  onClick={() => {
                    if (summaryError) retrySummary();
                    if (restoreFailed) retrySelectionRestore();
                  }}
                >
                  重试
                </button>
              ) : null}
              <button
                className="btn btn-secondary btn-sm"
                type="button"
                disabled={deleting || selectionBusy}
                onClick={() => clearSelection()}
              >
                清除选择
              </button>
              <ActionLimitButton
                className="btn btn-primary btn-sm"
                type="button"
                limitReason={deleteOverLimit ? deleteLimitReason : undefined}
                disabled={deleting || restoreStatus !== "idle"}
                title={
                  restorePending
                    ? "正在校验已选记录，请稍候"
                    : restoreFailed
                      ? "恢复已选记录失败，请重试后再删除"
                      : undefined
                }
                onClick={requestBatchDelete}
              >
                <Icon name="trash" size={13} /> 删除所选（{selectedCount}）
              </ActionLimitButton>
            </>
          }
        />
      ) : null}

      <Dialog
        open={confirm !== null}
        onClose={() => {
          if (!deleting) setConfirm(null);
        }}
        title={confirmTitle}
        subtitle="此操作不可恢复"
        width={520}
        initialFocusRef={cancelRef}
        footer={
          <>
            <button
              ref={cancelRef}
              className="btn btn-secondary"
              type="button"
              disabled={deleting}
              onClick={() => setConfirm(null)}
            >
              取消
            </button>
            <button
              className="btn btn-danger"
              type="button"
              disabled={deleting}
              aria-busy={deleting || undefined}
              onClick={() => void confirmDelete()}
            >
              {deleting ? (
                <>
                  <Icon name="loader" size={14} className="spin" /> 删除中…
                </>
              ) : confirm?.kind === "batch" ? (
                `删除 ${confirm.ids.length} 条记录`
              ) : (
                "清理全部历史"
              )}
            </button>
          </>
        }
      >
        {confirmError ? (
          <div className="alert alert-danger" role="alert" style={{ marginBottom: 12 }}>
            <Icon name="alertCircle" size={16} />
            <div>{confirmError}</div>
          </div>
        ) : null}
        {confirm?.kind === "batch" ? (
          <p>
            将删除所选 {confirm.ids.length}{" "}
            条历史任务及其逐域名结构化结果；域名、账号、设置与名称服务器审计数据不受影响。
          </p>
        ) : (
          <p>
            将删除本地保存的全部查询历史与逐域名结构化结果，不影响域名、账号、设置与名称服务器审计数据。运行中的任务需要完成后才能清理。
          </p>
        )}
      </Dialog>
    </div>
  );
}

function WhoisHistoryDetail({
  jobId,
  onBack,
  onBackfill,
  onOpenInSingle,
}: {
  jobId: string;
  onBack: () => void;
  onBackfill: (domains: string[]) => void;
  onOpenInSingle: (domain: string) => void;
}) {
  const jobQuery = useWhoisHistoryJob(jobId, true);
  const exportMutation = useExportWhoisHistory();
  const deleteMutation = useDeleteWhoisHistory();
  const prefs = useWhoisResultTablePrefs();
  const { notify } = useToast();
  const [detailItem, setDetailItem] = useState<WhoisBatchItem | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const job = jobQuery.data ?? null;

  async function exportCsv(domains?: string[]) {
    if (!job || exportMutation.isPending) return;
    try {
      const { filename } = await exportMutation.mutateAsync({ id: job.id, domains });
      notify("ok", "已导出历史查询结果", filename);
    } catch (error) {
      notify("bad", "导出失败", errorMessage(error, "请稍后重试。"));
    }
  }

  async function confirmDelete() {
    if (!job || deleteMutation.isPending) return;
    setDeleteError(null);
    try {
      await deleteMutation.mutateAsync(job.id);
      notify("ok", "已删除历史记录", `任务 ${job.id} 已从本地查询历史移除。`);
      setConfirmOpen(false);
      onBack();
    } catch (error) {
      setDeleteError(errorMessage(error, "删除失败，请稍后重试。"));
    }
  }

  if (jobQuery.isPending) {
    return (
      <div className="callout" role="status">
        <Icon name="loader" size={14} className="spin" /> 正在读取历史详情…
      </div>
    );
  }

  if (jobQuery.isError && !job) {
    const notFound = jobQuery.error instanceof ApiError && jobQuery.error.code === "NOT_FOUND";
    return (
      <div className="alert alert-danger" role="alert">
        <Icon name="alertCircle" size={16} />
        <div>
          <strong>{notFound ? "历史记录不存在或已删除" : "历史详情读取失败"}</strong>
          <br />
          {errorMessage(jobQuery.error, "请稍后重试。")}
          <div style={{ marginTop: 8, display: "flex", gap: 8, flexWrap: "wrap" }}>
            {!notFound ? (
              <button
                className="btn btn-secondary btn-sm"
                type="button"
                onClick={() => void jobQuery.refetch()}
              >
                <Icon name="refresh" size={13} /> 重试读取
              </button>
            ) : null}
            <button className="btn btn-secondary btn-sm" type="button" onClick={onBack}>
              <Icon name="arrowLeft" size={13} /> 返回历史列表
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!job) return null;
  const running = job.status === "running";

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div className="toolbar-card" style={{ marginBottom: 0 }}>
        <div className="toolbar">
          <button className="btn btn-secondary" type="button" onClick={onBack}>
            <Icon name="arrowLeft" size={14} /> 返回历史
          </button>
          <div className="toolbar-spacer" />
          <span className="toolbar-count mono" title={`任务 ID：${job.id}`}>
            任务 {job.id}
          </span>
          <button
            className="btn btn-secondary"
            type="button"
            onClick={() => onBackfill(job.items.map((item) => item.domain))}
          >
            <Icon name="rotate" size={14} /> 回填域名
          </button>
          <button
            className="btn btn-secondary"
            type="button"
            disabled={running || exportMutation.isPending}
            title={running ? "任务完成后才能导出 CSV" : undefined}
            onClick={() => void exportCsv()}
          >
            <Icon
              name={exportMutation.isPending ? "loader" : "fileDown"}
              size={14}
              className={exportMutation.isPending ? "spin" : undefined}
            />
            {exportMutation.isPending ? "正在导出…" : "导出全部 CSV"}
          </button>
          <button
            className="btn btn-danger"
            type="button"
            disabled={running || deleteMutation.isPending}
            title={running ? "任务完成后才能删除历史记录" : undefined}
            onClick={() => {
              setDeleteError(null);
              setConfirmOpen(true);
            }}
          >
            <Icon name="trash" size={14} /> 删除记录
          </button>
        </div>
        {running ? (
          <p
            className="field-help"
            style={{ marginTop: 8, display: "flex", alignItems: "center", gap: 6 }}
          >
            <WhoisJobStatusBadge status={job.status} /> 历史任务仍在运行，完成后才能导出或删除。
          </p>
        ) : null}
      </div>

      <WhoisJobProgress job={job} />

      <WhoisResultPanel
        key={job.id}
        jobKey={job.id}
        items={job.items}
        prefs={prefs}
        activeDomain={detailItem?.domain ?? null}
        onOpen={setDetailItem}
        label="注册局历史查询结果"
        running={running}
        exporting={exportMutation.isPending}
        onExportSelected={(domains) => exportCsv(domains)}
      />

      <WhoisDetailDrawer
        item={detailItem}
        onClose={() => setDetailItem(null)}
        onOpenInSingle={(domain) => {
          setDetailItem(null);
          onOpenInSingle(domain);
        }}
      />

      <Dialog
        open={confirmOpen}
        onClose={() => {
          if (!deleteMutation.isPending) setConfirmOpen(false);
        }}
        title="删除历史记录"
        subtitle="此操作不可恢复"
        width={520}
        initialFocusRef={cancelRef}
        footer={
          <>
            <button
              ref={cancelRef}
              className="btn btn-secondary"
              type="button"
              disabled={deleteMutation.isPending}
              onClick={() => setConfirmOpen(false)}
            >
              取消
            </button>
            <button
              className="btn btn-danger"
              type="button"
              disabled={deleteMutation.isPending}
              aria-busy={deleteMutation.isPending || undefined}
              onClick={() => void confirmDelete()}
            >
              {deleteMutation.isPending ? (
                <>
                  <Icon name="loader" size={14} className="spin" /> 删除中…
                </>
              ) : (
                "删除记录"
              )}
            </button>
          </>
        }
      >
        {deleteError ? (
          <div className="alert alert-danger" role="alert" style={{ marginBottom: 12 }}>
            <Icon name="alertCircle" size={16} />
            <div>{deleteError}</div>
          </div>
        ) : null}
        <p>
          将删除任务 <span className="mono">{job.id}</span>（创建于 {formatDateTime(job.createdAt)}
          ，共 {job.summary.total} 个域名）的本地历史与逐域名结果，不影响域名、账号与设置。
        </p>
      </Dialog>
    </div>
  );
}
