import type { AccountPasteRowResult } from "@domain-dashboard/shared";
import { type ComponentType, useEffect, useState } from "react";
import { Icon } from "../lib/icons.js";
import { accountPasteActionLabel, accountPasteActionTone } from "../lib/import-labels.js";
import { tableMinWidth } from "../lib/table-geometry.js";
import { ACCOUNT_PASTE_TABLE_COLUMNS } from "../lib/table-prefs.js";
import { useColumnWidths } from "../lib/use-column-widths.js";
import type { AccountPasteGridProps } from "./AccountPasteGrid.js";
import { ProviderBadge } from "./ProviderBadge.js";
import { ColumnResizer } from "./table/ColumnResizer.js";
import { FillerBodyCell, FillerHeaderCell, ResizableColgroup } from "./table/TableParts.js";

const SELECT_COLUMN_WIDTH = 44;

function isPasteApplicable(row: AccountPasteRowResult): boolean {
  return row.action === "create" || row.action === "update";
}

export function AccountPastePreviewTable({
  rows,
  selected,
  busy,
  allVisibleSelected,
  someVisibleSelected,
  onToggleVisible,
  onToggleRow,
}: {
  rows: AccountPasteRowResult[];
  selected: Set<number>;
  busy: boolean;
  allVisibleSelected: boolean;
  someVisibleSelected: boolean;
  onToggleVisible: () => void;
  onToggleRow: (row: AccountPasteRowResult) => void;
}) {
  const columns = ACCOUNT_PASTE_TABLE_COLUMNS;
  const { widths, setWidth } = useColumnWidths("account-import-dialog:paste-preview", columns);
  const hasSelectable = rows.some(isPasteApplicable);

  return (
    <div className="table-card import-table-card">
      <section
        className="table-scroll import-table-wrap"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: horizontally scrollable table region must be keyboard reachable
        tabIndex={0}
        aria-label="粘贴校验结果预览表，可横向滚动"
      >
        <table
          className="data-table"
          style={{
            minWidth: tableMinWidth(columns, widths, SELECT_COLUMN_WIDTH),
          }}
        >
          <caption className="sr-only">粘贴账号表格校验结果、目标文件与操作说明</caption>
          <ResizableColgroup columns={columns} widths={widths} leadingWidth={SELECT_COLUMN_WIDTH} />
          <thead>
            <tr>
              <th scope="col" className="col-check">
                <input
                  className="page-check"
                  type="checkbox"
                  aria-label="选择当前筛选内可应用行"
                  checked={allVisibleSelected}
                  disabled={busy || !hasSelectable}
                  ref={(element) => {
                    if (element) {
                      element.indeterminate = someVisibleSelected && !allVisibleSelected;
                    }
                  }}
                  onChange={onToggleVisible}
                />
              </th>
              {columns.map((column, index) => {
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
                      isLast={index === columns.length - 1}
                    />
                  </th>
                );
              })}
              <FillerHeaderCell />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const applicable = isPasteApplicable(row);
              const checked = applicable && selected.has(row.row);
              const actionLabel = accountPasteActionLabel(row.action);
              const checkboxLabel = applicable
                ? `选择第 ${row.row} 行 ${row.label || row.account || "未命名"}`
                : `第 ${row.row} 行不可应用：${row.message ?? actionLabel}`;
              return (
                <tr
                  key={row.row}
                  className={checked ? "is-selected" : undefined}
                  data-paste-row={row.row}
                >
                  <td className="col-check">
                    <input
                      className="row-check"
                      type="checkbox"
                      aria-label={checkboxLabel}
                      title={applicable ? undefined : (row.message ?? actionLabel)}
                      checked={checked}
                      disabled={!applicable || busy}
                      onChange={() => {
                        if (applicable) onToggleRow(row);
                      }}
                    />
                  </td>
                  {columns.map((column) => {
                    switch (column.key) {
                      case "row":
                        return (
                          <td key={column.key} className="mono">
                            <span className="import-cell-text" title={String(row.row)}>
                              {row.row}
                            </span>
                          </td>
                        );
                      case "provider":
                        return (
                          <td key={column.key}>
                            {row.provider ? (
                              <ProviderBadge provider={row.provider} />
                            ) : (
                              <span className="import-cell-text" title="未识别注册商">
                                —
                              </span>
                            )}
                          </td>
                        );
                      case "account":
                        return (
                          <td key={column.key} title={row.account}>
                            <span className="import-cell-text">
                              {row.account === "" ? "—" : row.account}
                            </span>
                          </td>
                        );
                      case "label":
                        return (
                          <td key={column.key} title={row.label}>
                            <span className="import-cell-text">
                              {row.label === "" ? "—" : row.label}
                            </span>
                          </td>
                        );
                      case "action":
                        return (
                          <td key={column.key}>
                            <span
                              className={`import-action ${accountPasteActionTone(row.action)}`}
                              title={row.message ?? actionLabel}
                            >
                              {actionLabel}
                            </span>
                          </td>
                        );
                      case "targetFile": {
                        const target = row.targetFile ?? "";
                        return (
                          <td key={column.key} title={target}>
                            <span className="import-cell-text">{target === "" ? "—" : target}</span>
                          </td>
                        );
                      }
                      case "message": {
                        const message = row.message ?? "";
                        return (
                          <td key={column.key} title={message}>
                            <span className="import-cell-text">
                              {message === "" ? "—" : message}
                            </span>
                          </td>
                        );
                      }
                      default:
                        return null;
                    }
                  })}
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

export function AccountPasteGridLoader(props: AccountPasteGridProps) {
  const [Grid, setGrid] = useState<ComponentType<AccountPasteGridProps> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: attempt 用于“重试加载”重新触发动态导入
  useEffect(() => {
    let active = true;
    setError(null);
    setGrid(null);
    import("./AccountPasteGrid.js")
      .then((module) => {
        if (active) setGrid(() => module.default);
      })
      .catch(() => {
        if (active) setError("可编辑表格加载失败，请检查资源后重试。");
      });
    return () => {
      active = false;
    };
  }, [attempt]);

  if (error) {
    return (
      <div className="inline-error" role="alert">
        <Icon name="alert" size={15} />
        <span>{error}</span>
        <button
          className="btn btn-secondary btn-sm"
          type="button"
          onClick={() => setAttempt((value) => value + 1)}
        >
          重试加载
        </button>
      </div>
    );
  }
  if (!Grid) {
    return (
      <div className="import-loading">
        <Icon name="loader" size={15} className="spin" /> 正在加载可编辑表格…
      </div>
    );
  }
  return <Grid {...props} />;
}
