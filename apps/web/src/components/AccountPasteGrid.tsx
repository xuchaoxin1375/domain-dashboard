import { useEffect, useMemo, useRef, useState } from "react";
import { DataSheetGrid, type DataSheetGridRef, keyColumn, textColumn } from "react-datasheet-grid";
import "react-datasheet-grid/dist/style.css";
import {
  ACCOUNT_PASTE_FIELD_LABELS,
  type AccountPasteField,
  type AccountPasteGridChangeMeta,
  applyPastedGridText,
} from "../lib/account-paste.js";
import { Icon } from "../lib/icons.js";

export interface AccountPasteGridProps {
  columns: readonly string[];
  initialRows: string[][];
  resetKey: number;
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
  provider: 130,
  account: 160,
  label: 140,
  password: 140,
  api_key: 160,
  api_secret: 160,
  api_token: 160,
  account_id: 150,
  endpoint: 200,
  domains: 200,
};

function columnKey(index: number): string {
  return `c${index}`;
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
  initialRows,
  resetKey,
  onRowsChange,
  onPasteError,
  onClear,
}: AccountPasteGridProps) {
  const nextIdRef = useRef(0);
  const createRowId = () => {
    nextIdRef.current += 1;
    return `row-${nextIdRef.current}`;
  };
  const gridRef = useRef<DataSheetGridRef>(null);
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

  const gridColumns = useMemo(
    () =>
      columns.map((header, index) => {
        const field = header.trim() as AccountPasteField;
        const label = ACCOUNT_PASTE_FIELD_LABELS[field];
        const width = FIELD_WIDTHS[header] ?? 140;
        return {
          ...keyColumn<GridRow, string>(columnKey(index), textColumn),
          title: label ? (
            <span title={label}>{header.trim()}</span>
          ) : (
            header.trim() || `列 ${index + 1}`
          ),
          basis: width,
          minWidth: width,
          grow: 1,
          shrink: 1,
        };
      }),
    [columns],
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

  function handlePastedText(text: string) {
    const result = applyPastedGridText({
      rows: rowsRef.current.map((row) => rowToArray(row, columnCountRef.current)),
      selection: selectionRef.current
        ? {
            row: selectionRef.current.min.row,
            col: selectionRef.current.min.col,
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
        min: { row: result.range.minRow, col: result.range.minCol },
        max: { row: result.range.maxRow, col: result.range.maxCol },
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
    const header = columns[columnIndex] ?? `列 ${columnIndex + 1}`;
    const field = header.trim() as AccountPasteField;
    const label = ACCOUNT_PASTE_FIELD_LABELS[field];
    return label ? `${header}（${label}）` : header;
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
        <span className="import-file-count">
          {rows.length.toLocaleString("zh-CN")} 行 · {columns.length} 列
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
        <span className="field-help account-paste-grid-selection">
          {describeSelection(selection)}
        </span>
      </div>
      <div className="account-paste-grid-wrap">
        <DataSheetGrid<GridRow>
          ref={gridRef}
          className="account-paste-grid"
          value={rows}
          onChange={(nextRows) => {
            commitRows(nextRows as GridRow[]);
          }}
          columns={gridColumns}
          rowKey="__id"
          height={340}
          rowHeight={36}
          headerRowHeight={36}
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
      <p className="field-help">
        选中单元格后按 Ctrl+V
        可粘贴单列、多行多列或含表头表格（首行是字段名/别名时自动按表头映射）；也可直接键入编辑。空列在预览/应用时自动忽略；按
        Tab/Enter/方向键切换单元格。
      </p>
    </section>
  );
}
