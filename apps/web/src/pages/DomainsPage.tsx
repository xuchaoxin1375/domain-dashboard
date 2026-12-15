import {
  type DomainListQuery,
  type DomainSort,
  type DomainSummary,
  EXPIRY_WINDOWS,
  NORMALIZED_STATUSES,
  PROVIDER_LABELS,
  PROVIDERS,
  type SortOrder,
  STATUS_LABELS,
} from "@domain-dashboard/shared";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useAccounts, useDomains, useExportDomains } from "../api/queries.js";
import { Dialog } from "../components/Dialog.js";
import { DisplayPanel } from "../components/DisplayPanel.js";
import { DomainDrawer } from "../components/DomainDrawer.js";
import { DomainListPasteDialog } from "../components/DomainListPasteDialog.js";
import { DomainTable } from "../components/DomainTable.js";
import { EmptyState } from "../components/EmptyState.js";
import { LoadingScreen } from "../components/LoadingScreen.js";
import { PageHeader } from "../components/PageHeader.js";
import { ProviderBadge } from "../components/ProviderBadge.js";
import { useToast } from "../components/ToastProvider.js";
import { accountDataLabel } from "../lib/accounts.js";
import { relativeTime } from "../lib/format.js";
import { Icon } from "../lib/icons.js";
import { useTablePrefs } from "../lib/table-prefs.js";
import { useMediaQuery } from "../lib/use-media.js";

const PAGE_SIZES = [25, 50, 100];

function readFilters(params: URLSearchParams): DomainListQuery {
  return {
    q: params.get("q") ?? "",
    provider: (params.get("provider") as DomainListQuery["provider"]) ?? undefined,
    accountId: params.get("accountId") ?? undefined,
    status: (params.get("status") as DomainListQuery["status"]) ?? undefined,
    expiry: (params.get("expiry") as DomainListQuery["expiry"]) ?? undefined,
    attention: (params.get("attention") as DomainListQuery["attention"]) ?? undefined,
    sort: (params.get("sort") as DomainSort) ?? "name",
    order: (params.get("order") as SortOrder) ?? "asc",
    page: Math.max(1, Number(params.get("page") ?? "1") || 1),
    pageSize: PAGE_SIZES.includes(Number(params.get("pageSize")))
      ? Number(params.get("pageSize"))
      : 25,
  };
}

export function DomainsPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => readFilters(params), [params]);
  const query = useDomains(filters);
  const accountsQuery = useAccounts();
  const accounts = accountsQuery.data?.items ?? [];
  const prefs = useTablePrefs();
  const isNarrow = useMediaQuery("(max-width: 800px)");
  const { notify } = useToast();
  const exportMutation = useExportDomains();

  const [search, setSearch] = useState(filters.q ?? "");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pasteOpen, setPasteOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [displayOpen, setDisplayOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportScope, setExportScope] = useState<"filtered" | "selected">("filtered");
  const [draft, setDraft] = useState({
    provider: filters.provider ?? "",
    accountId: filters.accountId ?? "",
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

  function toggleSelect(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function togglePage() {
    const pageItems = query.data?.items ?? [];
    const eligible = pageItems.filter((domain) => domain.accountMode === "read_write");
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
  }

  function copyDomain(domain: DomainSummary) {
    navigator.clipboard
      .writeText(domain.name)
      .then(() => notify("ok", "已复制", domain.name))
      .catch(() => notify("bad", "复制失败", "请手动选择文本复制。"));
  }

  async function doExport() {
    try {
      await exportMutation.mutateAsync({
        ...filters,
        scope: exportScope,
        ids: exportScope === "selected" ? [...selected].join(",") : undefined,
      });
      setExportOpen(false);
      notify(
        "ok",
        `已导出 ${exportScope === "selected" ? selected.size : (query.data?.total ?? 0)} 个域名`,
        "文件名包含来源与运行时间。",
      );
    } catch (error) {
      notify("bad", "导出失败", error instanceof Error ? error.message : "请稍后重试。");
    }
  }

  const items = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  const page = filters.page;
  const pageSize = filters.pageSize;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const start = (page - 1) * pageSize;
  const hasFilters = Boolean(
    filters.q ||
      filters.provider ||
      filters.accountId ||
      filters.status ||
      filters.expiry ||
      filters.attention,
  );
  const accountScoped = Boolean(filters.accountId);
  const scopedAccount = filters.accountId
    ? accounts.find((account) => account.id === filters.accountId)
    : undefined;
  const visibleSelectedDomains = items.filter((domain) => selected.has(domain.id));
  const hiddenSelectedCount = selected.size - visibleSelectedDomains.length;
  const skipped = visibleSelectedDomains.filter(
    (domain) => domain.accountMode !== "read_write",
  ).length;
  const activeDomainId = params.get("domain");

  return (
    <div className={`page ${selected.size > 0 ? "page-with-bulk" : ""}`}>
      <PageHeader
        title="域名"
        description="服务端分页与筛选；列表只读取本地缓存，不触发注册商同步。单击行打开详情或编辑。"
        actions={
          <>
            <button className="btn btn-primary" type="button" onClick={() => startWizard()}>
              <Icon name="network" size={15} /> 变更名称服务器
            </button>
            <button className="btn btn-secondary" type="button" onClick={() => setExportOpen(true)}>
              <Icon name="fileDown" size={15} /> 导出 CSV
            </button>
          </>
        }
        meta={
          <>
            <span className="mock-pill">
              <i />
              {accountDataLabel(accounts)}
            </span>
            <span>
              {total.toLocaleString("zh-CN")} 个域名 · {accounts.length} 个账号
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
                    : scopedAccount.status === "error"
                      ? "需要处理"
                      : "未检查"}
                </span>
                <span className="scope-meta">
                  {scopedAccount.domainCount.toLocaleString("zh-CN")} 个域名 · 最后检查{" "}
                  {relativeTime(scopedAccount.lastCheckedAt)}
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
            className="btn btn-secondary"
            type="button"
            aria-expanded={filterOpen}
            onClick={() => {
              setFilterOpen((value) => !value);
              setDisplayOpen(false);
              setDraft({
                provider: filters.provider ?? "",
                accountId: filters.accountId ?? "",
                status: filters.status ?? "",
                expiry: filters.expiry ?? "",
              });
            }}
          >
            <Icon name="filter" size={15} /> 筛选
          </button>
          <button
            className="btn btn-secondary"
            type="button"
            aria-expanded={displayOpen}
            onClick={() => {
              setDisplayOpen((value) => !value);
              setFilterOpen(false);
            }}
          >
            <Icon name="columns" size={15} /> 显示选项
          </button>
          <button className="btn btn-secondary" type="button" onClick={() => setPasteOpen(true)}>
            <Icon name="copy" size={15} /> 通过清单选择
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
            选择本页可变更
          </button>
          <div className="toolbar-spacer" />
          <span className="toolbar-count">共 {total.toLocaleString("zh-CN")} 个域名</span>
        </div>
        {hasFilters ? (
          <div className="chips-row">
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
            {filters.status ? (
              <Chip
                label="状态"
                value={STATUS_LABELS[filters.status]}
                onRemove={() => setFilter("status", "")}
              />
            ) : null}
            {filters.expiry ? (
              <Chip
                label="到期"
                value={
                  filters.expiry === "expired"
                    ? "已过期"
                    : filters.expiry === "30d"
                      ? "30 天内"
                      : filters.expiry
                }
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
          <div className="filter-panel" role="dialog" aria-label="筛选域名">
            <div className="panel-title">筛选域名</div>
            <div className="filter-grid">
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
                <label htmlFor="filter-status">状态</label>
                <select
                  id="filter-status"
                  value={draft.status}
                  onChange={(event) => setDraft({ ...draft, status: event.target.value })}
                >
                  <option value="">全部状态</option>
                  {NORMALIZED_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {STATUS_LABELS[status]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="filter-expiry">到期窗口</label>
                <select
                  id="filter-expiry"
                  value={draft.expiry}
                  onChange={(event) => setDraft({ ...draft, expiry: event.target.value })}
                >
                  <option value="">全部到期状态</option>
                  {EXPIRY_WINDOWS.filter((value) => value !== "all").map((value) => (
                    <option key={value} value={value}>
                      {value === "expired"
                        ? "已过期"
                        : value === "grace"
                          ? "宽限期"
                          : value === "redemption"
                            ? "赎回期"
                            : `${value.replace("d", "")} 天内`}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="panel-actions">
              <button className="btn btn-ghost" type="button" onClick={() => setFilterOpen(false)}>
                取消
              </button>
              <button
                className="btn btn-primary"
                type="button"
                onClick={() => {
                  updateParams({
                    provider: draft.provider,
                    accountId: draft.accountId,
                    status: draft.status,
                    expiry: draft.expiry,
                    attention: undefined,
                    page: "1",
                  });
                  setFilterOpen(false);
                }}
              >
                应用筛选
              </button>
            </div>
          </div>
        ) : null}
        {displayOpen ? <DisplayPanel prefs={prefs} onClose={() => setDisplayOpen(false)} /> : null}
      </div>

      {query.isPending ? (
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
            !filters.status &&
            !filters.expiry &&
            !filters.attention
              ? "该账号下还没有域名；可到账号页同步该账号，或清除账号筛选查看全部域名。"
              : hasFilters
                ? "当前筛选条件没有结果。清除筛选或换一个搜索词再试。"
                : "先添加一个账号；Spaceship 会同步真实域名，Mock 注册商会导入演示域名。"
          }
          action={
            hasFilters ? (
              <button
                className="btn btn-primary"
                type="button"
                onClick={() =>
                  setParams(new URLSearchParams({ page: "1", pageSize: String(pageSize) }), {
                    replace: true,
                  })
                }
              >
                清除筛选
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
        <div className="table-card">
          <DomainTable
            items={items}
            selected={selected}
            activeId={activeDomainId}
            prefs={prefs}
            sort={filters.sort}
            order={filters.order}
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
          />
          <div className="table-footer">
            <span>
              第 {total === 0 ? 0 : start + 1}–{Math.min(start + pageSize, total)} 条，共{" "}
              {total.toLocaleString("zh-CN")} 个域名
            </span>
            <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <label className="page-size">
                每页
                <select
                  className="select"
                  value={pageSize}
                  onChange={(event) => updateParams({ pageSize: event.target.value, page: "1" })}
                >
                  {PAGE_SIZES.map((size) => (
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
      )}

      {selected.size > 0 ? (
        <section className="bulk-bar" aria-label="批量操作">
          <div>
            <span className="bulk-count">已选 {selected.size} 个域名</span>
            {hiddenSelectedCount > 0 ? (
              <span className="bulk-sub"> · 其中 {hiddenSelectedCount} 个不在当前结果</span>
            ) : null}
            {skipped > 0 ? (
              <span className="bulk-sub"> · {skipped} 个只读账号域名已跳过</span>
            ) : null}
          </div>
          <div className="bulk-actions">
            <button
              className="btn btn-secondary btn-sm"
              type="button"
              onClick={() => setSelected(new Set())}
            >
              <Icon name="x" size={12} /> 清除选择
            </button>
            <button
              className="btn btn-primary btn-sm"
              type="button"
              onClick={() => startWizard([...selected])}
            >
              <Icon name="network" size={13} /> 变更名称服务器
            </button>
            <button
              className="btn btn-ghost btn-sm"
              type="button"
              onClick={() => {
                setExportScope("selected");
                setExportOpen(true);
              }}
            >
              <Icon name="fileDown" size={13} /> 导出所选
            </button>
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
        title="导出域名 CSV"
        subtitle="UTF-8 BOM，Excel 可直接打开；文件名带来源与运行时间。"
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
                  <Icon name="fileDown" size={14} /> 导出 CSV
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
              <strong>当前筛选结果</strong>
              <br />
              <span className="subtle">
                {total.toLocaleString("zh-CN")} 个域名，不受当前页限制。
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
                {selected.size} 个域名{selected.size === 0 ? "（先在列表中勾选）" : ""}。
              </span>
            </span>
          </label>
          <div className="callout">
            导出内容包含状态、到期、账号、注册商、NS、自动续费、锁定与隐私字段。凭据与原始密钥不会出现在
            CSV 中。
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
