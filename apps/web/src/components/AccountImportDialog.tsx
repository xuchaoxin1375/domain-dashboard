import type {
  AccountImportFile,
  AccountImportList,
  AccountImportRow,
  AccountImportRowRequest,
} from "@domain-dashboard/shared";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ApiError,
  applyAccountImportRow,
  getAccountImportList,
  updateAccountImportDirectory,
} from "../api/client.js";
import { csvColumns } from "../lib/csv-columns.js";
import { Icon } from "../lib/icons.js";
import { accountImportActionLabel } from "../lib/import-labels.js";
import { tableMinWidth } from "../lib/table-geometry.js";
import { useColumnWidths } from "../lib/use-column-widths.js";
import { Dialog } from "./Dialog.js";
import { useToast } from "./ToastProvider.js";
import { ColumnResizer } from "./table/ColumnResizer.js";
import { FillerBodyCell, FillerHeaderCell, ResizableColgroup } from "./table/TableParts.js";

type RowPhase = "importing" | "imported" | "error";

interface RowState {
  phase: RowPhase;
  message?: string | null;
}

interface DisplayRow {
  rowNumber: number;
  values: string[];
  parsed: AccountImportRow | null;
  key: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
  onImported: () => void;
}

const SELECT_COLUMN_WIDTH = 44;
const ACTIONS_COLUMN_WIDTH = 96;

function rowKey(row: AccountImportRow): string {
  return `${row.file}#${row.row}#${row.fileHash}`;
}

function isImportable(row: AccountImportRow): boolean {
  return row.hasCredentials && (row.action === "create" || row.action === "update");
}

function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : "操作失败，请重试。";
}

function request(row: AccountImportRow): AccountImportRowRequest {
  return { file: row.file, fileHash: row.fileHash, row: row.row };
}

function ImportRawTable({
  file,
  rows,
  selected,
  states,
  busy,
  allVisibleSelected,
  someVisibleSelected,
  onToggleVisible,
  onToggleRow,
  onImportRow,
}: {
  file: AccountImportFile;
  rows: DisplayRow[];
  selected: Set<string>;
  states: Record<string, RowState>;
  busy: boolean;
  allVisibleSelected: boolean;
  someVisibleSelected: boolean;
  onToggleVisible: () => void;
  onToggleRow: (row: AccountImportRow) => void;
  onImportRow: (row: AccountImportRow) => void;
}) {
  const columns = useMemo(
    () => csvColumns(file.preview, { includeMaskedSuffix: true }),
    [file.preview],
  );
  const { widths, setWidth } = useColumnWidths(`account-import-dialog:${file.name}`, columns);
  const hasSelectable = rows.some(
    (item) => item.parsed && isImportable(item.parsed) && states[item.key]?.phase !== "imported",
  );

  return (
    <div className="table-card import-table-card">
      <section
        className="table-scroll import-table-wrap"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: horizontally scrollable table region must be keyboard reachable
        tabIndex={0}
        aria-label={`${file.name} 原始 CSV 导入预览表，可横向滚动`}
      >
        <table
          className="data-table"
          style={{
            minWidth: tableMinWidth(columns, widths, SELECT_COLUMN_WIDTH + ACTIONS_COLUMN_WIDTH),
          }}
        >
          <caption className="sr-only">{file.name} 原始 CSV 内容预览与导入操作</caption>
          <ResizableColgroup
            columns={columns}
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
                  aria-label="选择当前列表可导入行"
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
              <th scope="col" className="col-actions">
                <span className="sr-only">操作</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((item) => {
              const parsed = item.parsed;
              const state = parsed ? states[item.key] : undefined;
              const importable = parsed ? isImportable(parsed) : false;
              const imported = state?.phase === "imported";
              const checkboxDisabled = !importable || imported || busy;
              return (
                <tr
                  key={item.key}
                  className={parsed && selected.has(item.key) ? "is-selected" : undefined}
                >
                  <td className="col-check">
                    <input
                      className="row-check"
                      type="checkbox"
                      aria-label={
                        parsed ? `选择 ${parsed.label}` : `第 ${item.rowNumber} 行不可导入`
                      }
                      checked={parsed ? selected.has(item.key) : false}
                      disabled={checkboxDisabled}
                      onChange={() => {
                        if (parsed) onToggleRow(parsed);
                      }}
                    />
                  </td>
                  {columns.map((column) => {
                    const value = item.values[column.csvIndex] ?? "";
                    return (
                      <td key={column.key} title={value}>
                        <span className="import-cell-text">{value === "" ? "—" : value}</span>
                      </td>
                    );
                  })}
                  <FillerBodyCell />
                  <td className="col-actions">
                    {parsed ? (
                      imported ? (
                        <span
                          className="import-row-note imported"
                          title="已导入，尚未测试或同步；需要时请到账号页手动处理"
                        >
                          已导入
                        </span>
                      ) : importable ? (
                        <button
                          className="btn btn-secondary btn-sm"
                          type="button"
                          disabled={busy}
                          title={
                            state?.phase === "error"
                              ? (state.message ?? "导入失败，可重试")
                              : "导入该行（仅保存本地账号与凭据，不测试、不同步）"
                          }
                          aria-label={
                            state?.phase === "error"
                              ? `重试导入 ${parsed.label}${state.message ? `：${state.message}` : ""}`
                              : `导入 ${parsed.label}`
                          }
                          onClick={() => onImportRow(parsed)}
                        >
                          {state?.phase === "importing"
                            ? "导入中"
                            : state?.phase === "error"
                              ? "重试"
                              : "导入"}
                        </button>
                      ) : (
                        <span
                          className="import-row-note blocked"
                          title={parsed.message ?? accountImportActionLabel(parsed.action)}
                        >
                          {accountImportActionLabel(parsed.action)}
                        </span>
                      )
                    ) : (
                      <span className="sr-only">不可导入</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}

export function AccountImportDialog({ open, onClose, onImported }: Props) {
  const { notify } = useToast();
  const [data, setData] = useState<AccountImportList | null>(null);
  const [activeFile, setActiveFile] = useState("");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [states, setStates] = useState<Record<string, RowState>>({});
  const [loading, setLoading] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [savingDirectory, setSavingDirectory] = useState(false);
  const [editingDirectory, setEditingDirectory] = useState(false);
  const [directoryDraft, setDirectoryDraft] = useState("");
  const [directoryError, setDirectoryError] = useState<string | null>(null);
  const [importProgress, setImportProgress] = useState({ done: 0, total: 0 });
  const [error, setError] = useState<string | null>(null);
  const runRef = useRef(0);

  const loadLatest = useCallback(async (keepState: boolean) => {
    const runId = ++runRef.current;
    if (keepState) {
      setReloading(true);
      setError(null);
    } else {
      setLoading(true);
      setError(null);
      setData(null);
      setActiveFile("");
      setQuery("");
      setSelected(new Set());
      setStates({});
      setImportProgress({ done: 0, total: 0 });
      setImporting(false);
      setReloading(false);
      setSavingDirectory(false);
      setEditingDirectory(false);
      setDirectoryDraft("");
      setDirectoryError(null);
    }

    try {
      const result = await getAccountImportList();
      if (runRef.current !== runId) return;
      if (keepState) {
        const validKeys = new Set(result.files.flatMap((file) => file.rows.map(rowKey)));
        setSelected((current) => new Set([...current].filter((key) => validKeys.has(key))));
        setStates((current) =>
          Object.fromEntries(Object.entries(current).filter(([key]) => validKeys.has(key))),
        );
      }
      setData(result);
      setLoading(false);
      setReloading(false);
    } catch (caught) {
      if (runRef.current !== runId) return;
      setError(errorMessage(caught));
      setLoading(false);
      setReloading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void loadLatest(false);
    return () => {
      runRef.current += 1;
    };
  }, [open, loadLatest]);

  const busy = loading || reloading || importing || savingDirectory || editingDirectory;

  useEffect(() => {
    if (!open) return;
    const refreshOnFocus = () => {
      if (document.visibilityState !== "visible") return;
      if (busy) return;
      void loadLatest(true);
    };
    window.addEventListener("focus", refreshOnFocus);
    document.addEventListener("visibilitychange", refreshOnFocus);
    return () => {
      window.removeEventListener("focus", refreshOnFocus);
      document.removeEventListener("visibilitychange", refreshOnFocus);
    };
  }, [open, busy, loadLatest]);

  useEffect(() => {
    if (!data) return;
    if (!data.files.some((file) => file.name === activeFile)) {
      setActiveFile(data.files[0]?.name ?? "");
    }
  }, [data, activeFile]);

  const allRows = useMemo(() => data?.files.flatMap((file) => file.rows) ?? [], [data]);
  const importableRows = useMemo(
    () => allRows.filter((row) => isImportable(row) && states[rowKey(row)]?.phase !== "imported"),
    [allRows, states],
  );
  const selectedImportable = useMemo(
    () => importableRows.filter((row) => selected.has(rowKey(row))),
    [importableRows, selected],
  );

  const counts = useMemo(() => {
    const next = { updates: 0, creates: 0, conflicts: 0, missing: 0 };
    for (const row of allRows) {
      if (row.action === "update") next.updates += 1;
      else if (row.action === "create") next.creates += 1;
      else if (row.action === "conflict") next.conflicts += 1;
      else next.missing += 1;
    }
    return next;
  }, [allRows]);

  const activeFileData =
    data?.files.find((file) => file.name === activeFile) ?? data?.files[0] ?? null;

  const displayRows = useMemo<DisplayRow[]>(() => {
    if (!activeFileData) return [];
    const parsedByRow = new Map(activeFileData.rows.map((row) => [row.row, row]));
    return activeFileData.preview.rows.map((values, index) => {
      const rowNumber = index + 1;
      const parsed = parsedByRow.get(rowNumber) ?? null;
      return {
        rowNumber,
        values,
        parsed,
        key: parsed ? rowKey(parsed) : `${activeFileData.name}#raw#${rowNumber}`,
      };
    });
  }, [activeFileData]);

  const filteredRows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return displayRows;
    return displayRows.filter((item) => {
      const haystack = [
        activeFileData?.name ?? "",
        String(item.rowNumber),
        ...item.values,
        item.parsed?.label ?? "",
        item.parsed?.message ?? "",
        item.parsed ? accountImportActionLabel(item.parsed.action) : "",
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(needle);
    });
  }, [activeFileData, displayRows, query]);

  const visibleSelectable = useMemo(
    () =>
      filteredRows
        .map((item) => item.parsed)
        .filter(
          (row): row is AccountImportRow =>
            row !== null && isImportable(row) && states[rowKey(row)]?.phase !== "imported",
        ),
    [filteredRows, states],
  );
  const allVisibleSelected =
    visibleSelectable.length > 0 && visibleSelectable.every((row) => selected.has(rowKey(row)));
  const someVisibleSelected = visibleSelectable.some((row) => selected.has(rowKey(row)));
  const hasFilter = query.trim() !== "";

  function toggle(row: AccountImportRow) {
    if (!isImportable(row)) return;
    setSelected((current) => {
      const next = new Set(current);
      const key = rowKey(row);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function toggleVisible() {
    setSelected((current) => {
      const next = new Set(current);
      if (allVisibleSelected) {
        for (const row of visibleSelectable) next.delete(rowKey(row));
      } else {
        for (const row of visibleSelectable) next.add(rowKey(row));
      }
      return next;
    });
  }

  function clearFilters() {
    setQuery("");
  }

  function startEditDirectory() {
    setDirectoryDraft(data?.directory ?? "");
    setDirectoryError(null);
    setEditingDirectory(true);
  }

  async function saveDirectory() {
    const value = directoryDraft.trim();
    if (!value) {
      setDirectoryError("请输入目录路径。");
      return;
    }
    const runId = ++runRef.current;
    setSavingDirectory(true);
    setDirectoryError(null);
    try {
      const result = await updateAccountImportDirectory(value);
      if (runRef.current !== runId) return;
      setData(result);
      setActiveFile("");
      setQuery("");
      setDirectoryDraft(result.directory);
      setSelected(new Set());
      setStates({});
      setImportProgress({ done: 0, total: 0 });
      setError(null);
      setEditingDirectory(false);
      notify("ok", "配置目录已更新", result.directory);
    } catch (caught) {
      if (runRef.current !== runId) return;
      setDirectoryError(errorMessage(caught));
    } finally {
      if (runRef.current === runId) setSavingDirectory(false);
    }
  }

  async function importRows(target: AccountImportRow[]) {
    if (target.length === 0) return;
    const runId = runRef.current;
    setImporting(true);
    setImportProgress({ done: 0, total: target.length });
    let imported = 0;
    let failed = 0;
    let configChanged = false;
    const importedKeys: string[] = [];

    for (const row of target) {
      if (runRef.current !== runId) return;
      const key = rowKey(row);
      setStates((current) => ({
        ...current,
        [key]: { phase: "importing", message: null },
      }));
      try {
        await applyAccountImportRow(request(row));
        if (runRef.current !== runId) return;
        importedKeys.push(key);
        setStates((current) => ({
          ...current,
          [key]: { phase: "imported", message: null },
        }));
        imported += 1;
      } catch (caught) {
        if (runRef.current !== runId) return;
        if (caught instanceof ApiError && caught.code === "CONFIG_CHANGED") {
          configChanged = true;
          break;
        }
        failed += 1;
        setStates((current) => ({
          ...current,
          [key]: { phase: "error", message: errorMessage(caught) },
        }));
      }
      setImportProgress((current) => ({ ...current, done: current.done + 1 }));
    }

    if (runRef.current !== runId) return;
    setImporting(false);
    if (importedKeys.length > 0) {
      setSelected((current) => {
        const next = new Set(current);
        for (const key of importedKeys) next.delete(key);
        return next;
      });
      onImported();
    }
    if (configChanged) {
      const summary = [
        imported > 0 ? `已导入 ${imported} 个账号` : null,
        failed > 0 ? `${failed} 个失败` : null,
        "已重新读取最新内容，请确认剩余行后重新导入。",
      ]
        .filter(Boolean)
        .join("；");
      notify("info", "配置文件已更新", summary);
      await loadLatest(true);
      return;
    }
    if (failed > 0) {
      notify(
        "bad",
        `导入完成：${imported} 个成功，${failed} 个失败`,
        "失败项已保留，可点击行内“重试”。",
      );
    } else if (imported > 0) {
      notify(
        "ok",
        `已导入 ${imported} 个账号`,
        "仅保存本地账号与凭据，尚未测试或同步；需要时请到账号页手动测试连接或同步。",
      );
    }
  }

  const directoryLabel = data?.directory ?? (error ? "目录读取失败" : "正在读取账号凭据目录…");
  const selectedCount = selected.size;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="从配置文件导入"
      subtitle="直接预览 CSV 原始内容；凭据列已掩码，不会返回前端。导入只写入本地账号与凭据，不测试连接、不同步域名。"
      width={1180}
      className="modal-import"
      footer={
        <div className="import-footer">
          <span className="import-selection">
            已选 {selectedCount} / 可导入 {importableRows.length}
          </span>
          {selectedCount > 0 ? (
            <button
              className="btn btn-ghost btn-sm"
              type="button"
              disabled={busy}
              onClick={() => setSelected(new Set())}
            >
              <Icon name="x" size={12} /> 清除选择
            </button>
          ) : null}
          <span className="import-footer-spacer" />
          <button className="btn btn-ghost" type="button" onClick={onClose} disabled={importing}>
            取消
          </button>
          <button
            className="btn btn-secondary"
            type="button"
            disabled={busy || importableRows.length === 0}
            onClick={() => void importRows(importableRows)}
          >
            导入全部（{importableRows.length}）
          </button>
          <button
            className="btn btn-primary"
            type="button"
            disabled={busy || selectedImportable.length === 0}
            onClick={() => void importRows(selectedImportable)}
          >
            {importing
              ? `导入中 ${importProgress.done}/${importProgress.total}`
              : `导入所选（${selectedImportable.length}）`}
          </button>
        </div>
      }
    >
      <div className="import-body">
        <div className="import-path">
          <Icon name="fileDown" size={15} />
          {editingDirectory ? (
            <>
              <label className="field import-path-field">
                <span className="sr-only">账号配置文件目录</span>
                <input
                  value={directoryDraft}
                  placeholder="例如 C:/Users/.../domain_accounts 或 ~/Desktop/.../domain_accounts"
                  disabled={savingDirectory}
                  onChange={(event) => setDirectoryDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      void saveDirectory();
                    }
                    if (event.key === "Escape") {
                      setEditingDirectory(false);
                      setDirectoryError(null);
                    }
                  }}
                />
              </label>
              <div className="import-path-actions">
                <button
                  className="btn btn-primary btn-sm"
                  type="button"
                  disabled={savingDirectory || !directoryDraft.trim()}
                  onClick={() => void saveDirectory()}
                >
                  {savingDirectory ? "保存中…" : "保存并读取"}
                </button>
                <button
                  className="btn btn-ghost btn-sm"
                  type="button"
                  disabled={savingDirectory}
                  onClick={() => {
                    setEditingDirectory(false);
                    setDirectoryError(null);
                  }}
                >
                  取消
                </button>
              </div>
            </>
          ) : (
            <>
              <code title={data?.directory}>{directoryLabel}</code>
              <div className="import-path-actions">
                <button
                  className="btn btn-ghost btn-sm"
                  type="button"
                  disabled={busy}
                  title="指定账号配置文件目录路径"
                  onClick={startEditDirectory}
                >
                  <Icon name="pencil" size={13} /> 更改目录
                </button>
                <button
                  className="btn btn-ghost btn-sm"
                  type="button"
                  disabled={busy}
                  title="重新读取磁盘上的最新 CSV 文件"
                  onClick={() => void loadLatest(true)}
                >
                  <Icon
                    name={reloading ? "loader" : "refresh"}
                    size={13}
                    className={reloading ? "spin" : undefined}
                  />
                  {reloading ? "读取中…" : "重新读取"}
                </button>
              </div>
            </>
          )}
        </div>
        {directoryError ? (
          <div className="inline-error">
            <Icon name="alert" size={15} />
            <span>{directoryError}</span>
          </div>
        ) : null}

        {error ? (
          <div className="inline-error">
            <Icon name="alert" size={15} />
            <span>
              {error}
              <br />
              可点击上方“更改目录”指定其他目录，或在设置页“账号配置”中修改；也可用环境变量{" "}
              <code>DD_ACCOUNTS_DIR</code> 设置默认目录。
            </span>
          </div>
        ) : loading ? (
          <div className="import-loading">
            <Icon name="loader" size={15} className="spin" /> 正在读取配置文件…
          </div>
        ) : !data || data.files.length === 0 ? (
          <p className="field-help">目录中没有 CSV 文件。</p>
        ) : (
          <>
            <div className="import-summary">
              <span>{data.files.length} 个文件</span>
              <span>{allRows.length} 行</span>
              <span>{counts.updates} 个更新</span>
              <span>{counts.creates} 个新建</span>
              {counts.conflicts > 0 ? <span>{counts.conflicts} 个冲突</span> : null}
              {counts.missing > 0 ? <span>{counts.missing} 个缺少凭据</span> : null}
            </div>

            <div className="import-tabs" role="tablist" aria-label="配置文件">
              {data.files.map((file) => (
                <button
                  key={file.name}
                  className="import-tab"
                  type="button"
                  role="tab"
                  aria-selected={activeFile === file.name}
                  onClick={() => setActiveFile(file.name)}
                >
                  <Icon name="fileDown" size={14} />
                  <span className="import-tab-name">{file.name}</span>
                  <span className="import-tab-count">{file.rows.length}</span>
                  {file.error ? <Icon name="alertCircle" size={13} /> : null}
                </button>
              ))}
            </div>

            <div className="import-toolbar">
              <label className="search-field import-search">
                <span className="sr-only">搜索配置行</span>
                <Icon name="search" size={15} />
                <input
                  type="search"
                  placeholder="搜索 CSV 内容或账号标签"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
                {query ? (
                  <button
                    className="search-clear"
                    type="button"
                    aria-label="清除搜索"
                    onClick={() => setQuery("")}
                  >
                    <Icon name="x" size={14} />
                  </button>
                ) : null}
              </label>
              {hasFilter ? (
                <button className="btn btn-secondary btn-sm" type="button" onClick={clearFilters}>
                  <Icon name="x" size={12} /> 清除筛选
                </button>
              ) : null}
            </div>

            {activeFileData?.error ? (
              <div className="inline-error">
                <Icon name="alert" size={15} />
                <span>{activeFileData.error}</span>
              </div>
            ) : null}

            {filteredRows.length === 0 ? (
              <div className="import-empty">
                <p>
                  {hasFilter
                    ? "没有匹配的配置行。"
                    : activeFileData?.preview.columns.length === 0
                      ? "该文件没有可预览的 CSV 内容。"
                      : "该文件没有数据行。"}
                </p>
                {hasFilter ? (
                  <button className="btn btn-secondary btn-sm" type="button" onClick={clearFilters}>
                    清除筛选
                  </button>
                ) : null}
              </div>
            ) : activeFileData ? (
              <ImportRawTable
                key={activeFileData.name}
                file={activeFileData}
                rows={filteredRows}
                selected={selected}
                states={states}
                busy={busy}
                allVisibleSelected={allVisibleSelected}
                someVisibleSelected={someVisibleSelected}
                onToggleVisible={toggleVisible}
                onToggleRow={toggle}
                onImportRow={(row) => void importRows([row])}
              />
            ) : null}
            <p className="field-help">
              表格直接渲染 CSV
              原始列，凭据列显示为掩码；导入仅保存或更新本地账号与凭据，不调用注册商接口。导入后的账号尚未测试或同步，可在账号页按需“测试连接”或“同步”。每次打开、切回窗口或点击“重新读取”都会读取磁盘上的最新
              CSV。
            </p>
          </>
        )}
      </div>
    </Dialog>
  );
}
