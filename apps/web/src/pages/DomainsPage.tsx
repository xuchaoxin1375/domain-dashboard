import {
  DEFAULT_IGNORE_AUTH_FAILED_ACCOUNTS,
  DOMAIN_ACCOUNT_DISPLAY_STATUSES,
  DOMAIN_ACCOUNT_STATUS_LABELS,
  DOMAIN_BUCKET_FILTERS,
  DOMAIN_BUCKET_LABELS,
  type DomainAccountDisplayStatus,
  type DomainBucketFilter,
  type DomainListQuery,
  type DomainSort,
  type DomainSummary,
  LIST_PAGE_SIZE_OPTIONS,
  type ListPageSize,
  NORMALIZED_STATUSES,
  PROVIDER_LABELS,
  PROVIDERS,
  resolveDomainAccountDisplayStatus,
  type SortOrder,
  STATUS_LABELS,
  STATUS_ORDER,
} from "@domain-dashboard/shared";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import type { DomainExportFormat } from "../api/client.js";
import {
  useAccounts,
  useDomains,
  useExportDomains,
  useSettings,
  useStats,
} from "../api/queries.js";
import type { PopoverDismissReason } from "../components/AnchoredPopover.js";
import { Dialog } from "../components/Dialog.js";
import { DisplayPanel } from "../components/DisplayPanel.js";
import { DomainDrawer } from "../components/DomainDrawer.js";
import { DomainListPasteDialog } from "../components/DomainListPasteDialog.js";
import { DomainTable } from "../components/DomainTable.js";
import { EmptyState } from "../components/EmptyState.js";
import { FilterPanel } from "../components/FilterPanel.js";
import { LoadingScreen } from "../components/LoadingScreen.js";
import { PageHeader } from "../components/PageHeader.js";
import { ProviderBadge } from "../components/ProviderBadge.js";
import { SplitButton } from "../components/SplitButton.js";
import { useToast } from "../components/ToastProvider.js";
import type { RowContextMenuEntry } from "../components/table/RowContextMenu.js";
import { accountDataLabel } from "../lib/accounts.js";
import { relativeTime } from "../lib/format.js";
import { Icon } from "../lib/icons.js";
import { parseListPageSize, resolveDefaultListPageSize } from "../lib/list-page-size.js";
import { OPTIONAL_COLUMNS, TABLE_COLUMNS, useTablePrefs } from "../lib/table-prefs.js";
import { useMediaQuery } from "../lib/use-media.js";

const EXPORT_FORMAT_LABELS: Record<DomainExportFormat, string> = {
  xlsx: "XLSX",
  csv: "CSV",
};
const EXPIRY_FILTER_OPTIONS = ["expired", "7d", "14d", "30d"] as const;
const FILTER_TOAST_KEY = "domains-filter-result";
const ATTENTION_STATUSES = new Set([
  "expired",
  "expiring",
  "suspended",
  "redemption",
  "grace",
  "pending_verification",
]);

function readBucket(params: URLSearchParams): DomainBucketFilter | undefined {
  const value = params.get("bucket");
  return DOMAIN_BUCKET_FILTERS.includes(value as DomainBucketFilter)
    ? (value as DomainBucketFilter)
    : undefined;
}

function expiryLabel(value: string): string {
  if (value === "expired") return "已过期";
  if (value === "grace") return "宽限期";
  if (value === "redemption") return "赎回期";
  return value.endsWith("d") ? `${value.slice(0, -1)} 天内` : value;
}

function readAccountDisplayStatus(params: URLSearchParams): DomainAccountDisplayStatus | undefined {
  const value = params.get("accountDisplayStatus");
  return DOMAIN_ACCOUNT_DISPLAY_STATUSES.includes(value as DomainAccountDisplayStatus)
    ? (value as DomainAccountDisplayStatus)
    : undefined;
}

function readFilters(params: URLSearchParams, defaultPageSize: ListPageSize): DomainListQuery {
  return {
    q: params.get("q") ?? "",
    provider: (params.get("provider") as DomainListQuery["provider"]) ?? undefined,
    accountId: params.get("accountId") ?? undefined,
    accountDisplayStatus: readAccountDisplayStatus(params),
    status: (params.get("status") as DomainListQuery["status"]) ?? undefined,
    expiry: (params.get("expiry") as DomainListQuery["expiry"]) ?? undefined,
    attention: (params.get("attention") as DomainListQuery["attention"]) ?? undefined,
    bucket: readBucket(params),
    sort: (params.get("sort") as DomainSort) ?? "name",
    order: (params.get("order") as SortOrder) ?? "asc",
    page: Math.max(1, Number(params.get("page") ?? "1") || 1),
    pageSize: parseListPageSize(params.get("pageSize")) ?? defaultPageSize,
  };
}

function matchesClientFilters(
  domain: DomainSummary,
  filters: DomainListQuery,
  ignoreAuthFailedAccounts: boolean,
): boolean {
  const now = Date.now();
  if (filters.q) {
    const query = filters.q.toLowerCase();
    const name = domain.name.toLowerCase();
    const unicode = domain.unicodeName?.toLowerCase() ?? "";
    if (!name.includes(query) && !unicode.includes(query)) return false;
  }
  if (filters.provider && domain.provider !== filters.provider) return false;
  if (filters.accountId && domain.accountId !== filters.accountId) return false;
  if (
    filters.accountDisplayStatus &&
    resolveDomainAccountDisplayStatus(domain.accountStatus, domain.accountBlocked) !==
      filters.accountDisplayStatus
  ) {
    return false;
  }
  const bucket = filters.bucket ?? (ignoreAuthFailedAccounts ? "active" : "all");
  if (bucket === "active" && domain.accountBlocked) return false;
  if (bucket === "account_blocked" && !domain.accountBlocked) return false;
  if (bucket === "stopped") {
    if (!domain.stopped) return false;
    if (ignoreAuthFailedAccounts && domain.accountBlocked) return false;
  }
  if (filters.status && domain.statusNorm !== filters.status) return false;
  if (filters.attention && !ATTENTION_STATUSES.has(domain.statusNorm)) return false;
  if (filters.expiry && filters.expiry !== "all") {
    const expires = domain.expiresAt ? Date.parse(domain.expiresAt) : null;
    if (filters.expiry === "expired") {
      if (domain.statusNorm !== "expired" && !(expires !== null && expires < now)) return false;
    } else if (filters.expiry === "grace" || filters.expiry === "redemption") {
      if (domain.statusNorm !== filters.expiry) return false;
    } else {
      const days = Number.parseInt(filters.expiry, 10);
      if (
        domain.statusNorm !== "expiring" ||
        expires === null ||
        expires < now ||
        expires > now + days * 86_400_000
      ) {
        return false;
      }
    }
  }
  return true;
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
  const [params, setParams] = useSearchParams();
  const settingsQuery = useSettings();
  const defaultListPageSize = resolveDefaultListPageSize(settingsQuery.data);
  const filters = useMemo(
    () => readFilters(params, defaultListPageSize),
    [params, defaultListPageSize],
  );
  const query = useDomains(filters, { enabled: !settingsQuery.isPending });
  const statsQuery = useStats({});
  const accountsQuery = useAccounts();
  const accounts = accountsQuery.data?.items ?? [];
  const prefs = useTablePrefs();
  const isNarrow = useMediaQuery("(max-width: 800px)");
  const { notify, dismiss } = useToast();
  const exportMutation = useExportDomains();
  const ignoreAuthFailedAccounts =
    settingsQuery.data?.domains.ignoreAuthFailedAccounts ?? DEFAULT_IGNORE_AUTH_FAILED_ACCOUNTS;
  const defaultBucket: DomainBucketFilter = ignoreAuthFailedAccounts ? "active" : "all";
  const effectiveBucket: DomainBucketFilter = filters.bucket ?? defaultBucket;

  const [search, setSearch] = useState(filters.q ?? "");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [selectedDetails, setSelectedDetails] = useState<Map<string, DomainSummary>>(new Map());
  const [selectedOnly, setSelectedOnly] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const filterTriggerRef = useRef<HTMLButtonElement>(null);
  const [displayOpen, setDisplayOpen] = useState(false);
  const displayTriggerRef = useRef<HTMLButtonElement>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportScope, setExportScope] = useState<"filtered" | "selected">("filtered");
  const [exportFormat, setExportFormat] = useState<DomainExportFormat>("xlsx");
  const [draft, setDraft] = useState({
    provider: filters.provider ?? "",
    accountId: filters.accountId ?? "",
    accountDisplayStatus: filters.accountDisplayStatus ?? "",
    status: filters.status ?? "",
    expiry: filters.expiry ?? "",
  });

  const updateParams = useCallback(
    (values: Record<string, string | undefined>) => {
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          for (const [key, value] of Object.entries(values)) {
            if (!value) next.delete(key);
            else next.set(key, value);
          }
          return next;
        },
        { replace: true },
      );
      // Keep the current selection when search, filters or pagination change.
      // The bulk bar reports how many selected domains are outside the current result.
      setFilterOpen(false);
      setDisplayOpen(false);
    },
    [setParams],
  );

  function closeFilterPanel(reason?: PopoverDismissReason) {
    setFilterOpen(false);
    if (reason !== "outside") {
      window.requestAnimationFrame(() => filterTriggerRef.current?.focus());
    }
  }

  function applyFilterPanel() {
    updateParams({
      provider: draft.provider,
      accountId: draft.accountId,
      accountDisplayStatus: draft.accountDisplayStatus,
      status: draft.status,
      expiry: draft.expiry,
      attention: undefined,
      page: "1",
    });
    closeFilterPanel();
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

  function setFilter(key: string, value: string) {
    updateParams({ [key]: value, page: "1" });
  }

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

  function startWizard(ids?: string[]) {
    const query = ids && ids.length > 0 ? `?domains=${ids.map(encodeURIComponent).join(",")}` : "";
    navigate(`/nameservers/change${query}`);
  }

  function openWhoisQuery() {
    const names = [...selected]
      .map((id) => selectedDetails.get(id)?.name)
      .filter((name): name is string => Boolean(name));
    navigate(names.length > 0 ? `/whois?domains=${encodeURIComponent(names.join(","))}` : "/whois");
  }

  function toggleSelect(domain: DomainSummary) {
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

  function applyPastedDomains(
    domains: DomainSummary[],
    { replaceExisting }: { replaceExisting: boolean },
  ) {
    setSelected((current) => {
      const next = replaceExisting ? new Set<string>() : new Set(current);
      for (const domain of domains) next.add(domain.id);
      return next;
    });
    setSelectedDetails((current) => {
      const next = replaceExisting ? new Map<string, DomainSummary>() : new Map(current);
      for (const domain of domains) next.set(domain.id, domain);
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
    setSelected(new Set());
    setSelectedDetails(new Map());
    setSelectedOnly(false);
  }

  function copyDomain(domain: DomainSummary) {
    navigator.clipboard
      .writeText(domain.name)
      .then(() => notify("ok", "已复制", domain.name))
      .catch(() => notify("bad", "复制失败", "请手动选择文本复制。"));
  }

  function buildDomainContextMenu(domain: DomainSummary): RowContextMenuEntry[] {
    const selectedDomain = selected.has(domain.id);
    const readOnly = domain.accountMode !== "read_write";
    return [
      {
        kind: "item",
        id: "edit",
        label: readOnly ? "查看详情" : "编辑",
        icon: readOnly ? "eye" : "pencil",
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
        id: "copy",
        label: "复制域名",
        icon: "copy",
        onSelect: () => copyDomain(domain),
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

  function openExportDialog(format: DomainExportFormat) {
    setExportFormat(format);
    setExportScope(selectedOnly && selected.size > 0 ? "selected" : "filtered");
    setExportOpen(true);
  }

  async function doExport() {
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
  const selectedItems = useMemo(
    () => [...selectedDetails.values()].filter((domain) => selected.has(domain.id)),
    [selectedDetails, selected],
  );
  const selectedViewItems = useMemo(() => {
    if (!selectedOnly) return [];
    return selectedItems
      .filter((domain) => matchesClientFilters(domain, filters, ignoreAuthFailedAccounts))
      .sort((left, right) => compareDomainSummaries(left, right, filters.sort, filters.order));
  }, [selectedOnly, selectedItems, filters, ignoreAuthFailedAccounts]);
  const viewTotal = selectedOnly ? selectedViewItems.length : total;
  const totalPages = Math.max(1, Math.ceil(viewTotal / pageSize));
  const page = Math.min(filters.page, totalPages);
  const start = (page - 1) * pageSize;
  const pageItems = selectedOnly ? selectedViewItems.slice(start, start + pageSize) : items;

  useEffect(() => {
    if (query.isSuccess && filters.page > totalPages) updateParams({ page: String(totalPages) });
  }, [filters.page, query.isSuccess, totalPages, updateParams]);
  const hasFilters = Boolean(
    filters.q ||
      filters.provider ||
      filters.accountId ||
      filters.accountDisplayStatus ||
      filters.status ||
      filters.expiry ||
      filters.attention ||
      (filters.bucket !== undefined && filters.bucket !== defaultBucket),
  );
  const filterSignature = useMemo(
    () =>
      JSON.stringify({
        q: filters.q ?? "",
        provider: filters.provider ?? "",
        accountId: filters.accountId ?? "",
        accountDisplayStatus: filters.accountDisplayStatus ?? "",
        status: filters.status ?? "",
        expiry: filters.expiry ?? "",
        attention: filters.attention ?? "",
        bucket: effectiveBucket,
      }),
    [filters, effectiveBucket],
  );
  const lastSeenFilterSignature = useRef(filterSignature);
  const pendingFilterSignature = useRef<string | null>(null);
  useEffect(() => {
    if (lastSeenFilterSignature.current !== filterSignature) {
      lastSeenFilterSignature.current = filterSignature;
      pendingFilterSignature.current = filterSignature;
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
    dismiss,
    notify,
  ]);
  const bucketExcludesAuthFailed =
    effectiveBucket === "active" || (effectiveBucket === "stopped" && ignoreAuthFailedAccounts);
  const bucketConflictAccount =
    filters.accountDisplayStatus === "auth_failed" && bucketExcludesAuthFailed;
  const suggestedBucket = bucketConflictAccount ? "account_blocked" : null;
  const accountScoped = Boolean(filters.accountId);
  const scopedAccount = filters.accountId
    ? accounts.find((account) => account.id === filters.accountId)
    : undefined;
  const visibleSelectedDomains = pageItems.filter((domain) => selected.has(domain.id));
  const hiddenSelectedCount = selected.size - visibleSelectedDomains.length;
  const skipped = visibleSelectedDomains.filter(
    (domain) => domain.accountMode !== "read_write",
  ).length;
  const activeDomainId = params.get("domain");
  const bucketCounts = statsQuery.data?.buckets;
  const bucketCount = (value: DomainBucketFilter): number | undefined => {
    if (!bucketCounts) return undefined;
    if (value === "all") return bucketCounts.total;
    if (value === "account_blocked") return bucketCounts.accountBlocked;
    if (value === "active") return bucketCounts.active;
    return bucketCounts.stopped;
  };

  const tableCard = (
    <div className="table-card domains-table-card">
      <DomainTable
        items={pageItems}
        selected={selected}
        activeId={activeDomainId}
        prefs={prefs}
        sort={filters.sort}
        order={filters.order}
        selectAllLabel={selectedOnly ? "取消选择当前页已选域名" : "选择当前页全部域名"}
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
        isNarrow={isNarrow}
        rowContextMenu={buildDomainContextMenu}
      />
      <div className="table-footer domains-table-footer">
        <span>
          第 {viewTotal === 0 ? 0 : start + 1}–{Math.min(start + pageSize, viewTotal)} 条，共{" "}
          {viewTotal.toLocaleString("zh-CN")} 个{selectedOnly ? "已选域名" : "域名"}
        </span>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <label className="page-size">
            每页
            <select
              className="select"
              value={pageSize}
              onChange={(event) => updateParams({ pageSize: event.target.value, page: "1" })}
            >
              {LIST_PAGE_SIZE_OPTIONS.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>
          <nav className="pagination" aria-label="分页">
            <button
              className="page-btn"
              type="button"
              aria-label="上一页"
              disabled={page <= 1}
              onClick={() => updateParams({ page: String(page - 1) })}
            >
              <Icon name="chevronLeft" size={13} />
            </button>
            {Array.from({ length: Math.min(5, totalPages) }, (_, index) => {
              const candidate = Math.max(1, Math.min(totalPages - 4, page - 2)) + index;
              return candidate <= totalPages ? (
                <button
                  className="page-btn"
                  type="button"
                  key={candidate}
                  aria-current={candidate === page ? "page" : undefined}
                  onClick={() => updateParams({ page: String(candidate) })}
                >
                  {candidate}
                </button>
              ) : null;
            })}
            <button
              className="page-btn"
              type="button"
              aria-label="下一页"
              disabled={page >= totalPages}
              onClick={() => updateParams({ page: String(page + 1) })}
            >
              <Icon name="chevronRight" size={13} />
            </button>
          </nav>
        </div>
      </div>
    </div>
  );

  return (
    <div className={`page ${selected.size > 0 ? "page-with-bulk" : ""}`}>
      <PageHeader
        title="域名"
        description="服务端分页与筛选；列表只读取本地缓存，不触发注册商同步。默认只显示正常域名，可在工具栏切换分类查看账号认证失败、被停止解析或全部域名。单击行打开详情或编辑。"
        actions={
          <>
            <button className="btn btn-primary" type="button" onClick={() => startWizard()}>
              <Icon name="network" size={15} /> 变更名称服务器
            </button>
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
                  className={`mode-badge ${scopedAccount.mode === "read_write" ? "write" : ""}`}
                >
                  <Icon name={scopedAccount.mode === "read_write" ? "key" : "lock"} size={12} />
                  {scopedAccount.mode === "read_write" ? "可写" : "只读"}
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
            <Link className="btn btn-secondary btn-sm" to="/accounts">
              <Icon name="arrowLeft" size={13} /> 返回账号列表
            </Link>
            <button
              className="btn btn-secondary btn-sm"
              type="button"
              onClick={() => setFilter("accountId", "")}
            >
              <Icon name="globe" size={13} /> 查看全部域名
            </button>
          </div>
        </section>
      ) : null}

      <div className="toolbar-card">
        <div className="toolbar">
          <label className="bucket-select">
            <span className="sr-only">域名分类</span>
            <select
              className="select"
              aria-label="域名分类"
              title="切换域名分类"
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
          <label className="search-field">
            <span className="sr-only">搜索域名</span>
            <Icon name="search" size={15} />
            <input
              type="search"
              placeholder="搜索域名或 Unicode 名称"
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
            className="btn btn-secondary"
            type="button"
            aria-haspopup="dialog"
            aria-expanded={filterOpen}
            onClick={() => {
              setFilterOpen((value) => !value);
              setDisplayOpen(false);
              setDraft({
                provider: filters.provider ?? "",
                accountId: filters.accountId ?? "",
                accountDisplayStatus: filters.accountDisplayStatus ?? "",
                status: filters.status ?? "",
                expiry: filters.expiry ?? "",
              });
            }}
          >
            <Icon name="filter" size={15} /> 筛选
          </button>
          <button
            ref={displayTriggerRef}
            className="btn btn-secondary"
            type="button"
            aria-haspopup="dialog"
            aria-expanded={displayOpen}
            onClick={() => {
              setDisplayOpen((value) => !value);
              setFilterOpen(false);
            }}
          >
            <Icon name="columns" size={15} /> 显示选项
          </button>
          <button
            className="btn btn-secondary"
            type="button"
            title="粘贴或导入域名清单，批量勾选匹配域名"
            onClick={() => setPasteOpen(true)}
          >
            <Icon name="check" size={15} /> 按清单勾选
          </button>
          <select
            className="select mobile-sort"
            aria-label="排序"
            value={`${filters.sort}:${filters.order}`}
            onChange={(event) => {
              const [sort, order] = event.target.value.split(":");
              updateParams({ sort, order, page: "1" });
            }}
          >
            {[
              ["name:asc", "域名 A→Z"],
              ["name:desc", "域名 Z→A"],
              ["expiresAt:asc", "到期最近"],
              ["expiresAt:desc", "到期最远"],
              ["status:asc", "状态"],
              ["provider:asc", "注册商"],
              ["updatedAt:desc", "最后同步（最近优先）"],
              ["updatedAt:asc", "最后同步（最久优先）"],
            ].map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <button
            className="btn btn-secondary mobile-select-all"
            type="button"
            onClick={togglePage}
          >
            {selectedOnly ? "取消本页已选" : "选择本页全部域名"}
          </button>
          <div className="toolbar-spacer" />
          <span className="toolbar-count">
            {selectedOnly
              ? `仅看已选 · ${viewTotal.toLocaleString("zh-CN")} 个`
              : `共 ${total.toLocaleString("zh-CN")} 个域名`}
          </span>
        </div>
        {hasFilters || selectedOnly ? (
          <div className="chips-row">
            {selectedOnly ? (
              <Chip label="视图" value="仅看已选" onRemove={() => setSelectedOnly(false)} />
            ) : null}
            {filters.q ? (
              <Chip
                label="搜索"
                value={filters.q}
                onRemove={() => updateParams({ q: undefined, page: "1" })}
              />
            ) : null}
            {filters.provider ? (
              <Chip
                label="注册商"
                value={PROVIDER_LABELS[filters.provider]}
                onRemove={() => setFilter("provider", "")}
              />
            ) : null}
            {filters.accountId ? (
              <Chip
                label="账号"
                value={
                  accounts.find((account) => account.id === filters.accountId)?.label ??
                  filters.accountId
                }
                onRemove={() => setFilter("accountId", "")}
              />
            ) : null}
            {filters.accountDisplayStatus ? (
              <Chip
                label="账号状态"
                value={DOMAIN_ACCOUNT_STATUS_LABELS[filters.accountDisplayStatus]}
                onRemove={() => setFilter("accountDisplayStatus", "")}
              />
            ) : null}
            {filters.status ? (
              <Chip
                label="标准状态"
                value={STATUS_LABELS[filters.status]}
                onRemove={() => setFilter("status", "")}
              />
            ) : null}
            {filters.expiry ? (
              <Chip
                label="到期时间"
                value={expiryLabel(filters.expiry)}
                onRemove={() => setFilter("expiry", "")}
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
              onClick={() =>
                setParams(new URLSearchParams({ page: "1", pageSize: String(pageSize) }), {
                  replace: true,
                })
              }
            >
              <Icon name="x" size={12} /> 清除全部
            </button>
          </div>
        ) : null}
        {filterOpen ? (
          <FilterPanel
            title="筛选域名"
            anchorRef={filterTriggerRef}
            onCancel={closeFilterPanel}
            onApply={applyFilterPanel}
          >
            <div className="field">
              <label htmlFor="filter-provider">注册商</label>
              <select
                id="filter-provider"
                value={draft.provider}
                onChange={(event) => setDraft({ ...draft, provider: event.target.value })}
              >
                <option value="">全部注册商</option>
                {PROVIDERS.map((provider) => (
                  <option key={provider} value={provider}>
                    {PROVIDER_LABELS[provider]}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="filter-account">账号</label>
              <select
                id="filter-account"
                value={draft.accountId}
                onChange={(event) => setDraft({ ...draft, accountId: event.target.value })}
              >
                <option value="">全部账号</option>
                {accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="filter-account-status">账号状态</label>
              <select
                id="filter-account-status"
                value={draft.accountDisplayStatus}
                onChange={(event) =>
                  setDraft({ ...draft, accountDisplayStatus: event.target.value })
                }
              >
                <option value="">全部账号状态</option>
                {DOMAIN_ACCOUNT_DISPLAY_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {DOMAIN_ACCOUNT_STATUS_LABELS[status]}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="filter-status">标准状态</label>
              <select
                id="filter-status"
                aria-describedby="filter-status-help"
                value={draft.status}
                onChange={(event) => setDraft({ ...draft, status: event.target.value })}
              >
                <option value="">全部标准状态</option>
                {NORMALIZED_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {STATUS_LABELS[status]}
                  </option>
                ))}
              </select>
              <p className="field-help" id="filter-status-help">
                按注册商归一化后的标准状态筛选；账号认证失败且原状态为正常的域名，在“域名状态”列显示为“数据过期”。
              </p>
            </div>
            <div className="field">
              <label htmlFor="filter-expiry">到期时间</label>
              <select
                id="filter-expiry"
                value={draft.expiry}
                onChange={(event) => setDraft({ ...draft, expiry: event.target.value })}
              >
                <option value="">全部到期时间</option>
                {EXPIRY_FILTER_OPTIONS.map((value) => (
                  <option key={value} value={value}>
                    {expiryLabel(value)}
                  </option>
                ))}
              </select>
            </div>
          </FilterPanel>
        ) : null}
        {displayOpen ? (
          <DisplayPanel
            prefs={prefs}
            columns={TABLE_COLUMNS}
            optionalColumns={OPTIONAL_COLUMNS}
            anchorRef={displayTriggerRef}
            onClose={() => setDisplayOpen(false)}
          />
        ) : null}
      </div>

      {selectedOnly ? (
        viewTotal === 0 ? (
          <EmptyState
            icon="search"
            title="没有匹配的已选域名"
            description={
              hasFilters
                ? "当前搜索或筛选条件没有匹配的已勾选域名。清除筛选，或退出仅看已选查看全部域名。"
                : "已勾选的域名不在本地缓存中；请重新勾选，或刷新域名列表后重试。"
            }
            action={
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
                {hasFilters ? (
                  <button
                    className="btn btn-secondary"
                    type="button"
                    onClick={() =>
                      setParams(new URLSearchParams({ page: "1", pageSize: String(pageSize) }), {
                        replace: true,
                      })
                    }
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
            !filters.q &&
            !filters.provider &&
            !filters.accountDisplayStatus &&
            !filters.status &&
            !filters.expiry &&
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
                    ? "当前筛选条件没有结果。若按被停止解析、赎回期或宽限期等标准状态，或按账号状态筛选，目标域名可能位于“账号认证失败”或“全部域名”分类，可切换分类查看。"
                    : "先添加一个账号；Spaceship、Hostinger 和 OpenProvider 会同步真实域名。"
          }
          action={
            hasFilters ? (
              <button
                className="btn btn-primary"
                type="button"
                onClick={() =>
                  suggestedBucket
                    ? updateParams({ bucket: suggestedBucket, page: "1" })
                    : setParams(new URLSearchParams({ page: "1", pageSize: String(pageSize) }), {
                        replace: true,
                      })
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
            )
          }
        />
      ) : (
        tableCard
      )}

      {selected.size > 0 ? (
        <section className="bulk-bar" aria-label="批量操作">
          <div>
            <span className="bulk-count">已选 {selected.size} 个域名</span>
            {hiddenSelectedCount > 0 ? (
              <span className="bulk-sub"> · 其中 {hiddenSelectedCount} 个不在当前结果</span>
            ) : null}
            {skipped > 0 ? (
              <span className="bulk-sub"> · {skipped} 个只读账号域名不参与名称服务器变更</span>
            ) : null}
          </div>
          <div className="bulk-actions">
            <button
              className="btn btn-secondary btn-sm"
              type="button"
              aria-pressed={selectedOnly}
              onClick={() => {
                if (selectedOnly) {
                  setSelectedOnly(false);
                } else {
                  setSelectedOnly(true);
                  updateParams({ page: "1" });
                }
              }}
            >
              <Icon name={selectedOnly ? "x" : "eye"} size={12} />{" "}
              {selectedOnly ? "退出已选视图" : "仅看已选"}
            </button>
            <button className="btn btn-secondary btn-sm" type="button" onClick={clearSelection}>
              <Icon name="x" size={12} /> 清除选择
            </button>
            <button
              className="btn btn-secondary btn-sm"
              type="button"
              onClick={() => openWhoisQuery()}
            >
              <Icon name="search" size={13} /> 注册局查询（{selected.size}）
            </button>
            <button
              className="btn btn-primary btn-sm"
              type="button"
              onClick={() => startWizard([...selected])}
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
          </div>
        </section>
      ) : null}

      <DomainDrawer domainId={activeDomainId} onClose={closeDrawer} />

      <DomainListPasteDialog
        open={pasteOpen}
        onClose={() => setPasteOpen(false)}
        onApply={applyPastedDomains}
        selectedIds={selected}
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
              disabled={exportMutation.isPending}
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
                {selected.size} 个域名{selected.size === 0 ? "（先在列表中勾选）" : ""}
                {selected.size > 0 ? "，包含不在当前筛选结果中的已选项。" : "。"}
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

function Chip({ label, value, onRemove }: { label: string; value: string; onRemove: () => void }) {
  return (
    <span className="chip">
      {label}：{value}
      <button type="button" aria-label={`移除筛选 ${label}`} onClick={onRemove}>
        <Icon name="x" size={11} />
      </button>
    </span>
  );
}
