import type { WhoisBatchItem } from "@domain-dashboard/shared";
import { formatDateShort, formatDateTime, formatDuration } from "../lib/format.js";
import { tableMinWidth } from "../lib/table-geometry.js";
import {
  type TablePrefsController,
  WHOIS_RESULT_COLUMNS,
  type WhoisOptionalColumnKey,
  type WhoisResultColumnConfig,
  type WhoisResultColumnKey,
} from "../lib/table-prefs.js";
import { ColumnResizer } from "./table/ColumnResizer.js";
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

export function WhoisResultTable({
  items,
  prefs,
  activeDomain,
  onOpen,
}: {
  items: WhoisBatchItem[];
  prefs: WhoisResultPrefsController;
  activeDomain: string | null;
  onOpen: (item: WhoisBatchItem) => void;
}) {
  const columns = prefs.visibleColumns;
  const widths = prefs.prefs.widths;
  const drag = useColumnOrderDrag<WhoisResultColumnKey>({
    getLabel: (key) => WHOIS_RESULT_COLUMNS.find((column) => column.key === key)?.label ?? key,
    onMove: prefs.moveColumnTo,
  });

  return (
    <div className="table-card">
      <span className="sr-only" role="status" aria-live="polite">
        {drag.liveMessage}
      </span>
      <section
        className="table-scroll"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: horizontally scrollable table region must be keyboard reachable
        tabIndex={0}
        aria-label="WHOIS 查询结果表，可横向滚动"
      >
        <table className="data-table" style={{ minWidth: tableMinWidth(columns, widths, 0) }}>
          <caption className="sr-only">WHOIS 批量查询结果</caption>
          <ResizableColgroup columns={columns} widths={widths} />
          <thead>
            <tr>
              {columns.map((column, index) => {
                const width = widths[column.key] ?? column.width;
                return (
                  <th
                    key={column.key}
                    scope="col"
                    className="data-col"
                    style={{ width }}
                    {...drag.getHeaderProps(column.key)}
                  >
                    <span className="th-label" title={column.label}>
                      {column.label}
                    </span>
                    <ColumnResizer
                      label={column.label}
                      width={width}
                      min={column.min}
                      max={column.max}
                      defaultWidth={column.width}
                      onChange={(value) => prefs.setWidth(column.key, value)}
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
              return (
                <tr
                  key={item.domain}
                  className={`is-clickable ${activeDomain === item.domain ? "is-active" : ""}`.trim()}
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
