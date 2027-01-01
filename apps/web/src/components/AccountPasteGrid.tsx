import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { DataSheetGrid, type DataSheetGridRef, keyColumn, textColumn } from "react-datasheet-grid";
import "react-datasheet-grid/dist/style.css";
import {
  ACCOUNT_PASTE_FIELD_HELP,
  ACCOUNT_PASTE_FIELD_LABELS,
  type AccountPasteField,
  type AccountPasteGridChangeMeta,
  accountPasteFieldHeader,
  applyPastedGridText,
} from "../lib/account-paste.js";
import { Icon } from "../lib/icons.js";
import { AnchoredPopover } from "./AnchoredPopover.js";

export interface AccountPasteGridProps {
  columns: readonly string[];
  visibleColumns?: readonly string[];
  initialRows: string[][];
  resetKey: number;
  showAllFields: boolean;
  onToggleShowAllFields: () => void;
  onRowsChange: (rows: string[][], meta: AccountPasteGridChangeMeta) => void;
  onPasteError: (message: string) => void;
  onClear: () => void;
}

interface GridRow {
  __id: string;
  [key: string]: string | null;
}

interface GridSelection {
  min: { row: number; col: number };
  max: { row: number; col: number };
}

const FIELD_WIDTHS: Record<string, number> = {
  provider: 190,
  account: 200,
  label: 180,
  password: 180,
  api_key: 210,
  api_secret: 230,
  api_token: 220,
  account_id: 230,
  endpoint: 220,
  domains: 230,
};

function columnKey(index: number): string {
  return `c${index}`;
}

function supportsHoverPreview(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(hover: hover) and (pointer: fine)").matches
  );
}

function createGridRow(nextId: () => string, columnCount: number): GridRow {
  const row: GridRow = { __id: nextId() };
  for (let index = 0; index < columnCount; index += 1) {
    row[columnKey(index)] = "";
  }
  return row;
}

function toGridRows(
  values: readonly (readonly string[])[],
  columnCount: number,
  nextId: () => string,
): GridRow[] {
  const source =
    values.length > 0 ? values : [Array.from({ length: columnCount }, () => "" as string)];
  return source.map((valuesRow) => {
    const row = createGridRow(nextId, columnCount);
    for (let index = 0; index < columnCount; index += 1) {
      row[columnKey(index)] = valuesRow[index] ?? "";
    }
    return row;
  });
}

function rowToArray(row: GridRow, columnCount: number): string[] {
  const values: string[] = [];
  for (let index = 0; index < columnCount; index += 1) {
    values.push(row[columnKey(index)] ?? "");
  }
  return values;
}

function toArrayRows(rows: readonly GridRow[], columnCount: number): string[][] {
  return rows.map((row) => rowToArray(row, columnCount));
}

/** 按需加载的电子表格编辑适配层：固定标准字段列，支持网格内直接粘贴与表头映射。 */
export default function AccountPasteGrid({
  columns,
  visibleColumns,
  initialRows,
  resetKey,
  showAllFields,
  onToggleShowAllFields,
  onRowsChange,
  onPasteError,
  onClear,
}: AccountPasteGridProps) {
  const displayedColumns = visibleColumns && visibleColumns.length > 0 ? visibleColumns : columns;
  const columnsKey = displayedColumns.join("|");
  const nextIdRef = useRef(0);
  const createRowId = () => {
    nextIdRef.current += 1;
    return `row-${nextIdRef.current}`;
  };
  const gridRef = useRef<DataSheetGridRef>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [helpField, setHelpField] = useState<AccountPasteField | null>(null);
  const [helpPinned, setHelpPinned] = useState(false);
  const [helpFocusClose, setHelpFocusClose] = useState(false);
  const helpFieldRef = useRef<AccountPasteField | null>(null);
  helpFieldRef.current = helpField;
  const helpPinnedRef = useRef(helpPinned);
  helpPinnedRef.current = helpPinned;
  const helpHoverTimerRef = useRef<number | null>(null);
  const helpButtonsRef = useRef<Partial<Record<AccountPasteField, HTMLButtonElement | null>>>({});
  const helpCloseRef = useRef<HTMLButtonElement>(null);
  const [gridHeight, setGridHeight] = useState(340);
  const coarsePointer =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches;
  const [rows, setRows] = useState<GridRow[]>(() =>
    toGridRows(initialRows, columns.length, createRowId),
  );
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const [selection, setSelection] = useState<GridSelection | null>(null);
  const selectionRef = useRef<GridSelection | null>(selection);
  selectionRef.current = selection;
  const columnCountRef = useRef(columns.length);
  columnCountRef.current = columns.length;
  const callbacksRef = useRef({ onRowsChange, onPasteError });
  callbacksRef.current = { onRowsChange, onPasteError };

  // resetKey 在撤销/重做或清空表格时递增，用于把网格重置到历史快照内容。
  // biome-ignore lint/correctness/useExhaustiveDependencies: resetKey intentionally resets grid rows
  useEffect(() => {
    const nextRows = toGridRows(initialRows, columns.length, createRowId);
    rowsRef.current = nextRows;
    setRows(nextRows);
    selectionRef.current = null;
    setSelection(null);
    gridRef.current?.setSelection(null);
  }, [resetKey]);

  const clearHelpHoverTimer = useCallback(() => {
    if (helpHoverTimerRef.current === null) return;
    window.clearTimeout(helpHoverTimerRef.current);
    helpHoverTimerRef.current = null;
  }, []);

  const closeHelp = useCallback(
    (returnFocus: boolean) => {
      clearHelpHoverTimer();
      const activeField = helpFieldRef.current;
      setHelpField(null);
      setHelpPinned(false);
      setHelpFocusClose(false);
      if (returnFocus && activeField) helpButtonsRef.current[activeField]?.focus();
    },
    [clearHelpHoverTimer],
  );

  const scheduleHoverOpen = useCallback(
    (field: AccountPasteField) => {
      if (!supportsHoverPreview() || helpPinnedRef.current) return;
      clearHelpHoverTimer();
      helpHoverTimerRef.current = window.setTimeout(() => {
        helpHoverTimerRef.current = null;
        if (helpPinnedRef.current) return;
        setHelpField(field);
        setHelpPinned(false);
        setHelpFocusClose(false);
      }, 160);
    },
    [clearHelpHoverTimer],
  );

  const scheduleHoverClose = useCallback(
    (field: AccountPasteField) => {
      if (helpPinnedRef.current) return;
      clearHelpHoverTimer();
      helpHoverTimerRef.current = window.setTimeout(() => {
        helpHoverTimerRef.current = null;
        if (helpPinnedRef.current || helpFieldRef.current !== field) return;
        setHelpField(null);
        setHelpFocusClose(false);
      }, 220);
    },
    [clearHelpHoverTimer],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: columnsKey intentionally clears selection when visible columns change
  useEffect(() => {
    selectionRef.current = null;
    setSelection(null);
    clearHelpHoverTimer();
    setHelpField(null);
    setHelpPinned(false);
    setHelpFocusClose(false);
  }, [columnsKey, clearHelpHoverTimer]);

  useEffect(() => clearHelpHoverTimer, [clearHelpHoverTimer]);

  const activeHelpAnchor = useMemo(
    () => ({
      current: helpField ? (helpButtonsRef.current[helpField] ?? null) : null,
    }),
    [helpField],
  );

  // 网格表头不随 React columns 重新渲染，直接同步按钮的展开状态与浮层关联。
  // biome-ignore lint/correctness/useExhaustiveDependencies: columnsKey 变化会重挂载表头按钮，需要重新同步属性
  useEffect(() => {
    const buttons = helpButtonsRef.current;
    for (const field of Object.keys(buttons) as AccountPasteField[]) {
      const button = buttons[field];
      if (!button) continue;
      const active = field === helpField;
      button.setAttribute("aria-expanded", active ? "true" : "false");
      if (active) button.setAttribute("aria-controls", "account-paste-field-help-popover");
      else button.removeAttribute("aria-controls");
    }
  }, [helpField, columnsKey]);

  // 点击或键盘打开时聚焦浮层关闭按钮；桌面悬停预览不抢焦点。
  // Esc 仅关闭浮层；若焦点来自浮层或固定打开则回焦对应表头信息按钮。
  useEffect(() => {
    if (!helpField) return;
    if (helpFocusClose) helpCloseRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      const focusInsidePopover =
        document.activeElement instanceof Node &&
        helpCloseRef.current
          ?.closest("#account-paste-field-help-popover")
          ?.contains(document.activeElement);
      closeHelp(Boolean(helpPinnedRef.current || focusInsidePopover));
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [helpField, helpFocusClose, closeHelp]);

  // 网格高度跟随弹窗可用空间，避免较矮视口下固定 340px 被外层容器裁切导致底部行不可见。
  useLayoutEffect(() => {
    const wrapper = wrapRef.current;
    if (!wrapper) return;
    const update = () => {
      const next = Math.max(160, Math.floor(wrapper.clientHeight));
      setGridHeight((current) => (current === next ? current : next));
    };
    update();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", update);
      return () => window.removeEventListener("resize", update);
    }
    const observer = new ResizeObserver(update);
    observer.observe(wrapper);
    return () => observer.disconnect();
  }, []);

  const gridColumns = useMemo(
    () =>
      displayedColumns.flatMap((header) => {
        const templateIndex = columns.indexOf(header);
        if (templateIndex < 0) return [];
        const field = header.trim() as AccountPasteField;
        const label = ACCOUNT_PASTE_FIELD_LABELS[field];
        const width = FIELD_WIDTHS[header] ?? 140;
        const displayHeader = label ? accountPasteFieldHeader(field) : header.trim();
        return [
          {
            ...keyColumn<GridRow, string>(columnKey(templateIndex), textColumn),
            title: displayHeader ? (
              <span className="account-paste-grid-header-title">
                <span className="account-paste-grid-header-text" title={displayHeader}>
                  {displayHeader}
                </span>
                {label ? (
                  <button
                    ref={(node) => {
                      helpButtonsRef.current[field] = node;
                      if (!node) return;
                      const active = helpFieldRef.current === field;
                      node.setAttribute("aria-expanded", active ? "true" : "false");
                      if (active) {
                        node.setAttribute("aria-controls", "account-paste-field-help-popover");
                      } else {
                        node.removeAttribute("aria-controls");
                      }
                    }}
                    className="th-info"
                    type="button"
                    aria-label={`字段说明：${displayHeader}`}
                    title={`字段说明：${displayHeader}`}
                    aria-haspopup="dialog"
                    onPointerDown={(event) => event.stopPropagation()}
                    onPointerEnter={() => scheduleHoverOpen(field)}
                    onPointerLeave={() => {
                      if (helpFieldRef.current === field && !helpPinnedRef.current) {
                        scheduleHoverClose(field);
                      } else {
                        clearHelpHoverTimer();
                      }
                    }}
                    onMouseDown={(event) => event.stopPropagation()}
                    onKeyDown={(event) => event.stopPropagation()}
                    onClick={(event) => {
                      event.stopPropagation();
                      if (helpFieldRef.current === field) {
                        if (helpPinnedRef.current) {
                          closeHelp(true);
                        } else {
                          clearHelpHoverTimer();
                          setHelpPinned(true);
                          setHelpFocusClose(true);
                        }
                      } else {
                        clearHelpHoverTimer();
                        setHelpField(field);
                        setHelpPinned(true);
                        setHelpFocusClose(true);
                      }
                    }}
                  >
                    <Icon name="info" size={16} />
                  </button>
                ) : null}
              </span>
            ) : (
              `列 ${templateIndex + 1}`
            ),
            basis: width,
            minWidth: width,
            grow: 1,
            shrink: 1,
          },
        ];
      }),
    [
      columns,
      displayedColumns,
      clearHelpHoverTimer,
      closeHelp,
      scheduleHoverClose,
      scheduleHoverOpen,
    ],
  );

  function commitRows(nextRows: GridRow[]) {
    rowsRef.current = nextRows;
    setRows(nextRows);
    callbacksRef.current.onRowsChange(toArrayRows(nextRows, columnCountRef.current), {
      source: "edit",
    });
  }

  function addRow() {
    commitRows([...rowsRef.current, createGridRow(createRowId, columnCountRef.current)]);
  }

  function deleteSelectedOrLast() {
    const current = rowsRef.current;
    if (current.length === 0) return;
    let indexes: number[];
    const currentSelection = selectionRef.current;
    if (currentSelection) {
      const start = Math.max(0, Math.min(currentSelection.min.row, currentSelection.max.row));
      const end = Math.min(
        current.length - 1,
        Math.max(currentSelection.min.row, currentSelection.max.row),
      );
      indexes = [];
      for (let index = start; index <= end; index += 1) indexes.push(index);
    } else {
      indexes = [current.length - 1];
    }
    const remove = new Set(indexes);
    let nextRows = current.filter((_, index) => !remove.has(index));
    if (nextRows.length === 0) {
      nextRows = [createGridRow(createRowId, columnCountRef.current)];
    }
    selectionRef.current = null;
    setSelection(null);
    gridRef.current?.setSelection(null);
    commitRows(nextRows);
  }

  function templateColForVisible(visibleCol: number): number {
    const header = displayedColumns[Math.max(0, Math.min(displayedColumns.length - 1, visibleCol))];
    if (header === undefined) return Math.max(0, visibleCol);
    const index = columns.indexOf(header);
    return index >= 0 ? index : Math.max(0, visibleCol);
  }

  function visibleColForTemplate(templateCol: number): number {
    const header = columns[templateCol];
    if (header !== undefined) {
      const exact = displayedColumns.indexOf(header);
      if (exact >= 0) return exact;
    }
    let bestIndex = 0;
    let bestDistance = Number.POSITIVE_INFINITY;
    displayedColumns.forEach((candidate, index) => {
      const candidateTemplate = columns.indexOf(candidate);
      const distance = Math.abs(candidateTemplate - templateCol);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestIndex = index;
      }
    });
    return bestIndex;
  }

  function handlePastedText(text: string) {
    const currentSelection = selectionRef.current;
    const result = applyPastedGridText({
      rows: rowsRef.current.map((row) => rowToArray(row, columnCountRef.current)),
      selection: currentSelection
        ? {
            row: currentSelection.min.row,
            col: templateColForVisible(currentSelection.min.col),
          }
        : null,
      text,
    });
    if (!result.ok) {
      callbacksRef.current.onPasteError(result.error);
      return;
    }
    const nextRows = toGridRows(result.rows, columnCountRef.current, createRowId);
    rowsRef.current = nextRows;
    setRows(nextRows);
    callbacksRef.current.onRowsChange(result.rows, {
      source: "paste",
      notice: result.notice,
    });
    window.requestAnimationFrame(() => {
      gridRef.current?.setSelection({
        min: {
          row: result.range.minRow,
          col: visibleColForTemplate(result.range.minCol),
        },
        max: {
          row: result.range.maxRow,
          col: visibleColForTemplate(result.range.maxCol),
        },
      });
    });
  }
  const handlePastedTextRef = useRef(handlePastedText);
  handlePastedTextRef.current = handlePastedText;

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
      ) {
        return;
      }
      const clipboard = event.clipboardData;
      if (!clipboard) return;
      const text = clipboard.getData("text/plain") || clipboard.getData("text");
      if (!text) return;
      event.preventDefault();
      event.stopPropagation();
      handlePastedTextRef.current(text);
    };
    document.addEventListener("paste", onPaste, true);
    return () => document.removeEventListener("paste", onPaste, true);
  }, []);

  function fieldDisplayName(columnIndex: number): string {
    const header = displayedColumns[columnIndex] ?? `列 ${columnIndex + 1}`;
    const field = header.trim() as AccountPasteField;
    const label = ACCOUNT_PASTE_FIELD_LABELS[field];
    return label ? accountPasteFieldHeader(field) : header;
  }

  function describeSelection(current: GridSelection | null): string {
    if (!current) return "未选择单元格：粘贴将从第 1 行第 1 列开始";
    const minRow = Math.min(current.min.row, current.max.row) + 1;
    const maxRow = Math.max(current.min.row, current.max.row) + 1;
    const minCol = Math.max(0, Math.min(current.min.col, current.max.col));
    const maxCol = Math.max(0, Math.max(current.min.col, current.max.col));
    const rowPart = minRow === maxRow ? `第 ${minRow} 行` : `第 ${minRow}–${maxRow} 行`;
    const colPart =
      minCol === maxCol
        ? fieldDisplayName(minCol)
        : `${fieldDisplayName(minCol)}–${fieldDisplayName(maxCol)}`;
    return `当前选中：${rowPart} · ${colPart}`;
  }

  return (
    <section className="account-paste-grid-section" aria-label="可编辑账号粘贴表格">
      <div className="account-paste-grid-toolbar">
        <span
          className="import-file-count"
          title="选中单元格后按 Ctrl+V 粘贴单列、多行多列或含表头表格（首行字段名/别名自动映射）；空行/空列自动忽略；点表头 ⓘ 查看字段说明。"
        >
          {rows.length.toLocaleString("zh-CN")} 行 · {displayedColumns.length} 列
        </span>
        <button className="btn btn-secondary btn-sm" type="button" onClick={addRow}>
          <Icon name="plus" size={13} /> 添加一行
        </button>
        <button
          className="btn btn-secondary btn-sm"
          type="button"
          disabled={rows.length === 0}
          title={
            selection
              ? "删除当前选中的行；未选择单元格时删除最后一行"
              : "删除最后一行；也可先选择单元格再删除选中行"
          }
          onClick={deleteSelectedOrLast}
        >
          <Icon name="minus" size={13} /> {selection ? "删除选中行" : "删除末行"}
        </button>
        <button className="btn btn-ghost btn-sm" type="button" onClick={onClear}>
          清空表格
        </button>
        <label className="account-paste-show-all">
          <input type="checkbox" checked={showAllFields} onChange={onToggleShowAllFields} />
          <span>显示全部字段</span>
        </label>
        <span className="field-help account-paste-grid-selection">
          {describeSelection(selection)}
        </span>
      </div>
      {helpField ? (
        <AnchoredPopover
          id="account-paste-field-help-popover"
          anchorRef={activeHelpAnchor}
          maxWidth={340}
          className="account-paste-field-help-popover"
          label={`${accountPasteFieldHeader(helpField)}字段说明`}
          onPointerEnter={clearHelpHoverTimer}
          onPointerLeave={() => {
            if (helpField && !helpPinnedRef.current) scheduleHoverClose(helpField);
          }}
          onDismiss={() => {
            const field = helpField;
            const wasPinned = helpPinnedRef.current;
            clearHelpHoverTimer();
            setHelpField(null);
            setHelpPinned(false);
            setHelpFocusClose(false);
            if (wasPinned) helpButtonsRef.current[field]?.focus();
          }}
        >
          <div className="filter-help-head">
            <strong>{accountPasteFieldHeader(helpField)}</strong>
            <button
              ref={helpCloseRef}
              className="filter-help-close"
              type="button"
              aria-label="关闭字段说明"
              title="关闭字段说明"
              onClick={() => closeHelp(true)}
            >
              <Icon name="x" size={12} />
            </button>
          </div>
          <div className="popover-body">
            <p className="account-paste-field-help-text">{ACCOUNT_PASTE_FIELD_HELP[helpField]}</p>
          </div>
        </AnchoredPopover>
      ) : null}
      <div className="account-paste-grid-wrap" ref={wrapRef}>
        <DataSheetGrid<GridRow>
          key={columnsKey}
          ref={gridRef}
          className="account-paste-grid"
          value={rows}
          onChange={(nextRows) => {
            commitRows(nextRows as GridRow[]);
          }}
          columns={gridColumns}
          rowKey="__id"
          height={gridHeight}
          rowHeight={36}
          headerRowHeight={coarsePointer ? 44 : 36}
          autoAddRow={false}
          addRowsComponent={false}
          disableContextMenu={true}
          createRow={() => createGridRow(createRowId, columnCountRef.current)}
          onSelectionChange={({ selection: nextSelection }) => {
            const typed = nextSelection as GridSelection | null;
            selectionRef.current = typed;
            setSelection(typed);
          }}
        />
      </div>
    </section>
  );
}
