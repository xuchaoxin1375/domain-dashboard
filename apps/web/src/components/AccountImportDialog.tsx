import type {
  AccountImportFile,
  AccountImportList,
  AccountImportRow,
  AccountImportRowRequest,
  AccountImportUpload,
  AccountImportUploadValidation,
  AccountRemovalCandidate,
} from "@domain-dashboard/shared";
import {
  DOMAIN_ACCOUNT_STATUS_LABELS,
  PROVIDER_LABELS,
  resolveDomainAccountDisplayStatus,
} from "@domain-dashboard/shared";
import { type ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ApiError,
  adoptAccountToConfig,
  applyAccountImportRow,
  applyAccountImportUpload,
  createAccountImportRow,
  getAccountImportList,
  removeAccount,
  resetAccountImport,
  updateAccountImportDirectory,
  updateAccountImportRow,
  validateAccountImportUpload,
} from "../api/client.js";
import { useAccounts } from "../api/queries.js";
import {
  planCsvFiles,
  planFolderFiles,
  planZipFile,
  readBlobAsBase64,
} from "../lib/account-upload.js";
import { csvColumns } from "../lib/csv-columns.js";
import { hasDesktopDirectoryPicker, pickDesktopDirectory } from "../lib/desktop-directory.js";
import { formatDateTime } from "../lib/format.js";
import { Icon } from "../lib/icons.js";
import { accountImportActionLabel } from "../lib/import-labels.js";
import { buildInitialSyncRequest, selectAccountsPendingInitialSync } from "../lib/initial-sync.js";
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
import { PendingInitialSyncNotice } from "./PendingInitialSyncNotice.js";
import { ProviderBadge } from "./ProviderBadge.js";
import { useSyncRunContext } from "./SyncRunProvider.js";
import { useToast } from "./ToastProvider.js";
import { ColumnResizer } from "./table/ColumnResizer.js";
import { FillerBodyCell, FillerHeaderCell, ResizableColgroup } from "./table/TableParts.js";

const REMOVED_TAB = "__removed__";
const UNMANAGED_TAB = "__unmanaged__";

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

interface RowEditorState {
  mode: "edit" | "create";
  file: AccountImportFile;
  rowNumber: number | null;
  values: string[];
}

type ImportMode = "sync" | "clean";

type UploadPhase = "choose" | "validating" | "result" | "invalid" | "applying";
type UploadSelectionKind = "csv" | "folder" | "zip";

interface ApplyPlan {
  rows: AccountImportRow[];
  removed: AccountRemovalCandidate[];
}

interface CleanPlan {
  fingerprint: string;
  resetPreview: AccountImportList["resetPreview"];
  localSummary: AccountImportList["localSummary"];
  fileCount: number;
}

interface ImportBatchResult {
  imported: number;
  created: number;
  updated: number;
  failed: number;
  configChanged: boolean;
  importedKeys: string[];
}

interface Props {
  open: boolean;
  focusAccountId?: string | null;
  onClose: () => void;
  onImported: () => void;
}

const SELECT_COLUMN_WIDTH = 44;
const ACTIONS_COLUMN_WIDTH = 128;
const REMOVED_ACTIONS_COLUMN_WIDTH = 96;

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
  highlightKey,
  onToggleVisible,
  onToggleRow,
  onImportRow,
  onEditRow,
}: {
  file: AccountImportFile;
  rows: DisplayRow[];
  selected: Set<string>;
  states: Record<string, RowState>;
  busy: boolean;
  allVisibleSelected: boolean;
  someVisibleSelected: boolean;
  highlightKey: string | null;
  onToggleVisible: () => void;
  onToggleRow: (row: AccountImportRow) => void;
  onImportRow: (row: AccountImportRow) => void;
  onEditRow: (item: DisplayRow) => void;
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
          <caption className="sr-only">{file.name} 原始 CSV 内容预览、编辑与导入操作</caption>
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
              <th scope="col" className="col-actions" style={{ width: ACTIONS_COLUMN_WIDTH }}>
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
              const rowKeyLabel = `${file.name}#${item.rowNumber}`;
              const rowClass = [
                parsed && selected.has(item.key) ? "is-selected" : null,
                highlightKey === rowKeyLabel ? "is-context-target" : null,
              ]
                .filter(Boolean)
                .join(" ");
              return (
                <tr key={item.key} className={rowClass || undefined} data-import-row={rowKeyLabel}>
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
                  <td className="col-actions" style={{ width: ACTIONS_COLUMN_WIDTH }}>
                    {parsed ? (
                      <span className="account-actions">
                        {!file.error ? (
                          <button
                            className="icon-btn icon-btn-sm"
                            type="button"
                            disabled={busy}
                            data-row-action="edit"
                            title="编辑配置行（仅写回 CSV，不测试连接、不同步）"
                            aria-label={`编辑 ${parsed.label}（${file.name} 第 ${item.rowNumber} 行）`}
                            onClick={() => onEditRow(item)}
                          >
                            <Icon name="pencil" size={14} />
                          </button>
                        ) : null}
                        {imported ? (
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
                            className={
                              parsed.action === "unchanged"
                                ? "import-row-note"
                                : "import-row-note blocked"
                            }
                            title={parsed.message ?? accountImportActionLabel(parsed.action)}
                          >
                            {accountImportActionLabel(parsed.action)}
                          </span>
                        )}
                      </span>
                    ) : (
                      <span className="sr-only">不可编辑或导入</span>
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

function ConfigAccountsTable({
  candidates,
  selected,
  errors = {},
  busy,
  selectable = true,
  allVisibleSelected = false,
  someVisibleSelected = false,
  highlightKey = null,
  onToggleVisible,
  onToggleRow,
  onActionRow,
  actionLabel,
  actionTitle,
  ariaLabel,
  caption,
}: {
  candidates: AccountRemovalCandidate[];
  selected?: Set<string>;
  errors?: Record<string, string>;
  busy: boolean;
  selectable?: boolean;
  allVisibleSelected?: boolean;
  someVisibleSelected?: boolean;
  highlightKey?: string | null;
  onToggleVisible?: () => void;
  onToggleRow?: (candidate: AccountRemovalCandidate) => void;
  onActionRow: (candidate: AccountRemovalCandidate) => void;
  actionLabel: string;
  actionTitle: (candidate: AccountRemovalCandidate, error?: string) => string;
  ariaLabel: string;
  caption: string;
}) {
  const columns = REMOVED_ACCOUNT_COLUMNS;
  const { widths, setWidth } = useColumnWidths("account-import-dialog:removed-accounts", columns);
  const selectedSet = selected ?? new Set<string>();
  const leadingWidth = selectable ? SELECT_COLUMN_WIDTH : 0;

  return (
    <div className="table-card import-table-card">
      <section
        className="table-scroll import-table-wrap"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: horizontally scrollable table region must be keyboard reachable
        tabIndex={0}
        aria-label={ariaLabel}
      >
        <table
          className="data-table"
          style={{
            minWidth: tableMinWidth(columns, widths, leadingWidth + REMOVED_ACTIONS_COLUMN_WIDTH),
          }}
        >
          <caption className="sr-only">{caption}</caption>
          <ResizableColgroup
            columns={columns}
            widths={widths}
            leadingWidth={selectable ? SELECT_COLUMN_WIDTH : undefined}
            trailingWidth={REMOVED_ACTIONS_COLUMN_WIDTH}
          />
          <thead>
            <tr>
              {selectable ? (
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
              ) : null}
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
              <th
                scope="col"
                className="col-actions"
                style={{ width: REMOVED_ACTIONS_COLUMN_WIDTH }}
              >
                <span className="sr-only">操作</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {candidates.map((candidate) => {
              const error = errors[candidate.accountId];
              const rowClass = [
                selectedSet.has(candidate.accountId) ? "is-selected" : null,
                highlightKey === candidate.accountId ? "is-context-target" : null,
              ]
                .filter(Boolean)
                .join(" ");
              return (
                <tr
                  key={candidate.accountId}
                  className={rowClass || undefined}
                  data-config-account={candidate.accountId}
                >
                  {selectable ? (
                    <td className="col-check">
                      <input
                        className="row-check"
                        type="checkbox"
                        aria-label={`选择 ${candidate.label}`}
                        checked={selectedSet.has(candidate.accountId)}
                        disabled={busy}
                        onChange={() => onToggleRow?.(candidate)}
                      />
                    </td>
                  ) : null}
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
                  <td className="col-actions" style={{ width: REMOVED_ACTIONS_COLUMN_WIDTH }}>
                    <button
                      className="btn btn-secondary btn-sm"
                      type="button"
                      disabled={busy}
                      data-account-action={candidate.accountId}
                      title={actionTitle(candidate, error)}
                      aria-label={
                        error
                          ? `重试${actionLabel} ${candidate.label}：${error}`
                          : `${actionLabel} ${candidate.label}`
                      }
                      onClick={() => onActionRow(candidate)}
                    >
                      {error ? "重试" : actionLabel}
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

export function AccountImportDialog({ open, focusAccountId = null, onClose, onImported }: Props) {
  const { notify } = useToast();
  const accountsQuery = useAccounts();
  const { run: syncRun, starting: syncStarting, start: startSync } = useSyncRunContext();
  const [postImportSyncNotice, setPostImportSyncNotice] = useState(false);
  const [quickSyncError, setQuickSyncError] = useState<string | null>(null);
  const [data, setData] = useState<AccountImportList | null>(null);
  const [activeFile, setActiveFile] = useState("");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [states, setStates] = useState<Record<string, RowState>>({});
  const [selectedRemoved, setSelectedRemoved] = useState<Set<string>>(new Set());
  const [removalErrors, setRemovalErrors] = useState<Record<string, string>>({});
  const [removeDialogTargets, setRemoveDialogTargets] = useState<AccountRemovalCandidate[]>([]);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [importMode, setImportMode] = useState<ImportMode>("sync");
  const [applyPlan, setApplyPlan] = useState<ApplyPlan | null>(null);
  const [applyBusy, setApplyBusy] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const [cleanPlan, setCleanPlan] = useState<CleanPlan | null>(null);
  const [cleanBusy, setCleanBusy] = useState(false);
  const [cleanError, setCleanError] = useState<string | null>(null);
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
  const [rowEditor, setRowEditor] = useState<RowEditorState | null>(null);
  const [rowSaving, setRowSaving] = useState(false);
  const [rowError, setRowError] = useState<string | null>(null);
  const [adoptTarget, setAdoptTarget] = useState<AccountRemovalCandidate | null>(null);
  const [adoptBusy, setAdoptBusy] = useState(false);
  const [adoptError, setAdoptError] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadPhase, setUploadPhase] = useState<UploadPhase>("choose");
  const [uploadPending, setUploadPending] = useState<AccountImportUpload[] | null>(null);
  const [uploadValidation, setUploadValidation] = useState<AccountImportUploadValidation | null>(
    null,
  );
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadConflict, setUploadConflict] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<{
    title: string;
    message: string;
  } | null>(null);
  const [focusRequest, setFocusRequest] = useState<{
    kind: "row" | "account";
    key: string;
    token: number;
  } | null>(null);
  const [highlightKey, setHighlightKey] = useState<string | null>(null);
  const focusHandledRef = useRef<string | null>(null);
  const directoryValidation = useAccountDirectoryValidation();
  const directoryInputRef = useRef<HTMLInputElement>(null);
  const csvInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const zipInputRef = useRef<HTMLInputElement>(null);
  const runRef = useRef(0);
  const uploadRunRef = useRef(0);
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
        setImportMode("sync");
        setApplyPlan(null);
        setApplyBusy(false);
        setApplyError(null);
        setCleanPlan(null);
        setCleanBusy(false);
        setCleanError(null);
        setImportProgress({ done: 0, total: 0 });
        setImporting(false);
        setReloading(false);
        setSavingDirectory(false);
        setEditingDirectory(false);
        setDirectoryDraft("");
        setDirectoryError(null);
        setOpeningPicker(false);
        setRowEditor(null);
        setRowSaving(false);
        setRowError(null);
        setAdoptTarget(null);
        setAdoptBusy(false);
        setAdoptError(null);
        uploadRunRef.current += 1;
        setUploadOpen(false);
        setUploadPhase("choose");
        setUploadPending(null);
        setUploadValidation(null);
        setUploadError(null);
        setUploadConflict(false);
        setUploadNotice(null);
        setPostImportSyncNotice(false);
        setQuickSyncError(null);
        setFocusRequest(null);
        setHighlightKey(null);
        focusHandledRef.current = null;
        directoryValidation.reset();
      }

      try {
        const result = await getAccountImportList();
        if (runRef.current !== runId) return;
        if (keepState) {
          const validKeys = new Set(
            result.files.flatMap((file) => file.rows.filter(isImportable).map(rowKey)),
          );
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
      uploadRunRef.current += 1;
    };
  }, [open, loadLatest]);

  const confirmingRemoval = removeDialogTargets.length > 0;
  const confirmingApply = applyPlan !== null;
  const confirmingClean = cleanPlan !== null;
  const confirmingAdopt = adoptTarget !== null;
  const confirmingAny = confirmingRemoval || confirmingApply || confirmingClean || confirmingAdopt;
  const editingRow = rowEditor !== null;
  const uploadBusy = uploadPhase === "validating" || uploadPhase === "applying";
  const busy =
    loading ||
    reloading ||
    importing ||
    savingDirectory ||
    editingDirectory ||
    openingPicker ||
    removeBusy ||
    applyBusy ||
    cleanBusy ||
    rowSaving ||
    adoptBusy ||
    uploadBusy;
  const pendingSyncAccounts = useMemo(
    () => selectAccountsPendingInitialSync(accountsQuery.data?.items ?? []),
    [accountsQuery.data],
  );
  const quickSyncBlockedReason =
    syncRun?.status === "running"
      ? "同步任务进行中，可在同步面板查看进度或取消"
      : syncStarting
        ? "正在启动同步任务，请稍候"
        : busy
          ? "正在处理配置操作，请稍候"
          : null;

  useEffect(() => {
    if (!open) return;
    const refreshOnFocus = () => {
      if (document.visibilityState !== "visible") return;
      if (busy || confirmingAny || editingRow || uploadOpen) return;
      void loadLatest(true);
    };
    window.addEventListener("focus", refreshOnFocus);
    document.addEventListener("visibilitychange", refreshOnFocus);
    return () => {
      window.removeEventListener("focus", refreshOnFocus);
      document.removeEventListener("visibilitychange", refreshOnFocus);
    };
  }, [open, busy, confirmingAny, editingRow, uploadOpen, loadLatest]);

  useEffect(() => {
    if (!data) return;
    if (activeFile === REMOVED_TAB) {
      if (data.removedAccounts.length === 0) setActiveFile(data.files[0]?.name ?? "");
      return;
    }
    if (activeFile === UNMANAGED_TAB) {
      if (data.unmanagedAccounts.length === 0) setActiveFile(data.files[0]?.name ?? "");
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
    const next = { updates: 0, creates: 0, unchanged: 0, conflicts: 0, missing: 0 };
    for (const row of allRows) {
      if (row.action === "update") next.updates += 1;
      else if (row.action === "create") next.creates += 1;
      else if (row.action === "unchanged") next.unchanged += 1;
      else if (row.action === "conflict") next.conflicts += 1;
      else next.missing += 1;
    }
    return next;
  }, [allRows]);

  const removedAccounts = data?.removedAccounts ?? [];
  const unmanagedAccounts = data?.unmanagedAccounts ?? [];
  const renamedRows = useMemo(() => allRows.filter((row) => row.renamedFrom !== null), [allRows]);
  const canApplyChanges = importableRows.length > 0 || removedAccounts.length > 0;
  const isRemovedTab = activeFile === REMOVED_TAB && removedAccounts.length > 0;
  const isUnmanagedTab = activeFile === UNMANAGED_TAB && unmanagedAccounts.length > 0;
  const isConfigListTab = isRemovedTab || isUnmanagedTab;
  const activeFileData = isConfigListTab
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
  const filteredUnmanaged = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return unmanagedAccounts;
    return unmanagedAccounts.filter((candidate) =>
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
  }, [unmanagedAccounts, query]);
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

  useEffect(() => {
    if (!open) {
      focusHandledRef.current = null;
      return;
    }
    if (!data || !focusAccountId) return;
    if (focusHandledRef.current === focusAccountId) return;
    focusHandledRef.current = focusAccountId;
    const file = data.files.find((item) =>
      item.rows.some((row) => row.existingAccountId === focusAccountId),
    );
    if (file) {
      const row = file.rows.find((item) => item.existingAccountId === focusAccountId);
      setActiveFile(file.name);
      if (row) {
        setFocusRequest({
          kind: "row",
          key: `${file.name}#${row.row}`,
          token: Date.now(),
        });
      }
      return;
    }
    if (data.removedAccounts.some((candidate) => candidate.accountId === focusAccountId)) {
      setActiveFile(REMOVED_TAB);
      setFocusRequest({ kind: "account", key: focusAccountId, token: Date.now() });
      return;
    }
    if (data.unmanagedAccounts.some((candidate) => candidate.accountId === focusAccountId)) {
      setActiveFile(UNMANAGED_TAB);
      setFocusRequest({ kind: "account", key: focusAccountId, token: Date.now() });
    }
  }, [open, data, focusAccountId]);

  useEffect(() => {
    if (!focusRequest || !data) return;
    // 这些状态变化需要让焦点定位在最新渲染结果上重试。
    void activeFile;
    void rowEditor;
    void confirmingAny;
    const target =
      focusRequest.kind === "row"
        ? Array.from(document.querySelectorAll<HTMLElement>("[data-import-row]")).find(
            (element) => element.getAttribute("data-import-row") === focusRequest.key,
          )
        : Array.from(document.querySelectorAll<HTMLElement>("[data-config-account]")).find(
            (element) => element.getAttribute("data-config-account") === focusRequest.key,
          );
    if (!target) return;
    target.scrollIntoView({ block: "nearest" });
    const focusTarget =
      focusRequest.kind === "row"
        ? target.querySelector<HTMLElement>('[data-row-action="edit"]')
        : target.querySelector<HTMLElement>("[data-account-action]");
    focusTarget?.focus({ preventScroll: true });
    setHighlightKey(focusRequest.key);
    setFocusRequest(null);
  }, [focusRequest, activeFile, data, rowEditor, confirmingAny]);

  useEffect(() => {
    if (!highlightKey) return;
    const timer = window.setTimeout(() => setHighlightKey(null), 2000);
    return () => window.clearTimeout(timer);
  }, [highlightKey]);

  function openEditRow(file: AccountImportFile, item: DisplayRow) {
    if (file.error || busy) return;
    const masked = new Set(file.preview.maskedColumns);
    setRowEditor({
      mode: "edit",
      file,
      rowNumber: item.rowNumber,
      values: file.preview.columns.map((_, index) =>
        masked.has(index) ? "" : (item.values[index] ?? ""),
      ),
    });
    setRowError(null);
  }

  function openCreateRow(file: AccountImportFile) {
    if (file.error || file.preview.columns.length === 0 || busy) return;
    setRowEditor({
      mode: "create",
      file,
      rowNumber: null,
      values: file.preview.columns.map(() => ""),
    });
    setRowError(null);
  }

  function closeRowEditor() {
    if (rowSaving) return;
    setRowEditor(null);
    setRowError(null);
  }

  function updateRowEditorValue(index: number, value: string) {
    setRowEditor((current) =>
      current
        ? { ...current, values: current.values.map((item, i) => (i === index ? value : item)) }
        : current,
    );
    if (rowError) setRowError(null);
  }

  async function saveRowEditor() {
    if (!rowEditor || rowSaving) return;
    const editor = rowEditor;
    setRowSaving(true);
    setRowError(null);
    try {
      const result =
        editor.mode === "edit"
          ? await updateAccountImportRow({
              file: editor.file.name,
              fileHash: editor.file.fileHash,
              row: editor.rowNumber as number,
              values: editor.values,
            })
          : await createAccountImportRow({
              file: editor.file.name,
              fileHash: editor.file.fileHash,
              values: editor.values,
            });
      const savedFile = editor.file.name;
      const savedRow =
        editor.mode === "edit"
          ? editor.rowNumber
          : (result.files.find((file) => file.name === savedFile)?.rows.at(-1)?.row ?? null);
      setRowEditor(null);
      await loadLatest(true);
      setActiveFile(savedFile);
      if (savedRow !== null) {
        setFocusRequest({ kind: "row", key: `${savedFile}#${savedRow}`, token: Date.now() });
      }
      onImported();
      notify(
        "ok",
        "已写入 CSV",
        "配置行已保存但尚未应用到本地账号；请点击“应用配置变更/导入”更新本地账号。",
      );
    } catch (caught) {
      setRowError(errorMessage(caught));
    } finally {
      setRowSaving(false);
    }
  }

  function openAdoptDialog(candidate: AccountRemovalCandidate) {
    if (busy || confirmingAny) return;
    setAdoptError(null);
    setAdoptTarget(candidate);
  }

  function closeAdoptDialog() {
    if (adoptBusy) return;
    setAdoptTarget(null);
    setAdoptError(null);
  }

  async function confirmAdopt() {
    if (!adoptTarget || adoptBusy || adoptBlockedReason) return;
    const target = adoptTarget;
    setAdoptBusy(true);
    setAdoptError(null);
    try {
      const result = await adoptAccountToConfig({ accountId: target.accountId });
      const matchedFile = result.files.find((file) =>
        file.rows.some((row) => row.existingAccountId === target.accountId),
      );
      const matchedRow = matchedFile?.rows.find(
        (row) => row.existingAccountId === target.accountId,
      );
      setAdoptTarget(null);
      await loadLatest(true);
      if (matchedFile) setActiveFile(matchedFile.name);
      if (matchedFile && matchedRow) {
        setFocusRequest({
          kind: "row",
          key: `${matchedFile.name}#${matchedRow.row}`,
          token: Date.now(),
        });
      }
      onImported();
      notify(
        "ok",
        "已写入 CSV 并纳入配置",
        `已追加到 ${matchedFile?.name ?? "对应 CSV"} 并转为配置来源；账号与本地域名缓存保留。`,
      );
    } catch (caught) {
      setAdoptError(errorMessage(caught));
    } finally {
      setAdoptBusy(false);
    }
  }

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
    if (targets.length === 0 || removeBusy || applyBusy || cleanBusy || adoptBusy) return;
    setRemoveDialogTargets(targets);
  }

  function openApplyDialog() {
    if (applyBusy || cleanBusy || removeBusy || adoptBusy) return;
    if (importableRows.length === 0 && removedAccounts.length > 0) {
      openRemoveDialog(removedAccounts);
      return;
    }
    if (importableRows.length === 0 && removedAccounts.length === 0) return;
    setApplyError(null);
    setApplyPlan({ rows: importableRows, removed: removedAccounts });
  }

  function openCleanConfirm() {
    if (!data || cleanBusy || applyBusy || removeBusy) return;
    const { resetPreview, localSummary, fingerprint, files } = data;
    if (resetPreview.blockedReason || resetPreview.importableCount === 0) return;
    setCleanError(null);
    setCleanPlan({
      fingerprint,
      resetPreview,
      localSummary,
      fileCount: files.length,
    });
  }

  async function confirmRemoval() {
    if (removeDialogTargets.length === 0 || removeBusy) return;
    const targets = removeDialogTargets;
    setRemoveBusy(true);
    let removedCount = 0;
    let domainCount = 0;
    let configStopped = false;
    const successIds = new Set<string>();
    const failures: Array<{ label: string; message: string }> = [];

    for (const target of targets) {
      try {
        const result = await removeAccount(target.accountId, {
          removeConfigRow: false,
          verifyConfigAbsent: true,
        });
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
        if (
          caught instanceof ApiError &&
          (caught.code === "CONFIG_CHANGED" ||
            caught.code === "CONFIG_UNVERIFIED" ||
            caught.code === "CONFIG_NOT_FOUND")
        ) {
          configStopped = true;
          break;
        }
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
        configStopped
          ? "配置或本地状态已变化，已中止剩余移除"
          : removedCount > 0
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
      setPostImportSyncNotice(false);
      setQuickSyncError(null);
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

  async function importRowBatch(target: AccountImportRow[]): Promise<ImportBatchResult> {
    const outcome: ImportBatchResult = {
      imported: 0,
      created: 0,
      updated: 0,
      failed: 0,
      configChanged: false,
      importedKeys: [],
    };
    if (target.length === 0) return outcome;
    const runId = runRef.current;
    setImporting(true);
    setImportProgress({ done: 0, total: target.length });

    for (const row of target) {
      if (runRef.current !== runId) return outcome;
      const key = rowKey(row);
      setStates((current) => ({
        ...current,
        [key]: { phase: "importing", message: null },
      }));
      try {
        const applied = await applyAccountImportRow(request(row));
        if (runRef.current !== runId) return outcome;
        outcome.importedKeys.push(key);
        outcome.imported += 1;
        if (applied.action === "created") outcome.created += 1;
        else outcome.updated += 1;
        setStates((current) => ({
          ...current,
          [key]: { phase: "imported", message: null },
        }));
      } catch (caught) {
        if (runRef.current !== runId) return outcome;
        if (caught instanceof ApiError && caught.code === "CONFIG_CHANGED") {
          outcome.configChanged = true;
          break;
        }
        outcome.failed += 1;
        setStates((current) => ({
          ...current,
          [key]: { phase: "error", message: errorMessage(caught) },
        }));
      }
      setImportProgress((current) => ({ ...current, done: current.done + 1 }));
    }

    if (runRef.current === runId) setImporting(false);
    return outcome;
  }

  function clearImportedSelection(keys: string[]) {
    if (keys.length === 0) return;
    setSelected((current) => {
      const next = new Set(current);
      for (const key of keys) next.delete(key);
      return next;
    });
  }

  async function importRows(target: AccountImportRow[]) {
    if (target.length === 0) return;
    const runId = runRef.current;
    const outcome = await importRowBatch(target);
    if (runRef.current !== runId) return;
    if (outcome.created > 0) {
      setPostImportSyncNotice(true);
      setQuickSyncError(null);
    }
    if (outcome.importedKeys.length > 0) {
      clearImportedSelection(outcome.importedKeys);
      onImported();
    }
    if (outcome.configChanged) {
      const summary = [
        outcome.imported > 0 ? `已导入 ${outcome.imported} 个账号` : null,
        outcome.failed > 0 ? `${outcome.failed} 个失败` : null,
        "已重新读取最新内容，请确认剩余行后重新导入。",
      ]
        .filter(Boolean)
        .join("；");
      notify("info", "配置文件已更新", summary);
      await loadLatest(true);
      return;
    }
    if (outcome.failed > 0) {
      notify(
        "bad",
        `导入完成：${outcome.imported} 个成功，${outcome.failed} 个失败`,
        "失败项已保留，可点击行内“重试”。",
      );
    } else if (outcome.imported > 0) {
      notify(
        "ok",
        `已导入 ${outcome.imported} 个账号`,
        "仅保存本地账号与凭据，尚未测试或同步；需要时请到账号页手动测试连接或同步。",
      );
    }
  }

  async function confirmApply() {
    if (!applyPlan || applyBusy) return;
    const plan = applyPlan;
    const runId = runRef.current;
    setApplyBusy(true);
    setApplyError(null);
    try {
      const outcome = await importRowBatch(plan.rows);
      if (runRef.current !== runId) return;
      const importStopped = outcome.configChanged || outcome.failed > 0;
      let removedCount = 0;
      let removedDomains = 0;
      let configStopMessage: string | null = null;
      const successRemovedIds = new Set<string>();
      const removalFailures: Array<{ label: string; message: string }> = [];

      if (!importStopped) {
        for (const target of plan.removed) {
          if (runRef.current !== runId) return;
          try {
            const result = await removeAccount(target.accountId, {
              removeConfigRow: false,
              verifyConfigAbsent: true,
            });
            successRemovedIds.add(target.accountId);
            removedCount += 1;
            removedDomains += result.domainCount;
            setRemovalErrors((current) => {
              const next = { ...current };
              delete next[target.accountId];
              return next;
            });
          } catch (caught) {
            const message = errorMessage(caught);
            removalFailures.push({ label: target.label, message });
            setRemovalErrors((current) => ({ ...current, [target.accountId]: message }));
            if (
              caught instanceof ApiError &&
              (caught.code === "CONFIG_CHANGED" ||
                caught.code === "CONFIG_UNVERIFIED" ||
                caught.code === "CONFIG_NOT_FOUND")
            ) {
              configStopMessage = message;
              break;
            }
          }
        }
      }

      setApplyBusy(false);
      if (runRef.current !== runId) return;
      setApplyPlan(null);
      clearImportedSelection(outcome.importedKeys);
      if (outcome.imported > 0 || removedCount > 0) onImported();
      if (successRemovedIds.size > 0) {
        setData((current) =>
          current
            ? {
                ...current,
                removedAccounts: current.removedAccounts.filter(
                  (item) => !successRemovedIds.has(item.accountId),
                ),
              }
            : current,
        );
        setSelectedRemoved(
          (current) => new Set([...current].filter((id) => !successRemovedIds.has(id))),
        );
      }
      await loadLatest(true);
      if (outcome.created > 0) {
        setPostImportSyncNotice(true);
        setQuickSyncError(null);
      }

      const importedSummary =
        outcome.imported > 0
          ? `已导入 ${outcome.imported} 个账号（新建 ${outcome.created}、更新 ${outcome.updated}）`
          : "";
      const removedSummary =
        removedCount > 0
          ? `移除 ${removedCount} 个账号及 ${removedDomains.toLocaleString("zh-CN")} 个域名缓存`
          : "";
      if (outcome.configChanged) {
        const detail = [
          outcome.imported > 0 ? importedSummary : null,
          outcome.failed > 0 ? `${outcome.failed} 个导入失败` : null,
          plan.removed.length > 0
            ? "待移除账号未删除，已重新读取最新配置。"
            : "已重新读取最新配置。",
        ]
          .filter(Boolean)
          .join("；");
        notify("info", "配置文件已更新，已中止后续移除", detail);
        return;
      }
      if (outcome.failed > 0) {
        notify(
          "bad",
          outcome.imported > 0
            ? `已导入 ${outcome.imported} 个账号，${outcome.failed} 个导入失败`
            : `导入失败：${outcome.failed} 个账号`,
          plan.removed.length > 0
            ? "导入阶段未全部成功，已跳过待移除账号清理；失败行可在列表中重试。"
            : "失败项已保留，可点击行内“重试”。",
        );
        return;
      }
      if (configStopMessage) {
        const detail = [importedSummary, removedSummary, configStopMessage]
          .filter(Boolean)
          .join("；");
        notify("bad", "配置或本地状态已变化，已中止剩余移除", detail);
        return;
      }
      if (removalFailures.length > 0) {
        notify(
          "bad",
          `已导入 ${outcome.imported} 个账号${removedCount > 0 ? `，移除 ${removedCount} 个成功` : ""}，${removalFailures.length} 个移除失败`,
          removalFailures[0]?.message ?? "失败项已保留，可在待移除列表中重试。",
        );
        return;
      }
      const detail = [importedSummary, removedSummary].filter(Boolean).join("；");
      notify(
        "ok",
        "已应用配置变更",
        `${detail || "配置与本地账号已对齐"}。${outcome.imported > 0 ? "导入账号尚未测试或同步。" : ""}`,
      );
    } catch (caught) {
      if (runRef.current !== runId) return;
      setApplyBusy(false);
      setApplyError(errorMessage(caught));
    }
  }

  async function confirmCleanImport() {
    if (!cleanPlan || cleanBusy) return;
    const plan = cleanPlan;
    const runId = runRef.current;
    setCleanBusy(true);
    setCleanError(null);
    try {
      const result = await resetAccountImport(plan.fingerprint);
      if (runRef.current !== runId) return;
      setCleanBusy(false);
      setCleanPlan(null);
      setImportMode("sync");
      onImported();
      await loadLatest(false);
      if (result.importedCount > 0) {
        setPostImportSyncNotice(true);
        setQuickSyncError(null);
      }
      notify(
        "ok",
        `已全新导入 ${result.importedCount} 个账号`,
        `已清空 ${result.clearedAccounts} 个本地账号与 ${result.clearedDomains.toLocaleString("zh-CN")} 个域名缓存${result.skippedCount > 0 ? `，跳过 ${result.skippedCount} 行无效或重复配置` : ""}；新账号尚未测试或同步。`,
      );
    } catch (caught) {
      if (runRef.current !== runId) return;
      if (
        caught instanceof ApiError &&
        (caught.code === "CONFIG_CHANGED" ||
          caught.code === "CONFIG_NOT_FOUND" ||
          caught.code === "CONFIG_INVALID" ||
          caught.code === "IMPORT_EMPTY")
      ) {
        setCleanBusy(false);
        setCleanPlan(null);
        await loadLatest(true);
        notify(
          "bad",
          caught.code === "CONFIG_CHANGED" ? "配置文件已更新" : "无法全新导入",
          errorMessage(caught),
        );
        return;
      }
      setCleanBusy(false);
      setCleanError(errorMessage(caught));
    }
  }

  function resetUploadSelection() {
    uploadRunRef.current += 1;
    setUploadPhase("choose");
    setUploadPending(null);
    setUploadValidation(null);
    setUploadError(null);
    setUploadConflict(false);
  }

  function openUploadView() {
    if (busy || uploadOpen) return;
    uploadRunRef.current += 1;
    setUploadOpen(true);
    setUploadPhase("choose");
    setUploadPending(null);
    setUploadValidation(null);
    setUploadError(null);
    setUploadConflict(false);
  }

  function closeUploadView() {
    if (uploadBusy) return;
    uploadRunRef.current += 1;
    setUploadOpen(false);
    setUploadPhase("choose");
    setUploadPending(null);
    setUploadValidation(null);
    setUploadError(null);
    setUploadConflict(false);
  }

  async function validateUploadPayload(uploads: AccountImportUpload[]) {
    const runId = ++uploadRunRef.current;
    setUploadPending(uploads);
    setUploadValidation(null);
    setUploadError(null);
    setUploadConflict(false);
    setUploadPhase("validating");
    try {
      const result = await validateAccountImportUpload({ uploads });
      if (uploadRunRef.current !== runId) return;
      setUploadValidation(result);
      setUploadPhase(result.valid ? "result" : "invalid");
    } catch (caught) {
      if (uploadRunRef.current !== runId) return;
      setUploadError(errorMessage(caught));
      setUploadPhase("invalid");
    }
  }

  async function handleUploadSelection(files: File[], kind: UploadSelectionKind) {
    const plan =
      kind === "csv"
        ? planCsvFiles(files)
        : kind === "folder"
          ? planFolderFiles(files)
          : planZipFile(files[0]);
    if (plan.error) {
      uploadRunRef.current += 1;
      setUploadPhase("choose");
      setUploadPending(null);
      setUploadValidation(null);
      setUploadError(plan.error);
      setUploadConflict(false);
      return;
    }
    if (plan.items.length === 0) return;
    const runId = ++uploadRunRef.current;
    setUploadPhase("validating");
    setUploadPending(null);
    setUploadValidation(null);
    setUploadError(null);
    setUploadConflict(false);
    let uploads: AccountImportUpload[];
    try {
      uploads = await Promise.all(
        plan.items.map(async (item) => ({
          name: item.sourceName,
          contentBase64: await readBlobAsBase64(item.file),
        })),
      );
    } catch {
      if (uploadRunRef.current !== runId) return;
      setUploadPhase("choose");
      setUploadError("读取所选文件失败，请重试。");
      return;
    }
    if (uploadRunRef.current !== runId) return;
    await validateUploadPayload(uploads);
  }

  function handleUploadFileInput(event: ChangeEvent<HTMLInputElement>, kind: UploadSelectionKind) {
    const input = event.currentTarget;
    const files = input.files ? Array.from(input.files) : [];
    input.value = "";
    void handleUploadSelection(files, kind);
  }

  async function confirmUploadApply() {
    if (uploadPhase !== "result" || !uploadValidation?.valid || !uploadPending) return;
    const validation = uploadValidation;
    const uploads = uploadPending;
    const expectedTargets = validation.files.flatMap((file) =>
      file.targetFile ? [{ file: file.targetFile, fileHash: file.targetFileHash }] : [],
    );
    if (expectedTargets.length !== validation.files.length) return;
    const runId = ++uploadRunRef.current;
    setUploadPhase("applying");
    setUploadError(null);
    try {
      const result = await applyAccountImportUpload({ uploads, expectedTargets });
      if (uploadRunRef.current !== runId) return;
      const firstTarget = result.applied[0]?.targetFile ?? validation.files[0]?.targetFile ?? "";
      setData(result.list);
      setActiveFile(firstTarget);
      setQuery("");
      setSelected(new Set());
      setStates({});
      setSelectedRemoved(new Set());
      setRemovalErrors({});
      setRemoveDialogTargets([]);
      setApplyPlan(null);
      setApplyError(null);
      setCleanPlan(null);
      setCleanError(null);
      setRowEditor(null);
      setRowError(null);
      setAdoptTarget(null);
      setAdoptError(null);
      setError(null);
      setPostImportSyncNotice(false);
      setQuickSyncError(null);
      setUploadOpen(false);
      setUploadPhase("choose");
      setUploadPending(null);
      setUploadValidation(null);
      setUploadError(null);
      setUploadConflict(false);
      const overwritten = result.applied.filter((item) => !item.created).length;
      const created = result.applied.filter((item) => item.created).length;
      const countParts = [
        overwritten > 0 ? `覆盖 ${overwritten} 个文件` : null,
        created > 0 ? `新建 ${created} 个文件` : null,
      ].filter((part): part is string => Boolean(part));
      const backupFiles = result.applied.flatMap((item) =>
        item.backupFile ? [item.backupFile] : [],
      );
      const targetSummary = result.applied.map((item) => item.targetFile).join("、");
      const backupSummary = backupFiles.length > 0 ? `；备份：${backupFiles.join("、")}` : "";
      const title = `已导入账号配置：${countParts.join("、") || `写入 ${result.applied.length} 个文件`}`;
      const detail = `目标：${targetSummary}${backupSummary}。尚未应用到本地账号，请继续点击“应用配置变更”或“全新导入”。`;
      setUploadNotice({ title, message: detail });
      notify("ok", title, detail);
      onImported();
    } catch (caught) {
      if (uploadRunRef.current !== runId) return;
      const message = errorMessage(caught);
      if (caught instanceof ApiError && caught.code === "CONFIG_CHANGED") {
        setUploadConflict(true);
        setUploadError(message);
        setUploadValidation(null);
        setUploadPhase("invalid");
        return;
      }
      setUploadError(message);
      setUploadPhase("result");
    }
  }

  function renderUploadFiles(files: AccountImportUploadValidation["files"], validResult: boolean) {
    return (
      <ul className="remove-account-list">
        {files.map((file) => {
          const targetLabel = file.targetFile
            ? `${file.targetExists ? "覆盖" : "新建"} ${file.targetFile}`
            : "目标未确定";
          const backupLabel = file.backupFile
            ? `备份：${file.backupFile}`
            : file.targetExists
              ? "备份：未确定"
              : "新建文件，无需备份";
          const columnsLabel =
            file.columns.length > 0 ? `字段：${file.columns.join("、")}` : "字段：无有效表头";
          return (
            <li
              key={file.sourceName}
              className="remove-account-item"
              style={{ alignItems: "flex-start" }}
            >
              <div className="remove-account-main">
                <strong title={file.sourceName}>{file.sourceName}</strong>
                <span className="remove-account-meta">
                  {file.provider ? (
                    <ProviderBadge provider={file.provider} />
                  ) : (
                    <span>未识别注册商</span>
                  )}
                  <span>{file.rowCount.toLocaleString("zh-CN")} 行</span>
                </span>
                {validResult || file.targetFile ? (
                  <span className="import-cell-text" title={targetLabel}>
                    {targetLabel}
                  </span>
                ) : null}
                {validResult ? (
                  <>
                    <span className="import-cell-text" title={backupLabel}>
                      {backupLabel}
                    </span>
                    <span className="import-cell-text" title={columnsLabel}>
                      {columnsLabel}
                    </span>
                  </>
                ) : (
                  file.errors.map((item) => (
                    <span
                      key={`${item.row ?? "file"}:${item.message}`}
                      className="field-help"
                      style={{ color: "var(--c-danger)" }}
                    >
                      {item.row ? `第 ${item.row} 行：` : "文件："}
                      {item.message}
                    </span>
                  ))
                )}
              </div>
              <span className="remove-account-count">
                {validResult ? (file.targetExists ? "覆盖" : "新建") : "未通过"}
              </span>
            </li>
          );
        })}
      </ul>
    );
  }

  function renderUploadView() {
    const validation = uploadValidation;
    const pendingNames = uploadPending?.map((item) => item.name) ?? [];
    const overwriteCount = validation?.files.filter((file) => file.targetExists).length ?? 0;
    const createCount = validation ? validation.files.length - overwriteCount : 0;
    return (
      <div className="remove-confirm-view">
        <div className="remove-body">
          {uploadPhase === "choose" ? (
            <>
              <div className="alert alert-info">
                <Icon name="info" size={16} />
                <div>
                  <strong>从客户端选择账号配置</strong>：可一次多选多个 CSV，或选择包含 CSV
                  的文件夹，或选择一个 ZIP
                  包。上传后先在服务端校验注册商与字段；任何文件或行不合法都会整批拒绝，不写入磁盘。
                </div>
              </div>
              <div className="import-path">
                <Icon name="importFile" size={15} />
                <div style={{ flex: "1 1 320px", minWidth: 0 }}>
                  <strong style={{ color: "var(--c-text)", fontSize: 13 }}>选择导入来源</strong>
                  <div className="field-help" style={{ marginTop: 2 }}>
                    覆盖已有 CSV 前会在同目录自动生成按日期命名的 .bak 备份；只写
                    CSV，不会自动更新本地账号。单批最多 50 个 CSV，单个不超过 1 MiB，合计不超过 4
                    MiB；ZIP 包不超过 4 MiB。
                  </div>
                </div>
                <div className="import-path-actions">
                  <button
                    className="btn btn-secondary btn-sm"
                    type="button"
                    disabled={uploadBusy}
                    onClick={() => csvInputRef.current?.click()}
                  >
                    <Icon name="fileDown" size={13} /> 选择 CSV 文件
                  </button>
                  <button
                    className="btn btn-secondary btn-sm"
                    type="button"
                    disabled={uploadBusy}
                    onClick={() => folderInputRef.current?.click()}
                  >
                    <Icon name="folder" size={13} /> 选择文件夹
                  </button>
                  <button
                    className="btn btn-secondary btn-sm"
                    type="button"
                    disabled={uploadBusy}
                    onClick={() => zipInputRef.current?.click()}
                  >
                    <Icon name="importFile" size={13} /> 选择 ZIP 包
                  </button>
                </div>
              </div>
              {uploadError ? (
                <div className="inline-error" role="alert">
                  <Icon name="alert" size={15} />
                  <span>{uploadError}</span>
                </div>
              ) : null}
            </>
          ) : uploadPhase === "validating" ? (
            <div className="import-loading">
              <Icon name="loader" size={15} className="spin" /> 正在上传并校验配置，请稍候…
            </div>
          ) : uploadPhase === "invalid" ? (
            <>
              {uploadConflict ? (
                <div className="alert alert-warning">
                  <Icon name="alert" size={16} />
                  <div>
                    <strong>配置已变化，未写入任何文件</strong>：
                    {uploadError ?? "目标文件已变化，请重新校验后再覆盖导入。"}
                  </div>
                </div>
              ) : validation ? (
                <>
                  <div className="alert alert-warning">
                    <Icon name="alert" size={16} />
                    <div>
                      <strong>校验未通过</strong>
                      ：整批不会写入任何文件，也不会修改本地账号。请修正后重新选择。
                    </div>
                  </div>
                  {validation.errors.length > 0 ? (
                    <div className="inline-error" role="alert">
                      <Icon name="alert" size={15} />
                      <span>{validation.errors.join("；")}</span>
                    </div>
                  ) : null}
                </>
              ) : uploadError ? (
                <div className="inline-error" role="alert">
                  <Icon name="alert" size={15} />
                  <span>{uploadError}</span>
                </div>
              ) : null}
              {validation ? renderUploadFiles(validation.files, false) : null}
              {!validation && !uploadConflict && pendingNames.length > 0 ? (
                <div className="callout">
                  已保留所选文件：{pendingNames.join("、")}；可点击“重新校验”重试。
                </div>
              ) : null}
            </>
          ) : uploadPhase === "result" && validation?.valid ? (
            <>
              <div className="alert alert-warning">
                <Icon name="alert" size={16} />
                <div>
                  <strong>将覆盖旧配置并自动备份</strong>：将覆盖 {overwriteCount} 个已有
                  CSV（覆盖前在同目录自动生成按日期命名的 .bak 备份）
                  {createCount > 0 ? `，并新建 ${createCount} 个 CSV` : ""}
                  。只写配置目录
                  CSV，不会修改或清空本地账号；确认后仍需手动点击“应用配置变更”或切换到“全新导入”才会更新本地账号。
                </div>
              </div>
              <div className="import-summary">
                <span>{validation.files.length} 个文件</span>
                <span>{validation.files.reduce((sum, file) => sum + file.rowCount, 0)} 行</span>
                <span>{overwriteCount} 个覆盖</span>
                {createCount > 0 ? <span>{createCount} 个新建</span> : null}
              </div>
              {renderUploadFiles(validation.files, true)}
              {uploadError ? (
                <div className="inline-error" role="alert">
                  <Icon name="alert" size={15} />
                  <span>{uploadError}</span>
                </div>
              ) : null}
            </>
          ) : (
            <div className="import-loading">
              <Icon name="loader" size={15} className="spin" /> 正在处理…
            </div>
          )}
          <input
            ref={csvInputRef}
            type="file"
            multiple
            accept=".csv,text/csv"
            hidden
            disabled={uploadBusy}
            onChange={(event) => handleUploadFileInput(event, "csv")}
          />
          <input
            ref={folderInputRef}
            type="file"
            multiple
            webkitdirectory=""
            hidden
            disabled={uploadBusy}
            onChange={(event) => handleUploadFileInput(event, "folder")}
          />
          <input
            ref={zipInputRef}
            type="file"
            accept=".zip,application/zip"
            hidden
            disabled={uploadBusy}
            onChange={(event) => handleUploadFileInput(event, "zip")}
          />
        </div>
      </div>
    );
  }

  function renderUploadFooter() {
    const validation = uploadValidation;
    const pending = uploadPending;
    if (uploadPhase === "validating") {
      return (
        <div className="import-footer">
          <span className="field-help" style={{ marginRight: "auto" }}>
            正在上传并校验配置，请稍候…
          </span>
          <button className="btn btn-ghost" type="button" disabled>
            返回
          </button>
          <button className="btn btn-primary" type="button" disabled>
            校验中…
          </button>
        </div>
      );
    }
    if (uploadPhase === "applying") {
      return (
        <div className="import-footer">
          <span className="field-help" style={{ marginRight: "auto" }}>
            正在备份并覆盖配置 CSV，请稍候…
          </span>
          <button className="btn btn-ghost" type="button" disabled>
            返回
          </button>
          <button className="btn btn-primary" type="button" disabled>
            正在覆盖并导入…
          </button>
        </div>
      );
    }
    if (uploadPhase === "result" && validation?.valid) {
      return (
        <div className="import-footer">
          <span className="field-help" style={{ marginRight: "auto" }}>
            确认后先备份旧文件，再原子替换目标 CSV；尚未应用到本地账号。
          </span>
          <button
            className="btn btn-ghost"
            type="button"
            disabled={uploadBusy}
            onClick={closeUploadView}
          >
            返回
          </button>
          <button
            className="btn btn-ghost"
            type="button"
            disabled={uploadBusy}
            onClick={resetUploadSelection}
          >
            重新选择
          </button>
          <button
            className="btn btn-primary"
            type="button"
            disabled={uploadBusy}
            onClick={() => void confirmUploadApply()}
          >
            覆盖并导入（{validation.files.length} 个文件）
          </button>
        </div>
      );
    }
    if (uploadPhase === "invalid") {
      const canRevalidate = Boolean(pending) && !validation;
      return (
        <div className="import-footer">
          <span className="field-help" style={{ marginRight: "auto" }}>
            {uploadConflict
              ? "配置已变化，未写入任何文件；请重新校验后再覆盖。"
              : validation
                ? "校验未通过，整批不会写入任何文件。"
                : uploadError
                  ? "校验失败，已保留所选内容以便重试。"
                  : "请重新选择要导入的文件。"}
          </span>
          <button className="btn btn-ghost" type="button" onClick={closeUploadView}>
            返回
          </button>
          <button
            className={canRevalidate ? "btn btn-secondary" : "btn btn-primary"}
            type="button"
            onClick={resetUploadSelection}
          >
            重新选择
          </button>
          {canRevalidate && pending ? (
            <button
              className="btn btn-primary"
              type="button"
              onClick={() => void validateUploadPayload(pending)}
            >
              重新校验
            </button>
          ) : null}
        </div>
      );
    }
    return (
      <div className="import-footer">
        <span className="field-help" style={{ marginRight: "auto" }}>
          支持一次多选 CSV、选择文件夹或 ZIP 包；覆盖前自动备份旧 CSV。
        </span>
        <button
          className="btn btn-ghost"
          type="button"
          disabled={uploadBusy}
          onClick={closeUploadView}
        >
          取消
        </button>
      </div>
    );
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
  const removeTargets: AccountRemoveTarget[] = removeDialogTargets.map((candidate) => ({
    id: candidate.accountId,
    label: candidate.label,
    provider: candidate.provider,
    origin: "config",
    kind: "live",
    domainCount: candidate.domainCount,
  }));
  const resetPreview = data?.resetPreview ?? null;
  const localSummary = data?.localSummary ?? null;
  const cleanModeActive =
    importMode === "clean" && !error && data !== null && data.files.length > 0;
  const applyCreateCount = applyPlan
    ? applyPlan.rows.filter((row) => row.action === "create").length
    : 0;
  const applyUpdateCount = applyPlan
    ? applyPlan.rows.filter((row) => row.action === "update").length
    : 0;
  const applyRenamedCount = applyPlan
    ? applyPlan.rows.filter((row) => row.renamedFrom !== null).length
    : 0;
  const applyRemovedDomainCount = applyPlan
    ? applyPlan.removed.reduce((sum, candidate) => sum + candidate.domainCount, 0)
    : 0;
  const adoptCandidateFiles = adoptTarget
    ? (data?.files.filter((file) => !file.error && file.provider === adoptTarget.provider) ?? [])
    : [];
  const adoptTargetFile =
    adoptCandidateFiles.length === 1 ? (adoptCandidateFiles[0]?.name ?? null) : null;
  const adoptBlockedReason = !adoptTarget
    ? null
    : adoptCandidateFiles.length === 0
      ? `配置目录中没有 ${PROVIDER_LABELS[adoptTarget.provider]} 对应的可解析 CSV 文件。`
      : adoptCandidateFiles.length > 1
        ? `配置目录中存在多个 ${PROVIDER_LABELS[adoptTarget.provider]} CSV 文件，无法确定写入目标。`
        : null;

  const dialogTitle = uploadOpen
    ? "导入账号配置（覆盖旧配置）"
    : confirmingClean
      ? "确认全新导入"
      : confirmingApply
        ? "确认应用配置变更"
        : confirmingRemoval
          ? removeTargets.length === 1
            ? "确认移除账号"
            : `确认移除 ${removeTargets.length} 个账号`
          : confirmingAdopt
            ? "写入 CSV 并纳入配置"
            : rowEditor
              ? rowEditor.mode === "edit"
                ? "编辑配置行"
                : "新增配置行"
              : "账号配置";
  const dialogSubtitle = uploadOpen
    ? "从客户端选择 CSV 文件、文件夹或 ZIP 包，校验注册商字段后覆盖配置目录对应文件并自动备份旧文件；只写 CSV，不会自动更新本地账号。"
    : confirmingClean
      ? "仅清空并重建本地账号与域名缓存，不影响注册商后台的域名，也不会执行 NS 变更。"
      : confirmingApply
        ? "先导入新增/更新账号，再移除待移除账号的本地数据；不影响注册商后台，也不会执行 NS 变更。"
        : confirmingRemoval
          ? "仅删除本地数据，不影响注册商后台的域名，也不会执行 NS 变更。"
          : confirmingAdopt
            ? "仅把账号凭据追加到配置目录 CSV 并转为配置来源，不影响注册商后台、域名缓存与名称服务器。"
            : rowEditor
              ? `${rowEditor.file.name}${rowEditor.rowNumber ? ` 第 ${rowEditor.rowNumber} 行` : "（新增行）"} · 按原始 CSV 列编辑；凭据列留空保持原值；保存只写 CSV，不测试连接、不同步域名。`
              : "以配置目录 CSV 为账号真源：可编辑或新增配置行、从客户端导入 CSV 覆盖旧配置，预览新增、更新、标签改名、待移除与未纳入 CSV 的账号；保存或覆盖只写 CSV，点击应用后才更新本地账号，不测试连接、不同步域名。";

  const applyConfirmLabel = applyBusy
    ? "正在应用配置变更…"
    : applyPlan && applyPlan.removed.length > 0
      ? applyPlan.rows.length > 0
        ? `应用变更并移除 ${applyPlan.removed.length} 个账号`
        : `移除 ${applyPlan.removed.length} 个账号`
      : `确认导入 ${applyPlan?.rows.length ?? 0} 个账号`;

  async function startPendingImportSync() {
    if (quickSyncBlockedReason) return;
    const request = buildInitialSyncRequest(pendingSyncAccounts);
    if (!request) return;
    setQuickSyncError(null);
    const started = await startSync(request, {
      onError: (message) => setQuickSyncError(message),
    });
    if (started) {
      setPostImportSyncNotice(false);
      onClose();
    }
  }

  function handleDialogClose() {
    if (removeBusy || applyBusy || cleanBusy || adoptBusy || rowSaving || uploadBusy) return;
    if (uploadOpen) {
      closeUploadView();
      return;
    }
    if (confirmingApply) {
      setApplyPlan(null);
      setApplyError(null);
      return;
    }
    if (confirmingClean) {
      setCleanPlan(null);
      setCleanError(null);
      return;
    }
    if (confirmingRemoval) {
      setRemoveDialogTargets([]);
      return;
    }
    if (confirmingAdopt) {
      closeAdoptDialog();
      return;
    }
    if (rowEditor) {
      closeRowEditor();
      return;
    }
    onClose();
  }

  return (
    <Dialog
      open={open}
      onClose={handleDialogClose}
      title={dialogTitle}
      subtitle={dialogSubtitle}
      width={1180}
      className="modal-import"
      closeDisabled={uploadBusy}
      footer={
        uploadOpen ? (
          renderUploadFooter()
        ) : confirmingClean && cleanPlan ? (
          <div className="import-footer">
            <span className="field-help" style={{ marginRight: "auto" }}>
              {cleanBusy
                ? "正在清空并全新导入…"
                : "确认后立即清空本地账号与域名缓存，无法在面板撤销。"}
            </span>
            <button
              className="btn btn-ghost"
              type="button"
              disabled={cleanBusy}
              onClick={() => {
                setCleanPlan(null);
                setCleanError(null);
              }}
            >
              返回
            </button>
            <button
              className="btn btn-danger"
              type="button"
              disabled={cleanBusy}
              onClick={() => void confirmCleanImport()}
            >
              {cleanBusy
                ? "正在清空并导入…"
                : `清空并全新导入（${cleanPlan.resetPreview.importableCount} 个账号）`}
            </button>
          </div>
        ) : confirmingApply && applyPlan ? (
          <div className="import-footer">
            <span className="field-help" style={{ marginRight: "auto" }}>
              {applyBusy
                ? importing
                  ? `正在导入 ${importProgress.done}/${importProgress.total}…`
                  : "正在移除待移除账号…"
                : "确认后按顺序执行；移除前会重新核对配置。"}
            </span>
            <button
              className="btn btn-ghost"
              type="button"
              disabled={applyBusy}
              onClick={() => {
                setApplyPlan(null);
                setApplyError(null);
              }}
            >
              返回
            </button>
            <button
              className={applyPlan.removed.length > 0 ? "btn btn-danger" : "btn btn-primary"}
              type="button"
              disabled={applyBusy}
              onClick={() => void confirmApply()}
            >
              {applyConfirmLabel}
            </button>
          </div>
        ) : confirmingRemoval ? (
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
        ) : confirmingAdopt && adoptTarget ? (
          <div className="import-footer">
            <span className="field-help" style={{ marginRight: "auto" }}>
              {adoptBusy
                ? "正在写入 CSV…"
                : (adoptBlockedReason ?? "确认后把账号凭据写入配置目录 CSV 并转为配置来源。")}
            </span>
            <button
              className="btn btn-ghost"
              type="button"
              disabled={adoptBusy}
              onClick={closeAdoptDialog}
            >
              返回
            </button>
            <button
              className="btn btn-primary"
              type="button"
              disabled={adoptBusy || Boolean(adoptBlockedReason)}
              title={adoptBlockedReason ?? "把账号凭据追加到对应 CSV 并转为配置来源"}
              onClick={() => void confirmAdopt()}
            >
              {adoptBusy ? "正在写入…" : "写入 CSV"}
            </button>
          </div>
        ) : rowEditor ? (
          <div className="import-footer">
            <span className="field-help" style={{ marginRight: "auto" }}>
              {rowSaving
                ? "正在写入 CSV…"
                : "保存只写入 CSV 文件，不测试连接、不同步域名；保存后再应用配置变更。"}
            </span>
            <button
              className="btn btn-ghost"
              type="button"
              disabled={rowSaving}
              onClick={closeRowEditor}
            >
              取消
            </button>
            <button
              className="btn btn-primary"
              type="button"
              disabled={rowSaving}
              onClick={() => void saveRowEditor()}
            >
              {rowSaving ? "保存中…" : "保存到 CSV"}
            </button>
          </div>
        ) : cleanModeActive && resetPreview && localSummary ? (
          <div className="import-footer">
            <span className="import-selection">
              {resetPreview.blockedReason
                ? "配置不可用，无法全新导入"
                : resetPreview.importableCount === 0
                  ? "配置中没有可导入的有效账号"
                  : `全新导入将清空 ${localSummary.accounts} 个账号与 ${localSummary.domains.toLocaleString("zh-CN")} 个域名缓存`}
            </span>
            <span className="import-footer-spacer" />
            <button className="btn btn-ghost" type="button" onClick={onClose} disabled={busy}>
              关闭
            </button>
            <button
              className="btn btn-danger"
              type="button"
              disabled={
                busy || Boolean(resetPreview.blockedReason) || resetPreview.importableCount === 0
              }
              title={
                resetPreview.blockedReason ??
                (resetPreview.importableCount === 0
                  ? "配置中没有可导入的有效账号"
                  : "预览影响并确认清空后全新导入")
              }
              onClick={openCleanConfirm}
            >
              全新导入（重建 {resetPreview.importableCount} 个账号）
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
        ) : isUnmanagedTab ? (
          <div className="import-footer">
            <span className="import-selection">未纳入 CSV {unmanagedAccounts.length} 个账号</span>
            <span className="import-footer-spacer" />
            <button className="btn btn-ghost" type="button" onClick={onClose} disabled={busy}>
              关闭
            </button>
          </div>
        ) : (
          <div className="import-footer">
            <span className="import-selection">
              {canApplyChanges
                ? `待应用：新建 ${counts.creates} · 更新 ${counts.updates}${renamedRows.length > 0 ? `（含改名 ${renamedRows.length}）` : ""}${removedAccounts.length > 0 ? ` · 待移除 ${removedAccounts.length}` : ""}${selectedCount > 0 ? ` · 已选 ${selectedCount}` : ""}`
                : "当前配置与本地账号已对齐"}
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
            <button className="btn btn-ghost" type="button" onClick={onClose} disabled={busy}>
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
              className="btn btn-secondary"
              type="button"
              disabled={busy || selectedImportable.length === 0}
              onClick={() => void importRows(selectedImportable)}
            >
              {importing
                ? `导入中 ${importProgress.done}/${importProgress.total}`
                : `导入所选（${selectedImportable.length}）`}
            </button>
            <button
              className="btn btn-primary"
              type="button"
              disabled={busy || !canApplyChanges}
              title={canApplyChanges ? "预览并确认全部配置变更" : "当前配置与本地账号已对齐"}
              onClick={openApplyDialog}
            >
              应用配置变更（{importableRows.length + removedAccounts.length}）
            </button>
          </div>
        )
      }
    >
      {uploadOpen ? (
        renderUploadView()
      ) : confirmingClean && cleanPlan ? (
        <div className="remove-confirm-view">
          <div className="remove-body">
            <div className="alert alert-danger">
              <Icon name="alert" size={16} />
              <div>
                <strong>将清空全部本地账号与域名缓存</strong>：
                {`${cleanPlan.localSummary.accounts} 个本地账号（配置来源 ${cleanPlan.localSummary.configAccounts} / 未纳入 CSV ${cleanPlan.localSummary.manualAccounts} / Mock ${cleanPlan.localSummary.mockAccounts}）与 ${cleanPlan.localSummary.domains.toLocaleString("zh-CN")} 个域名缓存会立即删除，然后按当前配置新建 ${cleanPlan.resetPreview.importableCount} 个账号。`}
              </div>
            </div>
            <ul className="remove-account-list">
              <li className="remove-account-item">
                <div className="remove-account-main">
                  <strong>清空本地账号</strong>
                  <span className="remove-account-meta">
                    配置来源 {cleanPlan.localSummary.configAccounts} · 未纳入 CSV{" "}
                    {cleanPlan.localSummary.manualAccounts} · Mock{" "}
                    {cleanPlan.localSummary.mockAccounts}，含全部凭据密文
                  </span>
                </div>
                <span className="remove-account-count">
                  {cleanPlan.localSummary.accounts.toLocaleString("zh-CN")} 个
                </span>
              </li>
              <li className="remove-account-item">
                <div className="remove-account-main">
                  <strong>删除本地域名缓存</strong>
                  <span className="remove-account-meta">
                    随全部旧账号一并删除，需要时由新账号重新同步
                  </span>
                </div>
                <span className="remove-account-count">
                  {cleanPlan.localSummary.domains.toLocaleString("zh-CN")} 个
                </span>
              </li>
              <li className="remove-account-item">
                <div className="remove-account-main">
                  <strong>按当前配置重新创建</strong>
                  <span className="remove-account-meta">
                    {cleanPlan.fileCount} 个 CSV 文件
                    {cleanPlan.resetPreview.skippedCount > 0
                      ? `，跳过 ${cleanPlan.resetPreview.skippedCount} 行无效、冲突或重复配置`
                      : ""}
                    ，创建后为未检查、未同步
                  </span>
                </div>
                <span className="remove-account-count">
                  {cleanPlan.resetPreview.importableCount.toLocaleString("zh-CN")} 个账号
                </span>
              </li>
            </ul>
            <p className="field-help">
              确认后立即执行且无法在面板撤销；不清空设置、名称服务器操作审计与批次历史；不调用注册商、不测试连接、不同步域名，也不影响注册商后台。需要时可先备份
              data/ 目录。
            </p>
            {cleanError ? (
              <div className="inline-error" role="alert">
                <Icon name="alert" size={15} />
                <span>{cleanError}</span>
              </div>
            ) : null}
          </div>
        </div>
      ) : confirmingApply && applyPlan ? (
        <div className="remove-confirm-view">
          <div className="remove-body">
            <div
              className={`alert ${applyPlan.removed.length > 0 ? "alert-warning" : "alert-info"}`}
            >
              <Icon name={applyPlan.removed.length > 0 ? "alert" : "info"} size={16} />
              <div>
                <strong>
                  {applyPlan.removed.length > 0 ? "将应用配置变更并删除本地数据" : "将应用配置变更"}
                </strong>
                ：
                {applyPlan.rows.length > 0
                  ? `导入 ${applyPlan.rows.length} 行（新建 ${applyCreateCount}、更新 ${applyUpdateCount}${applyRenamedCount > 0 ? `，含标签改名 ${applyRenamedCount}` : ""}）`
                  : ""}
                {applyPlan.rows.length > 0 && applyPlan.removed.length > 0 ? "；" : ""}
                {applyPlan.removed.length > 0
                  ? `移除 ${applyPlan.removed.length} 个待移除账号及 ${applyRemovedDomainCount.toLocaleString("zh-CN")} 个本地域名缓存`
                  : ""}
                。
              </div>
            </div>
            {applyPlan.rows.length > 0 ? (
              <section className="import-apply-section" aria-label="将导入的配置行">
                <h3 className="import-apply-title">将导入的配置行（{applyPlan.rows.length}）</h3>
                <ul className="remove-account-list">
                  {applyPlan.rows.map((row) => (
                    <li key={rowKey(row)} className="remove-account-item">
                      <div className="remove-account-main">
                        <strong title={row.label}>{row.label}</strong>
                        <span className="remove-account-meta">
                          <ProviderBadge provider={row.provider} />
                          <span>
                            {row.renamedFrom
                              ? `标签改名自“${row.renamedFrom}”`
                              : accountImportActionLabel(row.action)}
                          </span>
                          <span>
                            {row.file} 第 {row.row} 行
                          </span>
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            {applyPlan.removed.length > 0 ? (
              <section className="import-apply-section" aria-label="将移除的待移除账号">
                <h3 className="import-apply-title">
                  将移除的待移除账号（{applyPlan.removed.length}）
                </h3>
                <ul className="remove-account-list">
                  {applyPlan.removed.map((candidate) => (
                    <li key={candidate.accountId} className="remove-account-item">
                      <div className="remove-account-main">
                        <strong title={candidate.label}>{candidate.label}</strong>
                        <span className="remove-account-meta">
                          <ProviderBadge provider={candidate.provider} />
                          <span>{accountStatusLabel(candidate)}</span>
                        </span>
                      </div>
                      <span className="remove-account-count">
                        {candidate.domainCount.toLocaleString("zh-CN")} 个域名缓存
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            <p className="field-help">
              确认后先导入上列配置行；只有全部导入成功才移除待移除账号。导入失败或配置文件变化时会中止移除并重新读取最新配置。移除仅删除本地账号、凭据与域名缓存，不影响注册商后台；已有名称服务器操作审计保留。
            </p>
            {applyError ? (
              <div className="inline-error" role="alert">
                <Icon name="alert" size={15} />
                <span>{applyError}</span>
              </div>
            ) : null}
          </div>
        </div>
      ) : confirmingRemoval ? (
        <div className="remove-confirm-view">
          <AccountRemoveSummary targets={removeTargets} />
        </div>
      ) : confirmingAdopt && adoptTarget ? (
        <div className="remove-confirm-view">
          <div className="remove-body">
            <div className="alert alert-warning">
              <Icon name="alert" size={16} />
              <div>
                <strong>将把凭据写入配置目录 CSV（明文）</strong>
                ：会按对应注册商 CSV
                表头在文件末尾追加一行，并把该账号转为配置来源；不会修改注册商后台、本地域名缓存或名称服务器。
              </div>
            </div>
            <ul className="remove-account-list">
              <li className="remove-account-item">
                <div className="remove-account-main">
                  <strong title={adoptTarget.label}>{adoptTarget.label}</strong>
                  <span className="remove-account-meta">
                    <ProviderBadge provider={adoptTarget.provider} />
                    <span>{accountStatusLabel(adoptTarget)}</span>
                    <span>{adoptTarget.accountId}</span>
                  </span>
                </div>
                <span className="remove-account-count">
                  {adoptTarget.domainCount.toLocaleString("zh-CN")} 个域名缓存
                </span>
              </li>
            </ul>
            <p className="field-help">
              {adoptBlockedReason ??
                `${adoptTargetFile ? `写入目标：${adoptTargetFile}。` : ""}写入后账号与域名缓存保留，仅把来源从“未纳入 CSV”转为配置来源；CSV 中的明文凭据由你自行保管。`}
            </p>
            {adoptError ? (
              <div className="inline-error" role="alert">
                <Icon name="alert" size={15} />
                <span>{adoptError}</span>
              </div>
            ) : null}
          </div>
        </div>
      ) : rowEditor ? (
        <div className="import-body">
          <div className="form-stack">
            <div className="callout">
              <Icon name="info" size={15} />
              <div>
                按 <code>{rowEditor.file.name}</code> 的原始 CSV 列编辑。
                {rowEditor.mode === "edit"
                  ? " 凭据列不回填原值，留空表示保留原值；非凭据列留空会清空该列。"
                  : " 新增行会追加到文件末尾，凭据列需要填写。"}
                保存只写入 CSV，不测试连接、不同步域名。
              </div>
            </div>
            <div className="form-grid">
              {rowEditor.file.preview.columns.map((raw, index) => {
                const label = raw.trim() || `列 ${index + 1}`;
                const masked = rowEditor.file.preview.maskedColumns.includes(index);
                const fieldId = `import-row-field-${index}`;
                const hint =
                  masked && rowEditor.mode === "edit"
                    ? "（留空保持原值）"
                    : masked
                      ? "（凭据）"
                      : "";
                return (
                  <div className="field" key={fieldId}>
                    <label htmlFor={fieldId}>
                      {label}
                      {hint}
                    </label>
                    <input
                      id={fieldId}
                      type={masked ? "password" : "text"}
                      value={rowEditor.values[index] ?? ""}
                      autoComplete="off"
                      disabled={rowSaving}
                      placeholder={
                        masked ? (rowEditor.mode === "edit" ? "留空保持原值" : "请输入凭据") : ""
                      }
                      onChange={(event) => updateRowEditorValue(index, event.target.value)}
                    />
                  </div>
                );
              })}
            </div>
            {rowEditor.file.provider ? (
              <p className="field-help">
                注册商：{PROVIDER_LABELS[rowEditor.file.provider]} · 原始列：
                {rowEditor.file.preview.columns.join("、")}
              </p>
            ) : null}
            {rowError ? (
              <div className="inline-error" role="alert">
                <Icon name="alert" size={15} />
                <span>{rowError}</span>
              </div>
            ) : null}
          </div>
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
                  <button
                    className="btn btn-secondary btn-sm"
                    type="button"
                    disabled={busy}
                    title="从客户端选择 CSV、文件夹或 ZIP 包，校验后覆盖配置目录 CSV（覆盖前自动备份）"
                    onClick={openUploadView}
                  >
                    <Icon name="importFile" size={13} /> 导入账号配置…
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

          {uploadNotice ? (
            <div className="alert alert-success" role="status">
              <Icon name="checkCircle" size={15} />
              <div>
                <strong>{uploadNotice.title}</strong>：{uploadNotice.message}
              </div>
              <button
                className="icon-btn alert-close"
                type="button"
                aria-label="关闭导入结果提示"
                title="关闭提示"
                onClick={() => setUploadNotice(null)}
              >
                <Icon name="x" size={15} />
              </button>
            </div>
          ) : null}

          {postImportSyncNotice && !error && data !== null && pendingSyncAccounts.length > 0 ? (
            <PendingInitialSyncNotice
              accounts={pendingSyncAccounts}
              starting={syncStarting}
              blockedReason={quickSyncBlockedReason}
              error={quickSyncError}
              primary
              onSync={() => void startPendingImportSync()}
            />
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
              <div className="import-mode-row">
                <fieldset className="segmented import-mode-switch">
                  <legend className="sr-only">导入模式</legend>
                  <label>
                    <input
                      type="radio"
                      name="import-mode"
                      value="sync"
                      checked={importMode === "sync"}
                      disabled={busy}
                      onChange={() => setImportMode("sync")}
                    />
                    配置同步
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="import-mode"
                      value="clean"
                      checked={importMode === "clean"}
                      disabled={busy}
                      onChange={() => {
                        setImportMode("clean");
                        setQuery("");
                      }}
                    />
                    全新导入
                  </label>
                </fieldset>
                <span className="field-help">
                  {importMode === "sync"
                    ? "保留本地现有数据，只应用预览中的新增、更新、改名与待移除变更。"
                    : "清空全部本地账号与域名缓存，再按当前配置重新创建账号。"}
                </span>
              </div>

              {cleanModeActive && resetPreview && localSummary ? (
                <>
                  <div className="alert alert-warning">
                    <Icon name="alert" size={15} />
                    <div>
                      <strong>全新导入会清空全部本地账号与域名缓存</strong>
                      ：包括配置来源、未纳入 CSV 与 Mock
                      账号及全部凭据；随后按当前配置重新创建账号。不会改动注册商后台、设置与已有名称服务器操作审计。
                    </div>
                  </div>
                  <ul className="remove-account-list">
                    <li className="remove-account-item">
                      <div className="remove-account-main">
                        <strong>将清空本地数据</strong>
                        <span className="remove-account-meta">
                          配置来源 {localSummary.configAccounts} · 未纳入 CSV{" "}
                          {localSummary.manualAccounts} · Mock {localSummary.mockAccounts}
                        </span>
                      </div>
                      <span className="remove-account-count">
                        {localSummary.accounts.toLocaleString("zh-CN")} 个账号 ·{" "}
                        {localSummary.domains.toLocaleString("zh-CN")} 个域名缓存
                      </span>
                    </li>
                    <li className="remove-account-item">
                      <div className="remove-account-main">
                        <strong>将按配置新建</strong>
                        <span className="remove-account-meta">
                          {data.files.length} 个 CSV 文件
                          {resetPreview.skippedCount > 0
                            ? ` · 跳过 ${resetPreview.skippedCount} 行无效、冲突或重复配置`
                            : ""}
                          ，创建后为未检查、未同步
                        </span>
                      </div>
                      <span className="remove-account-count">
                        {resetPreview.importableCount.toLocaleString("zh-CN")} 个账号
                      </span>
                    </li>
                  </ul>
                  {resetPreview.blockedReason ? (
                    <div className="alert alert-warning">
                      <Icon name="alert" size={15} />
                      <div>
                        {resetPreview.blockedReason}请切回“配置同步”修复配置，或更改目录后重试。
                      </div>
                    </div>
                  ) : resetPreview.importableCount === 0 ? (
                    <div className="alert alert-warning">
                      <Icon name="alert" size={15} />
                      <div>配置文件中没有可导入的有效账号，无法全新导入；本地数据保持不变。</div>
                    </div>
                  ) : null}
                  <p className="field-help">
                    全新导入不使用逐行选择：确认后会清空全部本地账号（含未纳入 CSV 与
                    Mock）、凭据密文与域名缓存，再按当前配置目录创建 live
                    账号；不测试连接、不同步域名，也不会执行 NS
                    变更。适用于想彻底丢弃本地旧状态、按配置重新开始的场景；确认后无法在面板撤销。
                  </p>
                </>
              ) : (
                <>
                  <div className="import-summary">
                    <span>{data.files.length} 个文件</span>
                    <span>{allRows.length} 行</span>
                    <span>
                      {counts.updates} 个更新
                      {renamedRows.length > 0 ? `（含 ${renamedRows.length} 个改名）` : ""}
                    </span>
                    <span>{counts.creates} 个新建</span>
                    {counts.unchanged > 0 ? <span>{counts.unchanged} 个未变化</span> : null}
                    {counts.conflicts > 0 ? <span>{counts.conflicts} 个冲突</span> : null}
                    {counts.missing > 0 ? <span>{counts.missing} 个缺少凭据</span> : null}
                    {removedAccounts.length > 0 ? (
                      <span>{removedAccounts.length} 个待移除</span>
                    ) : null}
                    {unmanagedAccounts.length > 0 ? (
                      <span>{unmanagedAccounts.length} 个未纳入 CSV</span>
                    ) : null}
                    {!canApplyChanges ? <span>当前配置与本地账号已对齐</span> : null}
                  </div>

                  {data.removalBlockedReason ? (
                    <div className="alert alert-warning">
                      <Icon name="alert" size={15} />
                      <div>{data.removalBlockedReason}</div>
                    </div>
                  ) : null}

                  {renamedRows.length > 0 ? (
                    <div className="alert alert-info">
                      <Icon name="info" size={15} />
                      <div>
                        <strong>检测到账号标签改名</strong>：
                        {renamedRows
                          .map((row) => `“${row.renamedFrom}” → “${row.label}”`)
                          .join("；")}
                        （凭据一致，导入时更新原账号并保留账号 ID、本地域名缓存与上次同步时间）。
                      </div>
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
                    {unmanagedAccounts.length > 0 ? (
                      <button
                        key={UNMANAGED_TAB}
                        className="import-tab"
                        type="button"
                        role="tab"
                        aria-selected={isUnmanagedTab}
                        onClick={() => setActiveFile(UNMANAGED_TAB)}
                      >
                        <Icon name="users" size={14} />
                        <span className="import-tab-name">未纳入 CSV</span>
                        <span className="import-tab-count">{unmanagedAccounts.length}</span>
                      </button>
                    ) : null}
                  </div>

                  <div className="import-toolbar">
                    <label className="search-field import-search">
                      <span className="sr-only">搜索配置行</span>
                      <Icon name="search" size={15} />
                      <input
                        type="search"
                        placeholder={
                          isRemovedTab
                            ? "搜索待移除账号"
                            : isUnmanagedTab
                              ? "搜索未纳入 CSV 的账号"
                              : "搜索 CSV 内容或账号标签"
                        }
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
                      <button
                        className="btn btn-secondary btn-sm"
                        type="button"
                        onClick={clearFilters}
                      >
                        <Icon name="x" size={12} /> 清除筛选
                      </button>
                    ) : null}
                    {!isConfigListTab && activeFileData ? (
                      <button
                        className="btn btn-secondary btn-sm"
                        type="button"
                        disabled={
                          busy ||
                          Boolean(activeFileData.error) ||
                          activeFileData.preview.columns.length === 0
                        }
                        title={
                          activeFileData.error
                            ? activeFileData.error
                            : activeFileData.preview.columns.length === 0
                              ? "该文件没有表头，无法新增配置行"
                              : "按当前 CSV 表头在文件末尾新增一行（仅写 CSV）"
                        }
                        onClick={() => openCreateRow(activeFileData)}
                      >
                        <Icon name="plus" size={13} /> 新增配置行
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
                        <ConfigAccountsTable
                          candidates={filteredRemoved}
                          selected={selectedRemoved}
                          errors={removalErrors}
                          busy={busy}
                          selectable
                          allVisibleSelected={allVisibleRemovedSelected}
                          someVisibleSelected={someVisibleRemovedSelected}
                          highlightKey={highlightKey}
                          onToggleVisible={toggleVisibleRemoved}
                          onToggleRow={toggleRemoved}
                          onActionRow={(candidate) => openRemoveDialog([candidate])}
                          actionLabel="移除"
                          actionTitle={(candidate, error) =>
                            error ?? `移除 ${candidate.label} 的本地账号与域名缓存（会先确认）`
                          }
                          ariaLabel="待移除账号列表，可横向滚动"
                          caption="配置文件中已不存在的本地账号列表"
                        />
                      )}
                      <p className="field-help">
                        这里列出配置来源 live 账号中已不在当前 CSV
                        的本地账号；它们不会自动删除，移除前会显示确认页核对本地域名缓存数量。移除仅删除本地账号、凭据与域名缓存，不影响注册商后台，也不会回写
                        CSV。
                      </p>
                    </>
                  ) : isUnmanagedTab ? (
                    <>
                      {filteredUnmanaged.length === 0 ? (
                        <div className="import-empty">
                          <p>{hasFilter ? "没有匹配的未纳入账号。" : "没有未纳入 CSV 的账号。"}</p>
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
                        <ConfigAccountsTable
                          candidates={filteredUnmanaged}
                          busy={busy}
                          selectable={false}
                          highlightKey={highlightKey}
                          onActionRow={openAdoptDialog}
                          actionLabel="写入 CSV"
                          actionTitle={(candidate, error) =>
                            error ??
                            `把 ${candidate.label} 的凭据写入对应注册商 CSV 并转为配置来源（会先确认）`
                          }
                          ariaLabel="未纳入 CSV 的本地账号列表，可横向滚动"
                          caption="未纳入配置目录 CSV 的本地账号列表"
                        />
                      )}
                      <p className="field-help">
                        这里列出手动添加且未在 CSV 中匹配到的本地 live 账号；写入 CSV
                        前会显示确认页，确认后按对应注册商表头追加一行并转为配置来源，账号
                        ID、凭据密文、域名缓存与同步状态保留。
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
                          highlightKey={highlightKey}
                          onToggleVisible={toggleVisible}
                          onToggleRow={toggle}
                          onImportRow={(row) => void importRows([row])}
                          onEditRow={(item) => openEditRow(activeFileData, item)}
                        />
                      ) : null}
                      <p className="field-help">
                        表格直接渲染 CSV 原始列，凭据列显示为掩码；“编辑/新增配置行”只写回
                        CSV（凭据列留空保持原值），不测试连接、不同步域名；点击“导入/应用配置变更”后才更新本地账号与凭据，导入后的账号尚未测试或同步。每次打开、切回窗口或点击“重新读取”都会读取磁盘上的最新
                        CSV。
                      </p>
                    </>
                  )}
                </>
              )}
            </>
          )}
        </div>
      )}
    </Dialog>
  );
}
