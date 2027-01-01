import type { WhoisBatchItem } from "@domain-dashboard/shared";
import { type CSSProperties, type ReactNode, type RefObject, useRef } from "react";
import { formatDateShort, formatDateTime, formatDuration } from "../lib/format.js";
import { Icon } from "../lib/icons.js";
import { tableMinWidth } from "../lib/table-geometry.js";
import {
  type TablePrefsController,
  WHOIS_RESULT_COLUMNS,
  type WhoisOptionalColumnKey,
  type WhoisResultColumnConfig,
  type WhoisResultColumnKey,
} from "../lib/table-prefs.js";
import type { WhoisColumnFilterKey } from "../lib/whois-result.js";
import { ColumnResizer } from "./table/ColumnResizer.js";
import { TableOverlayScrollbars } from "./table/TableOverlayScrollbars.js";
import { FillerBodyCell, FillerHeaderCell, ResizableColgroup } from "./table/TableParts.js";
import { useColumnOrderDrag } from "./table/useColumnOrderDrag.js";
import { WhoisStatusBadge } from "./WhoisStatusBadge.js";

export type WhoisResultPrefsController = TablePrefsController<
  WhoisResultColumnConfig,
  WhoisOptionalColumnKey
>;

export function whoisRowMessage(item: WhoisBatchItem): string {
  if (item.status === "queued") return "等待查询";
  if (item.status === "running") return "正在查询";
  if (item.errorMessage) return item.errorMessage;
  if (item.holdStatuses.length > 0) return `注册局状态包含 ${item.holdStatuses.join("、")}`;
  if (item.warnings.length > 0) return item.warnings[0] ?? "—";
  if (item.status === "not_registered") {
    return item.source === "rdap" ? "RDAP 未找到记录" : "WHOIS 返回未注册";
  }
  return "—";
}

function renderCell(
  item: WhoisBatchItem,
  key: WhoisResultColumnKey,
  message: string,
  onOpen: (item: WhoisBatchItem) => void,
) {
  switch (key) {
    case "domain":
      return (
        <td>
          <button
            className="domain-open"
            type="button"
            title={`查看 ${item.domain} 详情`}
            onClick={(event) => {
              event.stopPropagation();
              onOpen(item);
            }}
          >
            <span className="domain-name">{item.domain}</span>
          </button>
        </td>
      );
    case "status":
      return (
        <td>
          <WhoisStatusBadge status={item.status} />
        </td>
      );
    case "registrar":
      return (
        <td>
          <span className="import-cell-text" title={item.registrar ?? "—"}>
            {item.registrar ?? "—"}
          </span>
        </td>
      );
    case "expiresAt":
      return (
        <td>
          <span className="import-cell-text mono" title={item.expiresAt ?? "—"}>
            {formatDateShort(item.expiresAt)}
          </span>
        </td>
      );
    case "source":
      return (
        <td>
          {item.source ? (
            <span className="kind-badge">{item.source === "rdap" ? "RDAP" : "WHOIS"}</span>
          ) : (
            <span className="subtle">—</span>
          )}
        </td>
      );
    case "message":
      return (
        <td>
          <span className="import-cell-text" title={message}>
            {message}
          </span>
        </td>
      );
    case "registry":
      return (
        <td>
          <span className="import-cell-text" title={item.registry ?? "—"}>
            {item.registry ?? "—"}
          </span>
        </td>
      );
    case "createdAt":
      return (
        <td>
          <span className="import-cell-text mono" title={item.createdAt ?? "—"}>
            {formatDateShort(item.createdAt)}
          </span>
        </td>
      );
    case "updatedAt":
      return (
        <td>
          <span className="import-cell-text mono" title={item.updatedAt ?? "—"}>
            {formatDateShort(item.updatedAt)}
          </span>
        </td>
      );
    case "nameservers": {
      const text = item.nameservers.join(", ");
      return (
        <td>
          <span className="import-cell-text mono" title={text || "—"}>
            {text || "—"}
          </span>
        </td>
      );
    }
    case "statuses": {
      const text = item.statuses.join(", ");
      return (
        <td>
          <span className="import-cell-text mono" title={text || "—"}>
            {text || "—"}
          </span>
        </td>
      );
    }
    case "abuseEmail":
      return (
        <td>
          <span className="import-cell-text mono" title={item.abuseEmail ?? "—"}>
            {item.abuseEmail ?? "—"}
          </span>
        </td>
      );
    case "dnssec":
      return (
        <td>
          <span className="import-cell-text">
            {item.dnssec === null ? "—" : item.dnssec ? "已启用" : "未启用"}
          </span>
        </td>
      );
    case "whoisServer":
      return (
        <td>
          <span className="import-cell-text mono" title={item.whoisServer ?? "—"}>
            {item.whoisServer ?? "—"}
          </span>
        </td>
      );
    case "fetchedAt":
      return (
        <td>
          <span className="import-cell-text mono" title={item.fetchedAt ?? "—"}>
            {formatDateTime(item.fetchedAt)}
          </span>
        </td>
      );
    case "durationMs":
      return (
        <td>
          <span
            className="import-cell-text mono"
            title={
              item.fetchedAt && item.status !== "invalid" ? `${item.durationMs} ms` : undefined
            }
          >
            {item.fetchedAt && item.status !== "invalid" ? formatDuration(item.durationMs) : "—"}
          </span>
        </td>
      );
  }
}

const SELECT_COLUMN_WIDTH = 44;

export function WhoisResultTable({
  items,
  prefs,
  activeDomain,
  onOpen,
  selectedDomains,
  pageAllSelected = false,
  pageSomeSelected = false,
  onTogglePage,
  onToggleSelect,
  selectionDisabled = false,
  scrollRef,
  cardStyle,
  batchActive = false,
  bulkBar,
  footer,
  emptyState,
  label = "注册局查询结果",
  activeColumnFilter = null,
  columnFilterCounts,
  onToggleColumnFilter,
  onFilterButtonRef,
  tableRef,
  onAutoFitColumn,
}: {
  items: WhoisBatchItem[];
  prefs: WhoisResultPrefsController;
  activeDomain: string | null;
  onOpen: (item: WhoisBatchItem) => void;
  selectedDomains?: ReadonlySet<string>;
  pageAllSelected?: boolean;
  pageSomeSelected?: boolean;
  onTogglePage?: () => void;
  onToggleSelect?: (domain: string) => void;
  selectionDisabled?: boolean;
  scrollRef?: RefObject<HTMLElement | null>;
  cardStyle?: CSSProperties;
  batchActive?: boolean;
  bulkBar?: ReactNode;
  footer?: ReactNode;
  emptyState?: ReactNode;
  label?: string;
  activeColumnFilter?: WhoisColumnFilterKey | null;
  columnFilterCounts?: Partial<Record<WhoisColumnFilterKey, number>>;
  onToggleColumnFilter?: (key: WhoisColumnFilterKey) => void;
  onFilterButtonRef?: (key: WhoisColumnFilterKey, element: HTMLButtonElement | null) => void;
  tableRef?: RefObject<HTMLTableElement | null>;
  onAutoFitColumn?: (key: WhoisResultColumnKey) => void;
}) {
  const columns = prefs.visibleColumns;
  const widths = prefs.prefs.widths;
  const selectable = selectedDomains !== undefined && onToggleSelect !== undefined;
  const leadingWidth = selectable ? SELECT_COLUMN_WIDTH : 0;
  const fallbackScrollRef = useRef<HTMLElement | null>(null);
  const resolvedScrollRef = scrollRef ?? fallbackScrollRef;
  const drag = useColumnOrderDrag<WhoisResultColumnKey>({
    getLabel: (key) => WHOIS_RESULT_COLUMNS.find((column) => column.key === key)?.label ?? key,
    onMove: prefs.moveColumnTo,
  });

  return (
    <div
      className="table-card whois-result-card table-viewport-card"
      style={cardStyle}
      data-bulk-mode={batchActive ? "true" : "false"}
    >
      <span className="sr-only" role="status" aria-live="polite">
        {drag.liveMessage}
      </span>
      {items.length === 0 && emptyState ? (
        emptyState
      ) : (
        <div className="table-scroll-frame">
          <section
            ref={resolvedScrollRef}
            className="table-scroll"
            // biome-ignore lint/a11y/noNoninteractiveTabindex: horizontally scrollable table region must be keyboard reachable
            tabIndex={0}
            aria-label={`${label}表，可横向滚动`}
          >
            <table
              ref={tableRef}
              className="data-table"
              style={{ minWidth: tableMinWidth(columns, widths, leadingWidth) }}
            >
              <caption className="sr-only">{label}</caption>
              <ResizableColgroup
                columns={columns}
                widths={widths}
                leadingWidth={selectable ? SELECT_COLUMN_WIDTH : undefined}
              />
              <thead>
                <tr>
                  {selectable ? (
                    <th scope="col" className="col-check">
                      <input
                        className="page-check"
                        type="checkbox"
                        aria-label={
                          pageAllSelected
                            ? `取消本页已选 ${items.length} 个结果`
                            : `选择本页全部 ${items.length} 个结果`
                        }
                        title={
                          pageAllSelected
                            ? `取消本页已选 ${items.length} 个结果`
                            : `选择本页全部 ${items.length} 个结果`
                        }
                        checked={pageAllSelected}
                        disabled={items.length === 0 || selectionDisabled}
                        ref={(element) => {
                          if (element) element.indeterminate = pageSomeSelected && !pageAllSelected;
                        }}
                        onChange={() => onTogglePage?.()}
                      />
                    </th>
                  ) : null}
                  {columns.map((column, index) => {
                    const width = widths[column.key] ?? column.width;
                    const filterKey =
                      column.key === "status" || column.key === "source" ? column.key : null;
                    const filterCount = filterKey ? (columnFilterCounts?.[filterKey] ?? 0) : 0;
                    const activeFilter = filterKey !== null && activeColumnFilter === filterKey;
                    return (
                      <th
                        key={column.key}
                        scope="col"
                        className="data-col"
                        style={{ width }}
                        {...drag.getHeaderProps(column.key)}
                      >
                        {filterKey && onToggleColumnFilter ? (
                          <div className="th-head">
                            <span className="th-label" title={column.label}>
                              {column.label}
                            </span>
                            <button
                              ref={(element) => onFilterButtonRef?.(filterKey, element)}
                              className="th-filter"
                              type="button"
                              aria-label={
                                filterCount > 0
                                  ? `筛选${column.label}，已选 ${filterCount} 项`
                                  : `筛选${column.label}`
                              }
                              aria-haspopup="dialog"
                              aria-expanded={activeFilter}
                              aria-pressed={filterCount > 0}
                              title={
                                filterCount > 0
                                  ? `筛选${column.label}（已选 ${filterCount} 项）`
                                  : `筛选${column.label}`
                              }
                              data-filter-key={filterKey}
                              onClick={(event) => {
                                event.stopPropagation();
                                onToggleColumnFilter(filterKey);
                              }}
                            >
                              <Icon name="filter" size={14} />
                            </button>
                          </div>
                        ) : (
                          <span className="th-label" title={column.label}>
                            {column.label}
                          </span>
                        )}
                        <ColumnResizer
                          label={column.label}
                          width={width}
                          min={column.min}
                          max={column.max}
                          defaultWidth={column.width}
                          onChange={(value) => prefs.setWidth(column.key, value)}
                          onAutoFit={
                            onAutoFitColumn ? () => onAutoFitColumn(column.key) : undefined
                          }
                          isLast={index === columns.length - 1}
                        />
                      </th>
                    );
                  })}
                  <FillerHeaderCell />
                </tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  const message = whoisRowMessage(item);
                  const selected = selectedDomains?.has(item.domain) ?? false;
                  return (
                    <tr
                      key={item.domain}
                      className={[
                        "is-clickable",
                        activeDomain === item.domain ? "is-active" : "",
                        selected ? "is-selected" : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      onClick={(event) => {
                        if (
                          (event.target as HTMLElement).closest(
                            "button, a, input, select, textarea, label, summary",
                          )
                        ) {
                          return;
                        }
                        if (window.getSelection()?.toString().trim()) return;
                        onOpen(item);
                      }}
                    >
                      {selectable ? (
                        <td className="col-check">
                          <input
                            className="row-check"
                            type="checkbox"
                            aria-label={`选择结果 ${item.domain}`}
                            checked={selected}
                            disabled={selectionDisabled}
                            onClick={(event) => event.stopPropagation()}
                            onChange={() => onToggleSelect?.(item.domain)}
                          />
                        </td>
                      ) : null}
                      {columns.map((column) => (
                        <WhoisResultCell
                          key={column.key}
                          item={item}
                          columnKey={column.key}
                          message={message}
                          onOpen={onOpen}
                        />
                      ))}
                      <FillerBodyCell />
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
          <TableOverlayScrollbars
            targetRef={resolvedScrollRef}
            horizontalLabel={`横向滚动${label}`}
            verticalLabel={`纵向滚动${label}`}
          />
        </div>
      )}
      {bulkBar}
      {footer}
    </div>
  );
}

function WhoisResultCell({
  item,
  columnKey,
  message,
  onOpen,
}: {
  item: WhoisBatchItem;
  columnKey: WhoisResultColumnKey;
  message: string;
  onOpen: (item: WhoisBatchItem) => void;
}) {
  return renderCell(item, columnKey, message, onOpen);
}
