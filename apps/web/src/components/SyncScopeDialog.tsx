import type { SyncRunSkipReason } from "@domain-dashboard/shared";
import {
  type AccountSummary,
  DOMAIN_ACCOUNT_STATUS_LABELS,
  type DomainAccountDisplayStatus,
  PROVIDER_LABELS,
} from "@domain-dashboard/shared";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useAccounts, useSettings } from "../api/queries.js";
import { formatDateTime, relativeTime } from "../lib/format.js";
import { Icon } from "../lib/icons.js";
import {
  accountSkipPreview,
  availableScopeProviders,
  buildSyncScopeRequest,
  DEFAULT_SYNC_SCOPE_SORT,
  EMPTY_SYNC_SCOPE_FILTERS,
  filterSyncScopeAccounts,
  type SyncScopeFilters,
  type SyncScopeSortKey,
  type SyncScopeSortOrder,
  sortSyncScopeAccounts,
  summarizeSyncScope,
  summarizeSyncScopeFilteredSelection,
  toggleSyncScopeSelection,
} from "../lib/sync-scope.js";
import { tableMinWidth } from "../lib/table-geometry.js";
import { SYNC_SCOPE_COLUMNS, type SyncScopeColumnKey } from "../lib/table-prefs.js";
import { useColumnWidths } from "../lib/use-column-widths.js";
import { AccountStatusBadge } from "./AccountStatusBadge.js";
import { Dialog } from "./Dialog.js";
import { ProviderBadge } from "./ProviderBadge.js";
import { useSyncRunContext } from "./SyncRunProvider.js";
import { ColumnResizer } from "./table/ColumnResizer.js";
import { FillerBodyCell, FillerHeaderCell, ResizableColgroup } from "./table/TableParts.js";

const SELECT_COLUMN_WIDTH = 44;
const STATUS_FILTER_ORDER: DomainAccountDisplayStatus[] = [
  "normal",
  "auth_failed",
  "error",
  "unknown",
];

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
  filteredOnly = false,
): string {
  if (starting) return "启动中…";
  if (selectedCount === 0) return force ? "强制同步" : "刷新所选账号";
  if (filteredOnly) {
    return force
      ? `强制同步筛选出的 ${selectedCount} 个账号`
      : `刷新筛选出的 ${selectedCount} 个账号`;
  }
  return force ? `强制同步 ${selectedCount} 个账号` : `刷新 ${selectedCount} 个账号`;
}

export function SyncScopeDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const accountsQuery = useAccounts();
  const settingsQuery = useSettings();
  const { starting, start } = useSyncRunContext();
  const accounts = useMemo(() => accountsQuery.data?.items ?? [], [accountsQuery.data]);
  const liveAccounts = useMemo(
    () => accounts.filter((account) => account.kind === "live"),
    [accounts],
  );
  const liveIds = useMemo(() => liveAccounts.map((account) => account.id), [liveAccounts]);
  const providerOptions = useMemo(() => availableScopeProviders(accounts), [accounts]);
  const skipFreshMinutes = settingsQuery.data?.sync.skipFreshMinutes ?? 0;
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [filters, setFilters] = useState<SyncScopeFilters>({ ...EMPTY_SYNC_SCOPE_FILTERS });
  const [onlySelected, setOnlySelected] = useState(false);
  const [sortKey, setSortKey] = useState<SyncScopeSortKey>(DEFAULT_SYNC_SCOPE_SORT.key);
  const [sortOrder, setSortOrder] = useState<SyncScopeSortOrder>(DEFAULT_SYNC_SCOPE_SORT.order);
  const [force, setForce] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wasOpenRef = useRef(false);
  const initializedRef = useRef(false);
  const initialFocusRef = useRef<HTMLElement | null>(null);
  const primaryButtonRef = useRef<HTMLButtonElement>(null);
  const focusPrimaryAfterNarrowRef = useRef(false);
  const filterId = useId();
  const columns = SYNC_SCOPE_COLUMNS;
  const { widths, setWidth } = useColumnWidths("sync-scope-dialog:accounts", columns);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      initializedRef.current = false;
      return;
    }
    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      setForce(false);
      setError(null);
      setFilters({ ...EMPTY_SYNC_SCOPE_FILTERS });
      setOnlySelected(false);
      setSortKey(DEFAULT_SYNC_SCOPE_SORT.key);
      setSortOrder(DEFAULT_SYNC_SCOPE_SORT.order);
    }
    if (!initializedRef.current && liveIds.length > 0) {
      initializedRef.current = true;
      setSelectedIds(new Set(liveIds));
    }
  }, [open, liveIds]);

  useEffect(() => {
    if (onlySelected && selectedIds.size === 0) setOnlySelected(false);
  }, [onlySelected, selectedIds]);

  const baseFilteredAccounts = useMemo(
    () =>
      sortSyncScopeAccounts(
        filterSyncScopeAccounts(liveAccounts, filters, skipFreshMinutes),
        sortKey,
        sortOrder,
        skipFreshMinutes,
      ),
    [liveAccounts, filters, skipFreshMinutes, sortKey, sortOrder],
  );
  const filteredAccounts = useMemo(
    () =>
      onlySelected
        ? baseFilteredAccounts.filter((account) => selectedIds.has(account.id))
        : baseFilteredAccounts,
    [baseFilteredAccounts, onlySelected, selectedIds],
  );
  const filteredIdSet = useMemo(
    () => new Set(filteredAccounts.map((account) => account.id)),
    [filteredAccounts],
  );
  const baseFilteredIds = useMemo(
    () => baseFilteredAccounts.map((account) => account.id),
    [baseFilteredAccounts],
  );
  const filteredSelection = useMemo(
    () => summarizeSyncScopeFilteredSelection(baseFilteredIds, liveAccounts, selectedIds),
    [baseFilteredIds, liveAccounts, selectedIds],
  );
  const filtersActive = Boolean(
    filters.query.trim() || filters.provider || filters.status || filters.skip,
  );
  const filteredScopeActive =
    filtersActive && !onlySelected && filteredSelection.selectionMatchesFilter;
  useEffect(() => {
    if (!focusPrimaryAfterNarrowRef.current || !filteredScopeActive) return;
    focusPrimaryAfterNarrowRef.current = false;
    primaryButtonRef.current?.focus();
  }, [filteredScopeActive]);
  const hiddenSelectedCount = useMemo(
    () =>
      liveAccounts.filter(
        (account) => selectedIds.has(account.id) && !filteredIdSet.has(account.id),
      ).length,
    [liveAccounts, selectedIds, filteredIdSet],
  );
  const visibleIds = useMemo(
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
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));
  const someVisibleSelected = visibleIds.some((id) => selectedIds.has(id));
  const viewFiltersActive = filtersActive || onlySelected;
  const skipParts = [
    summary.skipCounts.paused > 0 ? `${summary.skipCounts.paused} 个手动跳过` : null,
    summary.skipCounts.auth_blocked > 0
      ? `${summary.skipCounts.auth_blocked} 个认证失败阻断`
      : null,
    summary.skipCounts.fresh > 0 ? `${summary.skipCounts.fresh} 个近期已同步` : null,
  ].filter(Boolean);
  const primaryLabel = primaryLabelFor(summary.selectedCount, force, starting, filteredScopeActive);
  const primaryDisabled = !request || starting || accountsQuery.isPending || accountsQuery.isError;
  const footerHint = accountsQuery.isPending
    ? "正在加载账号…"
    : accountsQuery.isError
      ? "账号列表加载失败，请重试。"
      : liveAccounts.length === 0
        ? "没有可同步的真实账号。"
        : summary.selectedCount === 0
          ? "请选择至少一个账号。"
          : "";
  const visibleActionLabel = `${allVisibleSelected ? "取消当前结果" : "全选当前结果"}（${filteredAccounts.length}）`;

  function handleClose() {
    if (starting) return;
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

  function updateFilters(patch: Partial<SyncScopeFilters>) {
    setFilters((current) => ({ ...current, ...patch }));
    setError(null);
  }

  function resetFilters() {
    setFilters({ ...EMPTY_SYNC_SCOPE_FILTERS });
    setOnlySelected(false);
    setError(null);
  }

  function sortBy(key: SyncScopeSortKey) {
    if (sortKey === key) {
      setSortOrder((current) => (current === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortOrder("asc");
    }
  }

  function toggleVisible() {
    setSelectedIds((current) => toggleSyncScopeSelection(current, visibleIds));
    setError(null);
  }

  function selectVisible() {
    setSelectedIds((current) => {
      const next = new Set(current);
      for (const id of visibleIds) next.add(id);
      return next;
    });
    setError(null);
  }

  function clearAll() {
    setSelectedIds(new Set());
    setError(null);
  }

  function narrowToFiltered() {
    focusPrimaryAfterNarrowRef.current = true;
    setSelectedIds(new Set(baseFilteredIds));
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
            <AccountStatusBadge
              status={account.status}
              accountBlocked={account.lastErrorCode === "PROVIDER_AUTH"}
            />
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
      initialFocusRef={initialFocusRef}
      footer={
        <>
          {footerHint ? (
            <span className="field-help sync-scope-footer-hint">{footerHint}</span>
          ) : null}
          <button className="btn btn-ghost" type="button" onClick={handleClose} disabled={starting}>
            取消
          </button>
          <button
            ref={primaryButtonRef}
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
      <div className="form-stack">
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
            <div className="sync-scope-summary">
              <div aria-live="polite">
                <strong>
                  已选 {summary.selectedCount} / {liveAccounts.length} 个账号
                </strong>
                <span>
                  本地域名 {summary.domainCount.toLocaleString("zh-CN")} 个
                  {filtersActive && !onlySelected ? (
                    <>
                      {" "}
                      · 当前筛选出 {filteredSelection.filteredCount} 个（筛选内已选{" "}
                      {filteredSelection.selectedInFilter} 个，筛选外已选{" "}
                      {filteredSelection.selectedOutsideFilter} 个）
                      {filteredScopeActive ? " · 同步范围已收窄为当前筛选结果" : ""}
                    </>
                  ) : hiddenSelectedCount > 0 ? (
                    ` · 当前筛选外已选 ${hiddenSelectedCount} 个`
                  ) : (
                    ""
                  )}
                </span>
              </div>
              <div className="sync-scope-summary-actions">
                {filtersActive &&
                !onlySelected &&
                filteredSelection.filteredCount > 0 &&
                !filteredScopeActive ? (
                  <button
                    className="btn btn-secondary btn-sm"
                    type="button"
                    onClick={narrowToFiltered}
                  >
                    <Icon name="filter" size={13} /> 仅保留当前筛选结果（
                    {filteredSelection.filteredCount}）
                  </button>
                ) : null}
                <button
                  className="btn btn-secondary btn-sm"
                  type="button"
                  aria-pressed={onlySelected}
                  onClick={() => {
                    setOnlySelected((value) => !value);
                    setError(null);
                  }}
                >
                  {onlySelected ? "显示全部" : `仅看已选（${summary.selectedCount}）`}
                </button>
                <button
                  className="btn btn-secondary btn-sm"
                  type="button"
                  disabled={filteredAccounts.length === 0}
                  onClick={allVisibleSelected ? toggleVisible : selectVisible}
                >
                  {visibleActionLabel}
                </button>
                <button
                  className="btn btn-secondary btn-sm"
                  type="button"
                  disabled={summary.selectedCount === 0}
                  onClick={clearAll}
                >
                  清空已选
                </button>
              </div>
            </div>
            <search className="toolbar sync-scope-filters" aria-label="筛选同步账号">
              <label className="search-field">
                <span className="sr-only">搜索账号标签或 ID</span>
                <Icon name="search" size={15} />
                <input
                  ref={(element) => {
                    initialFocusRef.current = element;
                  }}
                  type="search"
                  placeholder="搜索账号标签或 ID"
                  value={filters.query}
                  onChange={(event) => updateFilters({ query: event.target.value })}
                />
                {filters.query ? (
                  <button
                    className="search-clear"
                    type="button"
                    aria-label="清除搜索"
                    onClick={() => updateFilters({ query: "" })}
                  >
                    <Icon name="x" size={14} />
                  </button>
                ) : null}
              </label>
              <label className="sr-only" htmlFor={`${filterId}-provider`}>
                按注册商筛选
              </label>
              <select
                id={`${filterId}-provider`}
                className="select"
                value={filters.provider}
                onChange={(event) =>
                  updateFilters({ provider: event.target.value as SyncScopeFilters["provider"] })
                }
              >
                <option value="">全部注册商</option>
                {providerOptions.map((provider) => (
                  <option key={provider} value={provider}>
                    {PROVIDER_LABELS[provider]}
                  </option>
                ))}
              </select>
              <label className="sr-only" htmlFor={`${filterId}-status`}>
                按账号状态筛选
              </label>
              <select
                id={`${filterId}-status`}
                className="select"
                value={filters.status}
                onChange={(event) =>
                  updateFilters({ status: event.target.value as SyncScopeFilters["status"] })
                }
              >
                <option value="">全部状态</option>
                {STATUS_FILTER_ORDER.map((status) => (
                  <option key={status} value={status}>
                    {DOMAIN_ACCOUNT_STATUS_LABELS[status]}
                  </option>
                ))}
              </select>
              <label className="sr-only" htmlFor={`${filterId}-skip`}>
                按跳过预览筛选
              </label>
              <select
                id={`${filterId}-skip`}
                className="select"
                value={filters.skip}
                onChange={(event) =>
                  updateFilters({ skip: event.target.value as SyncScopeFilters["skip"] })
                }
              >
                <option value="">全部跳过规则</option>
                <option value="none">不会跳过</option>
                <option value="paused">手动跳过</option>
                <option value="auth_blocked">认证失败阻断</option>
                <option value="fresh" disabled={skipFreshMinutes <= 0}>
                  近期已同步{skipFreshMinutes <= 0 ? "（未启用阈值）" : ""}
                </option>
              </select>
              {viewFiltersActive ? (
                <button className="btn btn-secondary" type="button" onClick={resetFilters}>
                  <Icon name="x" size={13} /> 重置筛选
                </button>
              ) : null}
              <div className="toolbar-spacer" />
              <span className="toolbar-count" role="status" aria-live="polite">
                筛选出 {filteredAccounts.length} / {liveAccounts.length} 个账号
              </span>
            </search>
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
                按当前跳过规则，预计跳过 {summary.skipTotal} 个账号：{skipParts.join("，")}
                。实际结果以服务端为准。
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
                  <span>调整搜索、筛选或“仅看已选”条件，或重置查看全部 live 账号。</span>
                </div>
                <button className="btn btn-secondary btn-sm" type="button" onClick={resetFilters}>
                  重置筛选
                </button>
              </div>
            ) : (
              <div className="table-card">
                <section
                  className="table-scroll"
                  // biome-ignore lint/a11y/noNoninteractiveTabindex: horizontally scrollable table region must be keyboard reachable
                  tabIndex={0}
                  aria-label="可同步账号列表，可横向滚动"
                >
                  <table
                    className="data-table sync-scope-table"
                    style={{
                      minWidth: tableMinWidth(columns, widths, SELECT_COLUMN_WIDTH),
                    }}
                  >
                    <caption className="sr-only">
                      live 账号列表，可按账号标签/ID、注册商、账号状态与跳过预览筛选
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
                            aria-label="选择当前筛选结果"
                            checked={allVisibleSelected}
                            ref={(element) => {
                              if (element) {
                                element.indeterminate = someVisibleSelected && !allVisibleSelected;
                              }
                            }}
                            onChange={toggleVisible}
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
                      {filteredAccounts.map((account) => {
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
              </div>
            )}
          </>
        )}
        <div className="sync-scope-force">
          <label className="check-row">
            <input
              type="checkbox"
              checked={force}
              onChange={(event) => {
                setForce(event.target.checked);
                setError(null);
              }}
            />
            <span>
              <strong>强制同步所选账号</strong>
              <span className="sync-scope-force-help">
                忽略手动跳过、认证失败阻断与新鲜度阈值；认证失败账号可能再次失败。
              </span>
            </span>
          </label>
        </div>
      </div>
    </Dialog>
  );
}
