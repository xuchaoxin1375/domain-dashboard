import {
  type DomainListItem,
  type DomainSort,
  type DomainSummary,
  PROVIDER_LOCK_KNOWN,
  type SortOrder,
} from "@domain-dashboard/shared";
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type Ref,
  useState,
} from "react";
import {
  type DomainColumnFilterKey,
  getDomainColumnFilter,
  isDomainColumnFilterKey,
} from "../lib/domain-filters.js";
import {
  daysUntil,
  formatDateShort,
  formatDateTime,
  relativeTime,
  splitDomain,
} from "../lib/format.js";
import { Icon } from "../lib/icons.js";
import { describeDomainListRegistryFallback } from "../lib/registry-domain.js";
import { tableMinWidth } from "../lib/table-geometry.js";
import {
  type ColumnConfig,
  type ColumnKey,
  type OptionalColumnKey,
  TABLE_COLUMNS,
  type TablePrefsController,
} from "../lib/table-prefs.js";
import type { ListViewMode } from "../lib/view-mode.js";
import { AccountStatusBadge } from "./AccountStatusBadge.js";
import { ProviderBadge } from "./ProviderBadge.js";
import { StatusBadge } from "./StatusBadge.js";
import { StatusHelpButton } from "./StatusHelpButton.js";
import { ColumnResizer } from "./table/ColumnResizer.js";
import { RowContextMenu, type RowContextMenuEntry } from "./table/RowContextMenu.js";
import { FillerBodyCell, FillerHeaderCell, ResizableColgroup } from "./table/TableParts.js";
import { type ColumnOrderDragController, useColumnOrderDrag } from "./table/useColumnOrderDrag.js";

const SELECT_COLUMN_WIDTH = 44;
const ACTIONS_COLUMN_WIDTH = 76;

const CARD_SORT_OPTIONS: ReadonlyArray<readonly [string, string]> = [
  ["name:asc", "域名 A→Z"],
  ["name:desc", "域名 Z→A"],
  ["expiresAt:asc", "到期最近"],
  ["expiresAt:desc", "到期最远"],
  ["status:asc", "状态"],
  ["provider:asc", "注册商"],
  ["updatedAt:desc", "最后同步（最近优先）"],
  ["updatedAt:asc", "最后同步（最久优先）"],
];

interface HeaderFilterProps {
  activeFilterColumn?: DomainColumnFilterKey | null;
  filterValueCounts?: Partial<Record<DomainColumnFilterKey, number>>;
  onToggleFilter?: (key: DomainColumnFilterKey) => void;
  onFilterButtonRef?: (key: DomainColumnFilterKey, element: HTMLButtonElement | null) => void;
}

function FilterTrigger({
  column,
  activeFilterColumn,
  filterCount,
  onToggleFilter,
  onFilterButtonRef,
}: HeaderFilterProps & { column: ColumnConfig; filterCount: number }) {
  if (!isDomainColumnFilterKey(column.key) || !onToggleFilter) return null;
  const key = column.key;
  const meta = getDomainColumnFilter(key);
  const filterLabel = column.label;
  const active = filterCount > 0;
  return (
    <button
      ref={(element) => onFilterButtonRef?.(key, element)}
      className="th-filter"
      type="button"
      aria-label={active ? `筛选${filterLabel}，已选 ${filterCount} 项` : `筛选${filterLabel}`}
      aria-haspopup="dialog"
      aria-expanded={activeFilterColumn === key}
      aria-pressed={active}
      title={active ? `筛选${filterLabel}（已选 ${filterCount} 项）` : `筛选${filterLabel}`}
      data-filter-key={meta.key}
      onClick={(event) => {
        event.stopPropagation();
        onToggleFilter(key);
      }}
    >
      <Icon name="filter" size={14} />
    </button>
  );
}

function SortHeader({
  column,
  sort,
  order,
  onSort,
  prefs,
  drag,
  isLast,
  activeFilterColumn,
  filterValueCounts,
  onToggleFilter,
  onFilterButtonRef,
}: {
  column: ColumnConfig;
  sort: DomainSort;
  order: SortOrder;
  onSort: (sort: DomainSort) => void;
  prefs: TablePrefsController;
  drag: ColumnOrderDragController<ColumnKey>;
  isLast: boolean;
} & HeaderFilterProps) {
  const active = column.sortKey === sort;
  const ariaSort = active ? (order === "asc" ? "ascending" : "descending") : "none";
  const nextOrder = active ? (order === "asc" ? "desc" : "asc") : "asc";
  const filterCount = isDomainColumnFilterKey(column.key)
    ? (filterValueCounts?.[column.key] ?? 0)
    : 0;
  return (
    <th
      scope="col"
      className="data-col"
      aria-sort={ariaSort}
      style={{ width: prefs.prefs.widths[column.key] }}
      {...drag.getHeaderProps(column.key)}
    >
      <div className="th-head">
        <button
          className="th-sort"
          type="button"
          title={column.label}
          onClick={() => onSort(column.sortKey as DomainSort)}
          aria-label={`按${column.label}${nextOrder === "asc" ? "升序" : "降序"}排序`}
        >
          <span className="th-sort-label">{column.label}</span>
          <span className={`sort-icon ${active ? "active" : ""}`}>
            <Icon name={active && order === "asc" ? "chevronUp" : "chevronDown"} size={13} />
          </span>
        </button>
        {column.key === "status" ? <StatusHelpButton /> : null}
        <FilterTrigger
          column={column}
          activeFilterColumn={activeFilterColumn}
          filterCount={filterCount}
          onToggleFilter={onToggleFilter}
          onFilterButtonRef={onFilterButtonRef}
        />
      </div>
      <ColumnResizer
        label={column.label}
        width={prefs.prefs.widths[column.key]}
        min={column.min}
        max={column.max}
        defaultWidth={column.width}
        onChange={(value) => prefs.setWidth(column.key, value)}
        isLast={isLast}
      />
    </th>
  );
}

function PlainHeader({
  column,
  prefs,
  drag,
  isLast,
  activeFilterColumn,
  filterValueCounts,
  onToggleFilter,
  onFilterButtonRef,
}: {
  column: ColumnConfig;
  prefs: TablePrefsController;
  drag: ColumnOrderDragController<ColumnKey>;
  isLast: boolean;
} & HeaderFilterProps) {
  const filterCount = isDomainColumnFilterKey(column.key)
    ? (filterValueCounts?.[column.key] ?? 0)
    : 0;
  const hasFilter = isDomainColumnFilterKey(column.key) && Boolean(onToggleFilter);
  return (
    <th
      scope="col"
      className="data-col"
      style={{ width: prefs.prefs.widths[column.key] }}
      {...drag.getHeaderProps(column.key)}
    >
      <div className="th-head">
        <span className="th-label" title={column.label}>
          {column.label}
        </span>
        {hasFilter ? (
          <FilterTrigger
            column={column}
            activeFilterColumn={activeFilterColumn}
            filterCount={filterCount}
            onToggleFilter={onToggleFilter}
            onFilterButtonRef={onFilterButtonRef}
          />
        ) : null}
      </div>
      <ColumnResizer
        label={column.label}
        width={prefs.prefs.widths[column.key]}
        min={column.min}
        max={column.max}
        defaultWidth={column.width}
        onChange={(value) => prefs.setWidth(column.key, value)}
        isLast={isLast}
      />
    </th>
  );
}

function expiryClass(expiresAt: string | null): string {
  const days = daysUntil(expiresAt);
  return days === null ? "" : days < 0 ? "urgent" : days <= 14 ? "soon" : "";
}

function expiryRelative(expiresAt: string | null): string {
  const days = daysUntil(expiresAt);
  if (days === null) return "无到期数据";
  if (days < 0) return `已过期 ${Math.abs(days)} 天`;
  if (days === 0) return "今天到期";
  return `${days} 天后`;
}

function BodyCell({
  column,
  domain,
  onOpen,
  onCopy,
}: {
  column: ColumnConfig;
  domain: DomainListItem;
  onOpen: () => void;
  onCopy: () => void;
}) {
  if (column.key === "domain") {
    const { base, suffix } = splitDomain(domain.name, domain.tld);
    return (
      <td>
        <button className="domain-open" type="button" onClick={onOpen}>
          <span className="domain-name">
            {base}
            <span className="domain-tld">{suffix}</span>
          </span>
        </button>
      </td>
    );
  }
  if (column.key === "status")
    return (
      <td>
        <StatusBadge status={domain.statusNorm} accountBlocked={domain.accountBlocked} />
      </td>
    );
  if (column.key === "accountStatus")
    return (
      <td>
        <AccountStatusBadge status={domain.accountStatus} accountBlocked={domain.accountBlocked} />
      </td>
    );
  if (column.key === "expiry") {
    const fallback = describeDomainListRegistryFallback(domain, "expiry");
    if (fallback) {
      return (
        <td className="is-registry-fallback" title={fallback.title}>
          <span className="expiry-cell is-registry-fallback">
            {formatDateShort(fallback.expiresAt)}
            <span className="expiry-relative">{expiryRelative(fallback.expiresAt)}</span>
          </span>
          <span className="sr-only">{fallback.srText}</span>
        </td>
      );
    }
    return (
      <td>
        <span className={`expiry-cell ${expiryClass(domain.expiresAt)}`}>
          {formatDateShort(domain.expiresAt)}
          <span className="expiry-relative">{expiryRelative(domain.expiresAt)}</span>
        </span>
      </td>
    );
  }
  if (column.key === "provider")
    return (
      <td>
        <ProviderBadge provider={domain.provider} />
      </td>
    );
  if (column.key === "account")
    return (
      <td className="truncate" title={domain.accountLabel}>
        {domain.accountLabel}
      </td>
    );
  if (column.key === "nameservers") {
    const fallback = describeDomainListRegistryFallback(domain, "nameservers");
    if (fallback) {
      return (
        <td className="ns-cell is-registry-fallback" title={fallback.title}>
          <span className="ns-fallback" aria-hidden="true">
            <span className="ns-fallback-host">{fallback.primaryHost}</span>
            {fallback.extraCount > 0 ? (
              <span className="subtle ns-fallback-more"> +{fallback.extraCount}</span>
            ) : null}
          </span>
          <span className="sr-only">{fallback.srText}</span>
        </td>
      );
    }
    const nameserverTitle =
      domain.nameservers.length > 0
        ? domain.nameservers.map((ns) => ns.host).join(", ")
        : domain.provider === "ultahost"
          ? "Ultahost API 不返回当前名称服务器"
          : domain.provider === "wix"
            ? "Wix 账号资产不返回当前名称服务器"
            : undefined;
    return (
      <td className="ns-cell" title={nameserverTitle}>
        {domain.nameservers[0]?.host ?? "—"}
        {domain.nameservers.length > 1 ? (
          <span className="subtle"> +{domain.nameservers.length - 1}</span>
        ) : null}
      </td>
    );
  }
  if (column.key === "autoRenew") {
    const known = domain.autoRenewKnown;
    return (
      <td>
        <span className={`bool-cell ${known && !domain.autoRenew ? "off" : ""}`}>
          {known ? (domain.autoRenew ? "开启" : "关闭") : "—"}
        </span>
      </td>
    );
  }
  if (column.key === "locked") {
    const fallback = describeDomainListRegistryFallback(domain, "locked");
    if (fallback) {
      return (
        <td title={fallback.title}>
          <span className="bool-cell is-registry-fallback">
            {fallback.locked ? "已锁" : "未锁"}
          </span>
          <span className="sr-only">{fallback.srText}</span>
        </td>
      );
    }
    const known = PROVIDER_LOCK_KNOWN[domain.provider];
    return (
      <td>
        <span className={`bool-cell ${known && !domain.locked ? "off" : ""}`}>
          {known ? (domain.locked ? "已锁" : "未锁") : "—"}
        </span>
      </td>
    );
  }
  if (column.key === "privacy")
    return (
      <td>
        <span className={`bool-cell ${domain.privacy ? "" : "off"}`}>
          {domain.privacy ? "开启" : "关闭"}
        </span>
      </td>
    );
  if (column.key === "lastSync") {
    const syncedAt = formatDateTime(domain.lastSyncedAt);
    return (
      <td className="expiry-cell truncate" title={`最后同步：${syncedAt}`}>
        <span>{relativeTime(domain.lastSyncedAt)}</span>
        <span className="expiry-relative">{syncedAt}</span>
      </td>
    );
  }
  void onCopy;
  return <td>—</td>;
}

export function DomainTable({
  items,
  selected,
  activeId,
  prefs,
  sort,
  order,
  selectAllLabel = "选择当前页全部域名",
  onSort,
  onSortChange,
  onOpen,
  onToggleSelect,
  onTogglePage,
  onCopy,
  viewMode,
  rowContextMenu,
  activeFilterColumn,
  filterValueCounts,
  onToggleFilter,
  onFilterButtonRef,
  scrollRef,
}: {
  items: DomainListItem[];
  selected: Set<string>;
  activeId?: string | null;
  prefs: TablePrefsController;
  sort: DomainSort;
  order: SortOrder;
  selectAllLabel?: string;
  onSort: (sort: DomainSort) => void;
  onSortChange: (sort: DomainSort, order: SortOrder) => void;
  onOpen: (id: string) => void;
  onToggleSelect: (domain: DomainListItem) => void;
  onTogglePage: () => void;
  onCopy: (domain: DomainSummary) => void;
  viewMode: ListViewMode;
  rowContextMenu?: (domain: DomainListItem) => RowContextMenuEntry[];
  scrollRef?: Ref<HTMLElement>;
} & HeaderFilterProps) {
  const [openCardId, setOpenCardId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    domain: DomainListItem;
    x: number;
    y: number;
    focusMode: "pointer" | "keyboard";
    returnFocus: HTMLElement | null;
  } | null>(null);
  const drag = useColumnOrderDrag<ColumnKey>({
    getLabel: (key) => findColumn(key).label,
    onMove: prefs.moveColumnTo,
  });
  const columns = prefs.visibleColumns;
  const lastColumnKey = columns[columns.length - 1]?.key;
  const allSelected = items.length > 0 && items.every((domain) => selected.has(domain.id));
  const someSelected = items.some((domain) => selected.has(domain.id));

  function openRowContextMenu(event: ReactMouseEvent<HTMLTableRowElement>, domain: DomainListItem) {
    if (!rowContextMenu) return;
    const target = event.target;
    if (
      target instanceof Element &&
      target.closest("input, textarea, select, a[href], [contenteditable='true']")
    ) {
      return;
    }
    if (window.getSelection()?.toString().trim()) return;
    event.preventDefault();
    setContextMenu({
      domain,
      x: event.clientX,
      y: event.clientY,
      focusMode: "pointer",
      returnFocus: document.activeElement instanceof HTMLElement ? document.activeElement : null,
    });
  }

  function handleRowContextKeyDown(
    event: ReactKeyboardEvent<HTMLTableRowElement>,
    domain: DomainListItem,
  ) {
    if (!rowContextMenu) return;
    if (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10")) return;
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    setContextMenu({
      domain,
      x: Math.min(window.innerWidth - 270, rect.left + 320),
      y: rect.bottom - 4,
      focusMode: "keyboard",
      returnFocus: document.activeElement instanceof HTMLElement ? document.activeElement : null,
    });
  }

  function closeRowContextMenu(restoreFocus: boolean) {
    const current = contextMenu;
    setContextMenu(null);
    if (restoreFocus && current?.returnFocus?.isConnected) {
      current.returnFocus.focus({ preventScroll: true });
    }
  }

  if (viewMode === "card") {
    return (
      <>
        <div className="domain-cards-toolbar">
          <span>域名状态 · 账号状态</span>
          <StatusHelpButton label="查看判断标准" />
        </div>
        <div className="domain-cards-controls">
          <select
            className="select domain-card-sort"
            aria-label="排序"
            value={`${sort}:${order}`}
            onChange={(event) => {
              const [nextSort, nextOrder] = event.target.value.split(":");
              if (!nextSort || !nextOrder) return;
              onSortChange(nextSort as DomainSort, nextOrder as SortOrder);
            }}
          >
            {CARD_SORT_OPTIONS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <button className="btn btn-secondary btn-sm" type="button" onClick={onTogglePage}>
            {allSelected ? "取消本页已选" : "选择本页全部域名"}
          </button>
        </div>
        <div className="domain-cards">
          {items.map((domain) => {
            const open = openCardId === domain.id;
            const { base, suffix } = splitDomain(domain.name, domain.tld);
            const expiryFallback = describeDomainListRegistryFallback(domain, "expiry");
            const nameserverFallback = describeDomainListRegistryFallback(domain, "nameservers");
            const lockFallback = describeDomainListRegistryFallback(domain, "locked");
            const details: Array<{
              label: string;
              value: string;
              className?: string;
              title?: string;
            }> = [];
            for (const key of prefs.prefs.columnOrder) {
              if (key === "account" || !prefs.prefs.columns[key as OptionalColumnKey]) continue;
              if (key === "nameservers")
                details.push({
                  label: "名称服务器",
                  value:
                    nameserverFallback?.cardText ??
                    (domain.nameservers.map((ns) => ns.host).join(", ") ||
                      (domain.provider === "ultahost"
                        ? "未知（Ultahost API 不返回）"
                        : domain.provider === "wix"
                          ? "未知（Wix 账号资产不返回当前名称服务器）"
                          : "")),
                  className: nameserverFallback ? "mono registry-fallback-text" : "mono",
                  title: nameserverFallback?.title,
                });
              else if (key === "autoRenew")
                details.push({
                  label: "自动续费",
                  value: domain.autoRenewKnown ? (domain.autoRenew ? "开启" : "关闭") : "—",
                });
              else if (key === "locked")
                details.push({
                  label: "转移锁",
                  value:
                    lockFallback?.cardText ??
                    (PROVIDER_LOCK_KNOWN[domain.provider]
                      ? domain.locked
                        ? "已锁"
                        : "未锁"
                      : "—"),
                  className: lockFallback ? "registry-fallback-text" : undefined,
                  title: lockFallback?.title,
                });
              else if (key === "privacy")
                details.push({ label: "隐私保护", value: domain.privacy ? "开启" : "关闭" });
              else if (key === "lastSync")
                details.push({
                  label: "最后同步",
                  value: `${relativeTime(domain.lastSyncedAt)} · ${formatDateTime(domain.lastSyncedAt)}`,
                });
            }
            return (
              <article
                className="domain-card"
                data-open={open}
                data-active={domain.id === activeId}
                key={domain.id}
              >
                <div className="domain-card-head">
                  <input
                    className="row-check"
                    type="checkbox"
                    aria-label={`选择 ${domain.name}`}
                    checked={selected.has(domain.id)}
                    onChange={() => onToggleSelect(domain)}
                    style={{ marginTop: 3 }}
                  />
                  <div className="domain-card-main">
                    <div className="domain-card-title">
                      <button
                        className="domain-open"
                        type="button"
                        onClick={() => onOpen(domain.id)}
                      >
                        <span className="domain-name">
                          {base}
                          <span className="domain-tld">{suffix}</span>
                        </span>
                      </button>
                    </div>
                    <div className="domain-card-badges">
                      <StatusBadge
                        status={domain.statusNorm}
                        accountBlocked={domain.accountBlocked}
                        showScope
                      />
                      <AccountStatusBadge
                        status={domain.accountStatus}
                        accountBlocked={domain.accountBlocked}
                        showScope
                      />
                    </div>
                    <dl className="detail-pairs domain-card-fields">
                      <div style={{ display: "contents" }}>
                        <dt>到期</dt>
                        <dd
                          className={expiryFallback ? "registry-fallback-text" : undefined}
                          title={expiryFallback?.title}
                        >
                          {expiryFallback
                            ? expiryFallback.cardText
                            : `${formatDateShort(domain.expiresAt)} · ${expiryRelative(domain.expiresAt)}`}
                        </dd>
                      </div>
                      <div style={{ display: "contents" }}>
                        <dt>注册商</dt>
                        <dd>
                          <ProviderBadge provider={domain.provider} />
                        </dd>
                      </div>
                      {prefs.prefs.columns.account ? (
                        <div style={{ display: "contents" }}>
                          <dt>账号</dt>
                          <dd className="truncate" title={domain.accountLabel}>
                            {domain.accountLabel}
                          </dd>
                        </div>
                      ) : null}
                    </dl>
                  </div>
                  <div className="table-actions">
                    <button
                      className="icon-btn icon-btn-sm"
                      type="button"
                      aria-label={`编辑 ${domain.name}`}
                      title="编辑名称服务器"
                      onClick={() => onOpen(domain.id)}
                    >
                      <Icon name="pencil" size={15} />
                    </button>
                  </div>
                </div>
                <button
                  className="domain-card-expand"
                  type="button"
                  aria-expanded={open}
                  onClick={() => setOpenCardId(open ? null : domain.id)}
                >
                  <span>{details.length > 0 ? "更多字段与操作" : "原始状态与操作"}</span>
                  <Icon name="chevronDown" size={14} />
                </button>
                <div className="domain-card-details">
                  <dl className="detail-pairs">
                    {details.map((detail) => (
                      <div key={detail.label} style={{ display: "contents" }}>
                        <dt>{detail.label}</dt>
                        <dd className={detail.className} title={detail.title}>
                          {detail.value}
                        </dd>
                      </div>
                    ))}
                    <dt>原始状态</dt>
                    <dd className="mono">{domain.statusRaw}</dd>
                  </dl>
                  <div style={{ display: "flex", gap: 6, marginTop: 10, flexWrap: "wrap" }}>
                    <button
                      className="btn btn-secondary btn-sm"
                      type="button"
                      onClick={() => onOpen(domain.id)}
                    >
                      查看详情
                    </button>
                    <button
                      className="btn btn-secondary btn-sm"
                      type="button"
                      onClick={() => onCopy(domain)}
                    >
                      <Icon name="copy" size={13} /> 复制域名
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </>
    );
  }

  return (
    <>
      <section
        ref={scrollRef}
        className="table-scroll domains-table-scroll"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: horizontally scrollable table region must be keyboard reachable
        tabIndex={0}
        aria-label="域名列表，可横向滚动"
      >
        <span className="sr-only" role="status" aria-live="polite">
          {drag.liveMessage}
        </span>
        <table
          className="data-table"
          style={{
            minWidth: tableMinWidth(
              columns,
              prefs.prefs.widths,
              SELECT_COLUMN_WIDTH + ACTIONS_COLUMN_WIDTH,
            ),
          }}
        >
          <caption className="sr-only">域名列表</caption>
          <ResizableColgroup
            columns={columns}
            widths={prefs.prefs.widths}
            leadingWidth={SELECT_COLUMN_WIDTH}
            trailingWidth={ACTIONS_COLUMN_WIDTH}
          />
          <thead>
            <tr>
              <th scope="col" className="col-check">
                <input
                  className="page-check"
                  type="checkbox"
                  aria-label={selectAllLabel}
                  checked={allSelected}
                  ref={(element) => {
                    if (element) element.indeterminate = someSelected && !allSelected;
                  }}
                  disabled={items.length === 0}
                  onChange={onTogglePage}
                />
              </th>
              {columns.map((column) =>
                column.sortKey ? (
                  <SortHeader
                    key={column.key}
                    column={column}
                    sort={sort}
                    order={order}
                    onSort={onSort}
                    prefs={prefs}
                    drag={drag}
                    isLast={column.key === lastColumnKey}
                    activeFilterColumn={activeFilterColumn}
                    filterValueCounts={filterValueCounts}
                    onToggleFilter={onToggleFilter}
                    onFilterButtonRef={onFilterButtonRef}
                  />
                ) : (
                  <PlainHeader
                    key={column.key}
                    column={column}
                    prefs={prefs}
                    drag={drag}
                    isLast={column.key === lastColumnKey}
                    activeFilterColumn={activeFilterColumn}
                    filterValueCounts={filterValueCounts}
                    onToggleFilter={onToggleFilter}
                    onFilterButtonRef={onFilterButtonRef}
                  />
                ),
              )}
              <FillerHeaderCell />
              <th scope="col" className="col-actions">
                <span className="sr-only">操作</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((domain) => (
              <tr
                className={`is-clickable ${selected.has(domain.id) ? "is-selected" : ""} ${
                  domain.id === activeId ? "is-active" : ""
                } ${contextMenu?.domain.id === domain.id ? "is-context-target" : ""}`.trim()}
                key={domain.id}
                onContextMenu={(event) => openRowContextMenu(event, domain)}
                onKeyDown={(event) => handleRowContextKeyDown(event, domain)}
                onClick={(event) => {
                  if (
                    (event.target as HTMLElement).closest(
                      "button, a, input, select, textarea, label, summary",
                    )
                  ) {
                    return;
                  }
                  if (window.getSelection()?.toString().trim()) return;
                  onOpen(domain.id);
                }}
              >
                <td className="col-check">
                  <input
                    className="row-check"
                    type="checkbox"
                    aria-label={`选择 ${domain.name}`}
                    checked={selected.has(domain.id)}
                    onChange={() => onToggleSelect(domain)}
                  />
                </td>
                {columns.map((column) => (
                  <BodyCell
                    key={column.key}
                    column={column}
                    domain={domain}
                    onOpen={() => onOpen(domain.id)}
                    onCopy={() => onCopy(domain)}
                  />
                ))}
                <FillerBodyCell />
                <td className="col-actions">
                  <span className="table-actions">
                    <button
                      className="icon-btn icon-btn-sm"
                      type="button"
                      aria-label={`编辑 ${domain.name}`}
                      title="编辑名称服务器"
                      onClick={() => onOpen(domain.id)}
                    >
                      <Icon name="pencil" size={15} />
                    </button>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      {contextMenu && rowContextMenu ? (
        <RowContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          targetLabel={contextMenu.domain.name}
          ariaLabel={`${contextMenu.domain.name} 操作`}
          items={rowContextMenu(contextMenu.domain)}
          focusMode={contextMenu.focusMode}
          onClose={closeRowContextMenu}
        />
      ) : null}
    </>
  );
}

export function findColumn(key: ColumnKey): ColumnConfig {
  return TABLE_COLUMNS.find((column) => column.key === key) ?? TABLE_COLUMNS[0]!;
}
