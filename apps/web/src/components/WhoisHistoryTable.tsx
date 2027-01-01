import type { WhoisHistorySummary } from "@domain-dashboard/shared";
import type { ReactNode } from "react";
import { useRef } from "react";
import { formatDateTime, formatDuration } from "../lib/format.js";
import { Icon } from "../lib/icons.js";
import { tableMinWidth } from "../lib/table-geometry.js";
import { WHOIS_HISTORY_COLUMNS, type WhoisHistoryColumnKey } from "../lib/table-prefs.js";
import { useColumnWidths } from "../lib/use-column-widths.js";
import { ColumnResizer } from "./table/ColumnResizer.js";
import { TableOverlayScrollbars } from "./table/TableOverlayScrollbars.js";
import { FillerBodyCell, FillerHeaderCell, ResizableColgroup } from "./table/TableParts.js";
import { WhoisJobStatusBadge } from "./WhoisStatusBadge.js";

const SELECT_COLUMN_WIDTH = 44;
const ACTIONS_COLUMN_WIDTH = 76;
const HISTORY_WIDTHS_STORAGE_KEY = "domain-dashboard.whois-history-table.v1";

function jobDuration(item: WhoisHistorySummary): string {
  if (item.status === "running") return "进行中";
  if (!item.startedAt || !item.finishedAt) return "—";
  const start = Date.parse(item.startedAt);
  const end = Date.parse(item.finishedAt);
  if (Number.isNaN(start) || Number.isNaN(end)) return "—";
  return formatDuration(Math.max(0, end - start));
}

function renderCell(item: WhoisHistorySummary, key: WhoisHistoryColumnKey) {
  switch (key) {
    case "createdAt":
      return (
        <td key={key}>
          <span className="import-cell-text" title={item.createdAt}>
            {formatDateTime(item.createdAt)}
          </span>
        </td>
      );
    case "status":
      return (
        <td key={key}>
          <WhoisJobStatusBadge status={item.status} />
        </td>
      );
    case "total":
    case "registered":
    case "notRegistered":
    case "timeout":
    case "failed":
    case "invalid": {
      const value = item.summary[key];
      return (
        <td key={key}>
          <span className="mono">{value}</span>
        </td>
      );
    }
    case "concurrency":
      return (
        <td key={key}>
          <span className="mono" title={`并发上限 ${item.concurrency}`}>
            {item.concurrency}
          </span>
        </td>
      );
    case "duration": {
      const text = jobDuration(item);
      const title =
        item.startedAt && item.finishedAt
          ? `开始：${formatDateTime(item.startedAt)}；结束：${formatDateTime(item.finishedAt)}`
          : text;
      return (
        <td key={key}>
          <span className="import-cell-text mono" title={title}>
            {text}
          </span>
        </td>
      );
    }
  }
}

export function WhoisHistoryTable({
  items,
  selectedIds,
  onToggleSelect,
  pageAllSelected,
  pageSomeSelected,
  onTogglePage,
  onOpen,
  batchActive = false,
  footer,
}: {
  items: WhoisHistorySummary[];
  selectedIds: ReadonlySet<string>;
  onToggleSelect: (id: string) => void;
  pageAllSelected: boolean;
  pageSomeSelected: boolean;
  onTogglePage: () => void;
  onOpen: (id: string) => void;
  batchActive?: boolean;
  footer?: ReactNode;
}) {
  const { widths, setWidth } = useColumnWidths(HISTORY_WIDTHS_STORAGE_KEY, WHOIS_HISTORY_COLUMNS);
  const scrollRef = useRef<HTMLElement>(null);

  return (
    <div className="table-card table-viewport-card" data-bulk-mode={batchActive ? "true" : "false"}>
      <div className="table-scroll-frame">
        <section
          ref={scrollRef}
          className="table-scroll"
          // biome-ignore lint/a11y/noNoninteractiveTabindex: horizontally scrollable table region must be keyboard reachable
          tabIndex={0}
          aria-label="注册局查询历史列表，可横向滚动"
        >
          <table
            className="data-table"
            style={{
              minWidth: tableMinWidth(
                WHOIS_HISTORY_COLUMNS,
                widths,
                SELECT_COLUMN_WIDTH + ACTIONS_COLUMN_WIDTH,
              ),
            }}
          >
            <caption className="sr-only">注册局查询历史列表</caption>
            <ResizableColgroup
              columns={WHOIS_HISTORY_COLUMNS}
              widths={widths}
              leadingWidth={SELECT_COLUMN_WIDTH}
              trailingWidth={ACTIONS_COLUMN_WIDTH}
            />
            <thead>
              <tr>
                <th scope="col" className="col-check">
                  <input
                    className="page-check"
                    type="checkbox"
                    aria-label={
                      pageAllSelected
                        ? `取消本页已选 ${items.length} 个历史记录`
                        : `选择本页全部 ${items.length} 个历史记录`
                    }
                    title={
                      pageAllSelected
                        ? `取消本页已选 ${items.length} 个历史记录`
                        : `选择本页全部 ${items.length} 个历史记录`
                    }
                    checked={pageAllSelected}
                    disabled={items.length === 0}
                    ref={(element) => {
                      if (element) element.indeterminate = pageSomeSelected && !pageAllSelected;
                    }}
                    onChange={onTogglePage}
                  />
                </th>
                {WHOIS_HISTORY_COLUMNS.map((column, index) => {
                  const width = widths[column.key] ?? column.width;
                  return (
                    <th key={column.key} scope="col" className="data-col" style={{ width }}>
                      <span className="th-label" title={column.label}>
                        {column.label}
                      </span>
                      <ColumnResizer
                        label={column.label}
                        width={width}
                        min={column.min}
                        max={column.max}
                        defaultWidth={column.width}
                        onChange={(value) => setWidth(column.key, value)}
                        isLast={index === WHOIS_HISTORY_COLUMNS.length - 1}
                      />
                    </th>
                  );
                })}
                <FillerHeaderCell />
                <th scope="col" className="col-actions">
                  <span className="sr-only">操作</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const selected = selectedIds.has(item.id);
                return (
                  <tr
                    key={item.id}
                    className={`is-clickable${selected ? " is-selected" : ""}`}
                    onClick={(event) => {
                      if (
                        (event.target as HTMLElement).closest(
                          "button, a, input, select, textarea, label, summary",
                        )
                      ) {
                        return;
                      }
                      if (window.getSelection()?.toString().trim()) return;
                      onOpen(item.id);
                    }}
                  >
                    <td className="col-check">
                      <input
                        className="row-check"
                        type="checkbox"
                        aria-label={`选择历史记录 ${item.id}`}
                        checked={selected}
                        onClick={(event) => event.stopPropagation()}
                        onChange={() => onToggleSelect(item.id)}
                      />
                    </td>
                    {WHOIS_HISTORY_COLUMNS.map((column) => renderCell(item, column.key))}
                    <FillerBodyCell />
                    <td className="col-actions">
                      <button
                        className="icon-btn"
                        type="button"
                        aria-label={`查看历史任务 ${item.id} 详情`}
                        title="查看详情"
                        onClick={(event) => {
                          event.stopPropagation();
                          onOpen(item.id);
                        }}
                      >
                        <Icon name="eye" size={16} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
        <TableOverlayScrollbars
          targetRef={scrollRef}
          horizontalLabel="横向滚动注册局查询历史"
          verticalLabel="纵向滚动注册局查询历史"
        />
      </div>
      {footer}
    </div>
  );
}
