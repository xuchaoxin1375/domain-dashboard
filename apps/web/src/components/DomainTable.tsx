import type { DomainSort, DomainSummary, SortOrder } from "@domain-dashboard/shared";
import { useEffect, useRef, useState } from "react";
import { daysUntil, formatDateShort, splitDomain } from "../lib/format.js";
import { Icon } from "../lib/icons.js";
import {
  type ColumnConfig,
  type ColumnKey,
  TABLE_COLUMNS,
  type TablePrefsController,
} from "../lib/table-prefs.js";
import { ProviderBadge } from "./ProviderBadge.js";
import { StatusBadge } from "./StatusBadge.js";

const SELECT_COLUMN_WIDTH = 44;
const ACTIONS_COLUMN_WIDTH = 76;

function Resizer({ column, prefs }: { column: ColumnConfig; prefs: TablePrefsController }) {
  const width = prefs.prefs.widths[column.key];
  const drag = useRef<{ x: number; width: number } | null>(null);
  const [active, setActive] = useState(false);

  useEffect(() => {
    if (!active) return;
    document.body.classList.add("col-resizing");
    const stop = () => {
      drag.current = null;
      setActive(false);
    };
    const onVisibility = () => {
      if (document.hidden) stop();
    };
    window.addEventListener("blur", stop);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.body.classList.remove("col-resizing");
      window.removeEventListener("blur", stop);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [active]);

  function onPointerDown(event: React.PointerEvent<HTMLSpanElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, width };
    setActive(true);
  }

  function onPointerMove(event: React.PointerEvent<HTMLSpanElement>) {
    if (!drag.current) return;
    prefs.setWidth(column.key, drag.current.width + event.clientX - drag.current.x);
  }

  function onPointerUp() {
    if (!drag.current) return;
    drag.current = null;
    setActive(false);
  }

  function onPointerCancel() {
    if (!drag.current) return;
    prefs.setWidth(column.key, drag.current.width);
    drag.current = null;
    setActive(false);
  }

  function onLostPointerCapture() {
    if (!drag.current) return;
    prefs.setWidth(column.key, drag.current.width);
    drag.current = null;
    setActive(false);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLSpanElement>) {
    if (event.key === "Escape" && drag.current) {
      event.preventDefault();
      prefs.setWidth(column.key, drag.current.width);
      drag.current = null;
      setActive(false);
      return;
    }
    const step = event.shiftKey ? 32 : 8;
    let next = width;
    if (event.key === "ArrowLeft") next -= step;
    else if (event.key === "ArrowRight") next += step;
    else if (event.key === "Home") next = column.min;
    else if (event.key === "End") next = column.max;
    else if (event.key === "Enter") next = column.width;
    else return;
    event.preventDefault();
    prefs.setWidth(column.key, next);
  }

  return (
    // biome-ignore lint/a11y/useSemanticElements: the handle is an interactive separator, not a thematic break
    <span
      className="col-resizer"
      role="separator"
      aria-orientation="vertical"
      aria-label={`调整${column.label}列宽`}
      aria-valuemin={column.min}
      aria-valuemax={column.max}
      aria-valuenow={width}
      tabIndex={0}
      data-active={active || undefined}
      title="拖动调整列宽；双击恢复默认；方向键 8px，Shift 32px，Home 最小，End 最大，Enter 恢复"
      onDoubleClick={() => prefs.setWidth(column.key, column.width)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onLostPointerCapture={onLostPointerCapture}
      onKeyDown={onKeyDown}
    />
  );
}

function SortHeader({
  column,
  sort,
  order,
  onSort,
  prefs,
}: {
  column: ColumnConfig;
  sort: DomainSort;
  order: SortOrder;
  onSort: (sort: DomainSort) => void;
  prefs: TablePrefsController;
}) {
  const active = column.sortKey === sort;
  const ariaSort = active ? (order === "asc" ? "ascending" : "descending") : "none";
  const nextOrder = active ? (order === "asc" ? "desc" : "asc") : "asc";
  return (
    <th
      scope="col"
      className="data-col"
      aria-sort={ariaSort}
      style={{ width: prefs.prefs.widths[column.key] }}
    >
      <button
        className="th-sort"
        type="button"
        onClick={() => onSort(column.sortKey as DomainSort)}
        aria-label={`按${column.label}${nextOrder === "asc" ? "升序" : "降序"}排序`}
      >
        <span>{column.label}</span>
        <span className={`sort-icon ${active ? "active" : ""}`}>
          <Icon name={active && order === "asc" ? "chevronUp" : "chevronDown"} size={13} />
        </span>
      </button>
      <Resizer column={column} prefs={prefs} />
    </th>
  );
}

function PlainHeader({ column, prefs }: { column: ColumnConfig; prefs: TablePrefsController }) {
  return (
    <th scope="col" className="data-col" style={{ width: prefs.prefs.widths[column.key] }}>
      <span className="th-label">{column.label}</span>
      <Resizer column={column} prefs={prefs} />
    </th>
  );
}

function expiryClass(domain: DomainSummary): string {
  const days = daysUntil(domain.expiresAt);
  return days === null ? "" : days < 0 ? "urgent" : days <= 14 ? "soon" : "";
}

function expiryRelative(domain: DomainSummary): string {
  const days = daysUntil(domain.expiresAt);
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
  domain: DomainSummary;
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
        <StatusBadge status={domain.statusNorm} />
      </td>
    );
  if (column.key === "expiry") {
    return (
      <td>
        <span className={`expiry-cell ${expiryClass(domain)}`}>
          {formatDateShort(domain.expiresAt)}
          <span className="expiry-relative">{expiryRelative(domain)}</span>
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
    return (
      <td className="ns-cell" title={domain.nameservers.map((ns) => ns.host).join(", ")}>
        {domain.nameservers[0]?.host ?? "—"}
        {domain.nameservers.length > 1 ? (
          <span className="subtle"> +{domain.nameservers.length - 1}</span>
        ) : null}
      </td>
    );
  }
  if (column.key === "autoRenew")
    return (
      <td>
        <span className={`bool-cell ${domain.autoRenew ? "" : "off"}`}>
          {domain.autoRenew ? "开启" : "关闭"}
        </span>
      </td>
    );
  if (column.key === "locked")
    return (
      <td>
        <span className={`bool-cell ${domain.locked ? "" : "off"}`}>
          {domain.locked ? "已锁" : "未锁"}
        </span>
      </td>
    );
  if (column.key === "privacy")
    return (
      <td>
        <span className={`bool-cell ${domain.privacy ? "" : "off"}`}>
          {domain.privacy ? "开启" : "关闭"}
        </span>
      </td>
    );
  void onCopy;
  return <td>—</td>;
}

export function DomainTable({
  items,
  selected,
  prefs,
  sort,
  order,
  onSort,
  onOpen,
  onToggleSelect,
  onTogglePage,
  onCopy,
  onChangeNameservers,
  isNarrow,
}: {
  items: DomainSummary[];
  selected: Set<string>;
  prefs: TablePrefsController;
  sort: DomainSort;
  order: SortOrder;
  onSort: (sort: DomainSort) => void;
  onOpen: (id: string) => void;
  onToggleSelect: (id: string) => void;
  onTogglePage: () => void;
  onCopy: (domain: DomainSummary) => void;
  onChangeNameservers: (id: string) => void;
  isNarrow: boolean;
}) {
  const [openCardId, setOpenCardId] = useState<string | null>(null);
  const columns = prefs.visibleColumns;
  const eligible = items.filter((domain) => domain.accountMode === "read_write");
  const allSelected = eligible.length > 0 && eligible.every((domain) => selected.has(domain.id));
  const someSelected = eligible.some((domain) => selected.has(domain.id));

  if (isNarrow) {
    return (
      <div className="domain-cards" style={{ display: "flex" }}>
        {items.map((domain) => {
          const open = openCardId === domain.id;
          const { base, suffix } = splitDomain(domain.name, domain.tld);
          const details: Array<[string, string]> = [];
          for (const key of prefs.prefs.optionalOrder) {
            if (key === "account" || !prefs.prefs.columns[key]) continue;
            if (key === "nameservers")
              details.push(["名称服务器", domain.nameservers.map((ns) => ns.host).join(", ")]);
            else if (key === "autoRenew")
              details.push(["自动续费", domain.autoRenew ? "开启" : "关闭"]);
            else if (key === "locked") details.push(["转移锁", domain.locked ? "已锁" : "未锁"]);
            else if (key === "privacy")
              details.push(["隐私保护", domain.privacy ? "开启" : "关闭"]);
          }
          return (
            <article className="domain-card" data-open={open} key={domain.id}>
              <div className="domain-card-head">
                <input
                  className="row-check"
                  type="checkbox"
                  aria-label={`选择 ${domain.name}`}
                  checked={selected.has(domain.id)}
                  disabled={domain.accountMode !== "read_write"}
                  onChange={() => onToggleSelect(domain.id)}
                  style={{ marginTop: 3 }}
                />
                <div className="domain-card-main">
                  <div className="domain-card-title">
                    <button className="domain-open" type="button" onClick={() => onOpen(domain.id)}>
                      <span className="domain-name">
                        {base}
                        <span className="domain-tld">{suffix}</span>
                      </span>
                    </button>
                    <StatusBadge status={domain.statusNorm} />
                  </div>
                  <div className="domain-card-meta">
                    <span>
                      {formatDateShort(domain.expiresAt)} · {expiryRelative(domain)}
                    </span>
                    <span>
                      <ProviderBadge provider={domain.provider} />
                    </span>
                    {prefs.prefs.columns.account ? <span>{domain.accountLabel}</span> : null}
                  </div>
                </div>
                <div className="table-actions">
                  <button
                    className="icon-btn icon-btn-sm"
                    type="button"
                    aria-label={`变更 ${domain.name} 的名称服务器`}
                    title={
                      domain.accountMode === "read_write"
                        ? "变更名称服务器"
                        : "账号为只读，不能变更"
                    }
                    disabled={domain.accountMode !== "read_write"}
                    onClick={() => onChangeNameservers(domain.id)}
                  >
                    <Icon name="network" size={15} />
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
                  {details.map(([label, value]) => (
                    <div key={label} style={{ display: "contents" }}>
                      <dt>{label}</dt>
                      <dd className={label === "名称服务器" ? "mono" : undefined}>{value}</dd>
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
    );
  }

  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: horizontally scrollable table region must be keyboard reachable
    <section className="table-scroll" tabIndex={0} aria-label="域名列表，可横向滚动">
      <table
        className="data-table"
        style={{
          minWidth:
            SELECT_COLUMN_WIDTH +
            ACTIONS_COLUMN_WIDTH +
            columns.reduce((sum, column) => sum + prefs.prefs.widths[column.key], 0),
        }}
      >
        <caption className="sr-only">域名列表</caption>
        <colgroup>
          <col style={{ width: SELECT_COLUMN_WIDTH }} />
          {columns.map((column) => (
            <col key={column.key} style={{ width: prefs.prefs.widths[column.key] }} />
          ))}
          <col />
          <col style={{ width: ACTIONS_COLUMN_WIDTH }} />
        </colgroup>
        <thead>
          <tr>
            <th scope="col" className="col-check">
              <input
                className="page-check"
                type="checkbox"
                aria-label="选择当前页可变更域名"
                checked={allSelected}
                ref={(element) => {
                  if (element) element.indeterminate = someSelected && !allSelected;
                }}
                disabled={eligible.length === 0}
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
                />
              ) : (
                <PlainHeader key={column.key} column={column} prefs={prefs} />
              ),
            )}
            <th scope="col" className="col-filler" />
            <th scope="col" className="col-actions">
              <span className="sr-only">操作</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((domain) => (
            <tr className={selected.has(domain.id) ? "is-selected" : ""} key={domain.id}>
              <td className="col-check">
                <input
                  className="row-check"
                  type="checkbox"
                  aria-label={`选择 ${domain.name}`}
                  checked={selected.has(domain.id)}
                  disabled={domain.accountMode !== "read_write"}
                  onChange={() => onToggleSelect(domain.id)}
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
              <td className="col-filler" />
              <td className="col-actions">
                <span className="table-actions">
                  <button
                    className="icon-btn icon-btn-sm"
                    type="button"
                    aria-label={`查看 ${domain.name} 详情`}
                    title="查看详情"
                    onClick={() => onOpen(domain.id)}
                  >
                    <Icon name="eye" size={15} />
                  </button>
                  <button
                    className="icon-btn icon-btn-sm"
                    type="button"
                    aria-label={`变更 ${domain.name} 的名称服务器`}
                    title={
                      domain.accountMode === "read_write"
                        ? "变更名称服务器"
                        : "账号为只读，不能变更"
                    }
                    disabled={domain.accountMode !== "read_write"}
                    onClick={() => onChangeNameservers(domain.id)}
                  >
                    <Icon name="network" size={15} />
                  </button>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export function findColumn(key: ColumnKey): ColumnConfig {
  return TABLE_COLUMNS.find((column) => column.key === key) ?? TABLE_COLUMNS[0]!;
}
