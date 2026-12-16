import type {
  AccountImportFile,
  AccountImportList,
  AccountImportRow,
  AccountImportRowRequest,
  AccountRemovalCandidate,
} from "@domain-dashboard/shared";
import {
  DOMAIN_ACCOUNT_STATUS_LABELS,
  resolveDomainAccountDisplayStatus,
} from "@domain-dashboard/shared";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ApiError,
  applyAccountImportRow,
  getAccountImportList,
  removeAccount,
  updateAccountImportDirectory,
} from "../api/client.js";
import { csvColumns } from "../lib/csv-columns.js";
import { hasDesktopDirectoryPicker, pickDesktopDirectory } from "../lib/desktop-directory.js";
import { formatDateTime } from "../lib/format.js";
import { Icon } from "../lib/icons.js";
import { accountImportActionLabel } from "../lib/import-labels.js";
import { tableMinWidth } from "../lib/table-geometry.js";
import { REMOVED_ACCOUNT_COLUMNS } from "../lib/table-prefs.js";
import {
  isDirectoryValidationInvalid,
  useAccountDirectoryValidation,
} from "../lib/use-account-directory-validation.js";
import { useColumnWidths } from "../lib/use-column-widths.js";
import {
  AccountRemoveSummary,
  type AccountRemoveTarget,
  accountRemoveConfirmLabel,
} from "./AccountRemoveDialog.js";
import { AccountStatusBadge } from "./AccountStatusBadge.js";
import { Dialog } from "./Dialog.js";
import { DirectoryValidationFeedback } from "./DirectoryValidationFeedback.js";
import { ProviderBadge } from "./ProviderBadge.js";
import { useToast } from "./ToastProvider.js";
import { ColumnResizer } from "./table/ColumnResizer.js";
import { FillerBodyCell, FillerHeaderCell, ResizableColgroup } from "./table/TableParts.js";

const REMOVED_TAB = "__removed__";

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

function accountStatusLabel(candidate: AccountRemovalCandidate): string {
  return DOMAIN_ACCOUNT_STATUS_LABELS[
    resolveDomainAccountDisplayStatus(candidate.status, candidate.accountBlocked)
  ];
}

function RemovedAccountsTable({
  candidates,
  selected,
  errors,
  busy,
  allVisibleSelected,
  someVisibleSelected,
  onToggleVisible,
  onToggleRow,
  onRemoveRow,
}: {
  candidates: AccountRemovalCandidate[];
  selected: Set<string>;
  errors: Record<string, string>;
  busy: boolean;
  allVisibleSelected: boolean;
  someVisibleSelected: boolean;
  onToggleVisible: () => void;
  onToggleRow: (candidate: AccountRemovalCandidate) => void;
  onRemoveRow: (candidate: AccountRemovalCandidate) => void;
}) {
  const columns = REMOVED_ACCOUNT_COLUMNS;
  const { widths, setWidth } = useColumnWidths("account-import-dialog:removed-accounts", columns);

  return (
    <div className="table-card import-table-card">
      <section
        className="table-scroll import-table-wrap"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: horizontally scrollable table region must be keyboard reachable
        tabIndex={0}
        aria-label="待移除账号列表，可横向滚动"
      >
        <table
          className="data-table"
          style={{
            minWidth: tableMinWidth(columns, widths, SELECT_COLUMN_WIDTH + ACTIONS_COLUMN_WIDTH),
          }}
        >
          <caption className="sr-only">配置文件中已不存在的本地账号列表</caption>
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
                  aria-label="选择当前列表待移除账号"
                  checked={allVisibleSelected}
                  disabled={busy || candidates.length === 0}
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
            {candidates.map((candidate) => {
              const error = errors[candidate.accountId];
              return (
                <tr
                  key={candidate.accountId}
                  className={selected.has(candidate.accountId) ? "is-selected" : undefined}
                >
                  <td className="col-check">
                    <input
                      className="row-check"
                      type="checkbox"
                      aria-label={`选择 ${candidate.label}`}
                      checked={selected.has(candidate.accountId)}
                      disabled={busy}
                      onChange={() => onToggleRow(candidate)}
                    />
                  </td>
                  {columns.map((column) => {
                    switch (column.key) {
                      case "account":
                        return (
                          <td key={column.key}>
                            <div className="account-name-copy">
                              <strong title={candidate.label}>{candidate.label}</strong>
                              <span title={candidate.accountId}>{candidate.accountId}</span>
                            </div>
                          </td>
                        );
                      case "provider":
                        return (
                          <td key={column.key}>
                            <ProviderBadge provider={candidate.provider} />
                          </td>
                        );
                      case "status":
                        return (
                          <td key={column.key}>
                            <AccountStatusBadge
                              status={candidate.status}
                              accountBlocked={candidate.accountBlocked}
                            />
                          </td>
                        );
                      case "domainCount":
                        return (
                          <td key={column.key} className="mono">
                            {candidate.domainCount.toLocaleString("zh-CN")}
                          </td>
                        );
                      case "lastSync": {
                        const label = candidate.lastListSyncAt
                          ? formatDateTime(candidate.lastListSyncAt)
                          : "从未同步";
                        return (
                          <td key={column.key}>
                            <span className="import-cell-text" title={label}>
                              {label}
                            </span>
                          </td>
                        );
                      }
                      default:
                        return null;
                    }
                  })}
                  <FillerBodyCell />
                  <td className="col-actions">
                    <button
                      className="btn btn-secondary btn-sm"
                      type="button"
                      disabled={busy}
                      title={error ?? "移除本地账号与域名缓存（会先确认）"}
                      aria-label={
                        error ? `重试移除 ${candidate.label}：${error}` : `移除 ${candidate.label}`
                      }
                      onClick={() => onRemoveRow(candidate)}
                    >
                      {error ? "重试" : "移除"}
                    </button>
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
  const [selectedRemoved, setSelectedRemoved] = useState<Set<string>>(new Set());
  const [removalErrors, setRemovalErrors] = useState<Record<string, string>>({});
  const [removeDialogTargets, setRemoveDialogTargets] = useState<AccountRemovalCandidate[]>([]);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [savingDirectory, setSavingDirectory] = useState(false);
  const [editingDirectory, setEditingDirectory] = useState(false);
  const [directoryDraft, setDirectoryDraft] = useState("");
  const [directoryError, setDirectoryError] = useState<string | null>(null);
  const [openingPicker, setOpeningPicker] = useState(false);
  const [importProgress, setImportProgress] = useState({ done: 0, total: 0 });
  const [error, setError] = useState<string | null>(null);
  const directoryValidation = useAccountDirectoryValidation();
  const directoryInputRef = useRef<HTMLInputElement>(null);
  const runRef = useRef(0);
  const nativePickerAvailable = hasDesktopDirectoryPicker();

  const loadLatest = useCallback(
    async (keepState: boolean) => {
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
        setSelectedRemoved(new Set());
        setRemovalErrors({});
        setRemoveDialogTargets([]);
        setRemoveBusy(false);
        setImportProgress({ done: 0, total: 0 });
        setImporting(false);
        setReloading(false);
        setSavingDirectory(false);
        setEditingDirectory(false);
        setDirectoryDraft("");
        setDirectoryError(null);
        setOpeningPicker(false);
        directoryValidation.reset();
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
          const removedIds = new Set(result.removedAccounts.map((item) => item.accountId));
          setSelectedRemoved((current) => new Set([...current].filter((id) => removedIds.has(id))));
          setRemovalErrors((current) =>
            Object.fromEntries(Object.entries(current).filter(([id]) => removedIds.has(id))),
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
    },
    [directoryValidation.reset],
  );

  useEffect(() => {
    if (!open) return;
    void loadLatest(false);
    return () => {
      runRef.current += 1;
    };
  }, [open, loadLatest]);

  const busy =
    loading ||
    reloading ||
    importing ||
    savingDirectory ||
    editingDirectory ||
    openingPicker ||
    removeBusy;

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
    if (activeFile === REMOVED_TAB) {
      if (data.removedAccounts.length === 0) setActiveFile(data.files[0]?.name ?? "");
      return;
    }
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

  const removedAccounts = data?.removedAccounts ?? [];
  const isRemovedTab = activeFile === REMOVED_TAB && removedAccounts.length > 0;
  const activeFileData = isRemovedTab
    ? null
    : (data?.files.find((file) => file.name === activeFile) ?? data?.files[0] ?? null);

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
  const filteredRemoved = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return removedAccounts;
    return removedAccounts.filter((candidate) =>
      [
        candidate.label,
        candidate.accountId,
        candidate.provider,
        accountStatusLabel(candidate),
        String(candidate.domainCount),
      ]
        .join(" ")
        .toLowerCase()
        .includes(needle),
    );
  }, [removedAccounts, query]);
  const selectedRemovedCandidates = useMemo(
    () => removedAccounts.filter((candidate) => selectedRemoved.has(candidate.accountId)),
    [removedAccounts, selectedRemoved],
  );
  const allVisibleRemovedSelected =
    filteredRemoved.length > 0 &&
    filteredRemoved.every((candidate) => selectedRemoved.has(candidate.accountId));
  const someVisibleRemovedSelected = filteredRemoved.some((candidate) =>
    selectedRemoved.has(candidate.accountId),
  );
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

  function toggleRemoved(candidate: AccountRemovalCandidate) {
    setSelectedRemoved((current) => {
      const next = new Set(current);
      if (next.has(candidate.accountId)) next.delete(candidate.accountId);
      else next.add(candidate.accountId);
      return next;
    });
  }

  function toggleVisibleRemoved() {
    setSelectedRemoved((current) => {
      const next = new Set(current);
      if (allVisibleRemovedSelected) {
        for (const candidate of filteredRemoved) next.delete(candidate.accountId);
      } else {
        for (const candidate of filteredRemoved) next.add(candidate.accountId);
      }
      return next;
    });
  }

  function openRemoveDialog(targets: AccountRemovalCandidate[]) {
    if (targets.length === 0 || removeBusy) return;
    setRemoveDialogTargets(targets);
  }

  async function confirmRemoval() {
    if (removeDialogTargets.length === 0 || removeBusy) return;
    const targets = removeDialogTargets;
    setRemoveBusy(true);
    let removedCount = 0;
    let domainCount = 0;
    const successIds = new Set<string>();
    const failures: Array<{ label: string; message: string }> = [];

    for (const target of targets) {
      try {
        const result = await removeAccount(target.accountId, { removeConfigRow: false });
        successIds.add(target.accountId);
        removedCount += 1;
        domainCount += result.domainCount;
        setRemovalErrors((current) => {
          const next = { ...current };
          delete next[target.accountId];
          return next;
        });
      } catch (caught) {
        const message = errorMessage(caught);
        failures.push({ label: target.label, message });
        setRemovalErrors((current) => ({ ...current, [target.accountId]: message }));
      }
    }

    setRemoveBusy(false);
    setRemoveDialogTargets([]);
    if (successIds.size > 0) {
      setData((current) =>
        current
          ? {
              ...current,
              removedAccounts: current.removedAccounts.filter(
                (item) => !successIds.has(item.accountId),
              ),
            }
          : current,
      );
      setSelectedRemoved((current) => new Set([...current].filter((id) => !successIds.has(id))));
      onImported();
    }
    await loadLatest(true);
    if (failures.length > 0) {
      notify(
        "bad",
        removedCount > 0
          ? `已移除 ${removedCount} 个账号，${failures.length} 个失败`
          : `移除失败：${failures.length} 个账号`,
        failures[0]?.message ?? "失败项已保留，可在待移除列表中重试。",
      );
    } else if (removedCount > 0) {
      notify(
        "ok",
        `已移除 ${removedCount} 个账号`,
        `已删除本地账号、凭据与 ${domainCount} 个域名缓存；CSV 中已无对应行。`,
      );
    }
  }

  function clearFilters() {
    setQuery("");
  }

  function startEditDirectory() {
    setDirectoryDraft(data?.directory ?? "");
    setDirectoryError(null);
    directoryValidation.reset();
    setEditingDirectory(true);
  }

  function cancelDirectoryEditing() {
    setEditingDirectory(false);
    setDirectoryError(null);
    setOpeningPicker(false);
    directoryValidation.reset();
  }

  function handleDirectoryDraftChange(value: string) {
    setDirectoryDraft(value);
    if (directoryError) setDirectoryError(null);
    directoryValidation.scheduleValidation(value);
  }

  function handleDirectoryDraftBlur() {
    if (savingDirectory || openingPicker) return;
    if (directoryError) setDirectoryError(null);
    void directoryValidation.validateNow(directoryDraft);
  }

  async function pickNativeDirectory() {
    if (savingDirectory || openingPicker) return;
    setDirectoryError(null);
    setOpeningPicker(true);
    try {
      const startPath =
        directoryValidation.state.phase === "valid" &&
        directoryValidation.state.value === directoryDraft
          ? directoryValidation.state.result.directory
          : data?.directory;
      const picked = await pickDesktopDirectory(startPath ?? undefined);
      if (!picked) return;
      setDirectoryDraft(picked);
      setDirectoryError(null);
      void directoryValidation.validateNow(picked);
      window.setTimeout(() => directoryInputRef.current?.focus(), 0);
    } catch {
      setDirectoryError("无法打开系统目录选择窗口，请手动输入路径。");
    } finally {
      setOpeningPicker(false);
    }
  }

  async function saveDirectory() {
    if (savingDirectory || openingPicker) return;
    const runId = ++runRef.current;
    setSavingDirectory(true);
    setDirectoryError(null);
    try {
      const outcome = await directoryValidation.validateNow(directoryDraft);
      if (runRef.current !== runId) return;
      if (!outcome.valid) {
        if (outcome.stale && outcome.message) setDirectoryError(outcome.message);
        window.setTimeout(() => directoryInputRef.current?.focus(), 0);
        return;
      }
      const result = await updateAccountImportDirectory(directoryDraft.trim());
      if (runRef.current !== runId) return;
      setData(result);
      setActiveFile("");
      setQuery("");
      setDirectoryDraft(result.directory);
      setSelected(new Set());
      setStates({});
      setSelectedRemoved(new Set());
      setRemovalErrors({});
      setRemoveDialogTargets([]);
      setImportProgress({ done: 0, total: 0 });
      setError(null);
      directoryValidation.reset();
      setEditingDirectory(false);
      setOpeningPicker(false);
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
  const removalFailures = removedAccounts
    .map((candidate) =>
      removalErrors[candidate.accountId]
        ? `${candidate.label}：${removalErrors[candidate.accountId]}`
        : null,
    )
    .filter((value): value is string => Boolean(value));
  const confirmingRemoval = removeDialogTargets.length > 0;
  const removeTargets: AccountRemoveTarget[] = removeDialogTargets.map((candidate) => ({
    id: candidate.accountId,
    label: candidate.label,
    provider: candidate.provider,
    origin: "config",
    kind: "live",
    domainCount: candidate.domainCount,
  }));

  function handleDialogClose() {
    if (removeBusy) return;
    if (confirmingRemoval) {
      setRemoveDialogTargets([]);
      return;
    }
    onClose();
  }

  return (
    <Dialog
      open={open}
      onClose={handleDialogClose}
      title={
        confirmingRemoval
          ? removeTargets.length === 1
            ? "确认移除账号"
            : `确认移除 ${removeTargets.length} 个账号`
          : "同步账号配置"
      }
      subtitle={
        confirmingRemoval
          ? "仅删除本地数据，不影响注册商后台的域名，也不会执行 NS 变更。"
          : "直接预览 CSV 原始内容；凭据列已掩码，不会返回前端。导入只写入本地账号与凭据，不测试连接、不同步域名；CSV 中已移除的账号可在确认后删除本地缓存。"
      }
      width={1180}
      className="modal-import"
      footer={
        confirmingRemoval ? (
          <div className="import-footer">
            <span className="field-help" style={{ marginRight: "auto" }}>
              {removeBusy
                ? "正在移除本地账号与域名缓存…"
                : "确认后立即删除本地数据；这些账号已不在 CSV 中。"}
            </span>
            <button
              className="btn btn-ghost"
              type="button"
              disabled={removeBusy}
              onClick={() => setRemoveDialogTargets([])}
            >
              返回
            </button>
            <button
              className="btn btn-danger"
              type="button"
              disabled={removeBusy}
              onClick={() => void confirmRemoval()}
            >
              {accountRemoveConfirmLabel(removeTargets, removeBusy)}
            </button>
          </div>
        ) : isRemovedTab ? (
          <div className="import-footer">
            <span className="import-selection">
              已选 {selectedRemovedCandidates.length} / 待移除 {removedAccounts.length}
            </span>
            {selectedRemovedCandidates.length > 0 ? (
              <button
                className="btn btn-ghost btn-sm"
                type="button"
                disabled={busy}
                onClick={() => setSelectedRemoved(new Set())}
              >
                <Icon name="x" size={12} /> 清除选择
              </button>
            ) : null}
            <span className="import-footer-spacer" />
            <button className="btn btn-ghost" type="button" onClick={onClose} disabled={removeBusy}>
              关闭
            </button>
            <button
              className="btn btn-secondary"
              type="button"
              disabled={busy || selectedRemovedCandidates.length === 0}
              onClick={() => openRemoveDialog(selectedRemovedCandidates)}
            >
              移除所选（{selectedRemovedCandidates.length}）
            </button>
            <button
              className="btn btn-danger"
              type="button"
              disabled={busy || removedAccounts.length === 0}
              onClick={() => openRemoveDialog(removedAccounts)}
            >
              移除全部（{removedAccounts.length}）
            </button>
          </div>
        ) : (
          <div className="import-footer">
            <span className="import-selection">
              已选 {selectedCount} / 可导入 {importableRows.length}
              {removedAccounts.length > 0 ? ` · 待移除 ${removedAccounts.length}` : ""}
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
        )
      }
    >
      {confirmingRemoval ? (
        <div className="remove-confirm-view">
          <AccountRemoveSummary targets={removeTargets} />
        </div>
      ) : (
        <div className="import-body">
          <div className="import-path">
            <Icon name="fileDown" size={15} />
            {editingDirectory ? (
              <>
                <label className="field import-path-field">
                  <span className="sr-only">账号配置文件目录</span>
                  <input
                    ref={directoryInputRef}
                    value={directoryDraft}
                    placeholder="例如 C:/Users/.../domain_accounts 或 ~/Desktop/.../domain_accounts"
                    disabled={savingDirectory || openingPicker}
                    aria-invalid={
                      directoryError !== null ||
                      isDirectoryValidationInvalid(directoryValidation.state)
                        ? "true"
                        : undefined
                    }
                    aria-describedby="import-accounts-directory-feedback"
                    onChange={(event) => handleDirectoryDraftChange(event.target.value)}
                    onBlur={handleDirectoryDraftBlur}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        void saveDirectory();
                      }
                      if (event.key === "Escape") {
                        cancelDirectoryEditing();
                      }
                    }}
                  />
                </label>
                <div className="import-path-actions">
                  {nativePickerAvailable ? (
                    <button
                      className="btn btn-secondary btn-sm"
                      type="button"
                      disabled={savingDirectory || openingPicker}
                      onClick={() => void pickNativeDirectory()}
                    >
                      <Icon
                        name={openingPicker ? "loader" : "folder"}
                        size={13}
                        className={openingPicker ? "spin" : undefined}
                      />
                      {openingPicker ? "正在打开…" : "选择目录"}
                    </button>
                  ) : null}
                  <button
                    className="btn btn-primary btn-sm"
                    type="button"
                    disabled={savingDirectory || openingPicker || !directoryDraft.trim()}
                    onClick={() => void saveDirectory()}
                  >
                    {savingDirectory ? "保存中…" : "保存并读取"}
                  </button>
                  <button
                    className="btn btn-ghost btn-sm"
                    type="button"
                    disabled={savingDirectory || openingPicker}
                    onClick={() => cancelDirectoryEditing()}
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
          {editingDirectory ? (
            <>
              <DirectoryValidationFeedback
                id="import-accounts-directory-feedback"
                state={directoryValidation.state}
                serverError={directoryError}
                onRetry={() => {
                  setDirectoryError(null);
                  void directoryValidation.validateNow(directoryDraft);
                }}
              />
              {!nativePickerAvailable ? (
                <p className="field-help">
                  浏览器不会向网页提供本机目录的完整路径，请手动输入；Electron
                  桌面端可使用“选择目录”。
                </p>
              ) : null}
            </>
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
                {removedAccounts.length > 0 ? <span>{removedAccounts.length} 个待移除</span> : null}
              </div>

              {data.removalBlockedReason ? (
                <div className="alert alert-warning">
                  <Icon name="alert" size={15} />
                  <div>{data.removalBlockedReason}</div>
                </div>
              ) : null}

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
                {removedAccounts.length > 0 ? (
                  <button
                    key={REMOVED_TAB}
                    className="import-tab"
                    type="button"
                    role="tab"
                    aria-selected={isRemovedTab}
                    onClick={() => setActiveFile(REMOVED_TAB)}
                  >
                    <Icon name="trash" size={14} />
                    <span className="import-tab-name">待移除账号</span>
                    <span className="import-tab-count">{removedAccounts.length}</span>
                  </button>
                ) : null}
              </div>

              <div className="import-toolbar">
                <label className="search-field import-search">
                  <span className="sr-only">搜索配置行</span>
                  <Icon name="search" size={15} />
                  <input
                    type="search"
                    placeholder={isRemovedTab ? "搜索待移除账号" : "搜索 CSV 内容或账号标签"}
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

              {isRemovedTab ? (
                <>
                  {removalFailures.length > 0 ? (
                    <div className="inline-error" role="alert">
                      <Icon name="alert" size={15} />
                      <span>部分待移除账号移除失败：{removalFailures.join("；")}</span>
                    </div>
                  ) : null}
                  {filteredRemoved.length === 0 ? (
                    <div className="import-empty">
                      <p>{hasFilter ? "没有匹配的待移除账号。" : "没有待移除账号。"}</p>
                      {hasFilter ? (
                        <button
                          className="btn btn-secondary btn-sm"
                          type="button"
                          onClick={clearFilters}
                        >
                          清除筛选
                        </button>
                      ) : null}
                    </div>
                  ) : (
                    <RemovedAccountsTable
                      candidates={filteredRemoved}
                      selected={selectedRemoved}
                      errors={removalErrors}
                      busy={busy}
                      allVisibleSelected={allVisibleRemovedSelected}
                      someVisibleSelected={someVisibleRemovedSelected}
                      onToggleVisible={toggleVisibleRemoved}
                      onToggleRow={toggleRemoved}
                      onRemoveRow={(candidate) => openRemoveDialog([candidate])}
                    />
                  )}
                  <p className="field-help">
                    这里列出配置来源 live 账号中已不在当前 CSV
                    的本地账号；它们不会自动删除，移除前会显示确认页核对本地域名缓存数量。移除仅删除本地账号、凭据与域名缓存，不影响注册商后台，也不会回写
                    CSV。
                  </p>
                </>
              ) : (
                <>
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
                        <button
                          className="btn btn-secondary btn-sm"
                          type="button"
                          onClick={clearFilters}
                        >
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
            </>
          )}
        </div>
      )}
    </Dialog>
  );
}
