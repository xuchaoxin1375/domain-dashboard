import type {
  AccountImportFile,
  AccountImportList,
  AccountImportRow,
  AccountImportRowRequest,
  AccountImportUpload,
  AccountImportUploadValidation,
  AccountPasteRowResult,
  AccountPasteTable,
  AccountPasteValidation,
  AccountRemovalCandidate,
} from "@domain-dashboard/shared";
import {
  DOMAIN_ACCOUNT_STATUS_LABELS,
  PROVIDER_AVAILABILITY,
  PROVIDER_LABELS,
  PROVIDERS,
  resolveDomainAccountDisplayStatus,
} from "@domain-dashboard/shared";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { type ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ApiError,
  applyAccountImportRow,
  applyAccountImportUpload,
  applyAccountPaste,
  getAccountImportList,
  removeAccount,
  resetAccountImport,
  updateAccountImportDirectory,
  updateAccountImportRow,
  validateAccountImportUpload,
  validateAccountPaste,
} from "../api/client.js";
import { useAccounts } from "../api/queries.js";
import {
  buildSingleAccountTable,
  createEmptySingleAccountForm,
  SINGLE_ACCOUNT_PROVIDERS,
  type SingleAccountFieldErrors,
  type SingleAccountFieldValues,
  singleAccountExtraFields,
  validateSingleAccountForm,
} from "../lib/account-add.js";
import {
  ACCOUNT_PASTE_TEMPLATE_COLUMNS,
  type AccountPasteField,
  type AccountPasteGridChangeMeta,
  accountPasteVisibleFields,
  buildPastedAccountTable,
  countMissingCredentialRows,
  createEmptyPasteGridRows,
  pasteTableRowCount,
} from "../lib/account-paste.js";
import {
  type AccountPasteEditContent,
  type AccountPasteEditHistory,
  accountPasteHistoryCanRedo,
  accountPasteHistoryCanUndo,
  commitAccountPasteEdit,
  createAccountPasteEditContent,
  createAccountPasteEditHistory,
  redoAccountPasteEdit,
  undoAccountPasteEdit,
} from "../lib/account-paste-history.js";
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
import { accountImportActionLabel, accountPasteActionLabel } from "../lib/import-labels.js";
import { buildInitialSyncRequest, selectAccountsPendingInitialSync } from "../lib/initial-sync.js";
import { tableMinWidth } from "../lib/table-geometry.js";
import { REMOVED_ACCOUNT_COLUMNS } from "../lib/table-prefs.js";
import {
  isDirectoryValidationInvalid,
  useAccountDirectoryValidation,
} from "../lib/use-account-directory-validation.js";
import { useColumnWidths } from "../lib/use-column-widths.js";
import { AccountPasteGridLoader, AccountPastePreviewTable } from "./AccountPasteView.js";
import {
  AccountRemoveSummary,
  type AccountRemoveTarget,
  accountRemoveConfirmLabel,
} from "./AccountRemoveDialog.js";
import { AccountStatusBadge } from "./AccountStatusBadge.js";
import { AnchoredPopover, type PopoverDismissReason } from "./AnchoredPopover.js";
import { Dialog } from "./Dialog.js";
import { DirectoryValidationFeedback } from "./DirectoryValidationFeedback.js";
import { PendingInitialSyncNotice } from "./PendingInitialSyncNotice.js";
import { ProviderBadge } from "./ProviderBadge.js";
import { useSyncRunContext } from "./SyncRunProvider.js";
import { useToast } from "./ToastProvider.js";
import { ColumnResizer } from "./table/ColumnResizer.js";
import { FillerBodyCell, FillerHeaderCell, ResizableColgroup } from "./table/TableParts.js";

const REMOVED_TAB = "__removed__";
const PASTE_PROVIDER_OPTIONS = PROVIDERS.filter(
  (provider) => PROVIDER_AVAILABILITY[provider].available,
);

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
  file: AccountImportFile;
  rowNumber: number;
  values: string[];
}

type ImportMode = "sync" | "clean";

type AddTab = "single" | "batch";
type SingleSavePhase = "idle" | "validating" | "applying";

type UploadPhase = "choose" | "validating" | "result" | "invalid" | "applying";
type UploadSelectionKind = "csv" | "folder" | "zip";
type PastePhase = "edit" | "validating" | "preview" | "confirm" | "applying";

interface ApplyPlan {
  rows: AccountImportRow[];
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

function isPasteApplicable(row: AccountPasteRowResult): boolean {
  return row.action === "create" || row.action === "update";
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
                            title="编辑配置行（保存并导入时写回 CSV 并更新本地账号，不测试连接、不同步）"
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
  const [addOpen, setAddOpen] = useState(false);
  const [addTab, setAddTab] = useState<AddTab>("single");
  const [singleForm, setSingleForm] = useState<SingleAccountFieldValues>(() =>
    createEmptySingleAccountForm(),
  );
  const [singleErrors, setSingleErrors] = useState<SingleAccountFieldErrors>({});
  const [singleError, setSingleError] = useState<string | null>(null);
  const [singleNotice, setSingleNotice] = useState<string | null>(null);
  const [singlePhase, setSinglePhase] = useState<SingleSavePhase>("idle");
  const [pastePhase, setPastePhase] = useState<PastePhase>("edit");
  const [pasteEdit, setPasteEdit] = useState<AccountPasteEditContent>(() =>
    createAccountPasteEditContent(),
  );
  const [pasteCanUndo, setPasteCanUndo] = useState(false);
  const [pasteCanRedo, setPasteCanRedo] = useState(false);
  const [pasteResetKey, setPasteResetKey] = useState(0);
  const [pasteParseError, setPasteParseError] = useState<string | null>(null);
  const [pasteNotice, setPasteNotice] = useState<string | null>(null);
  const [pasteValidatedTable, setPasteValidatedTable] = useState<AccountPasteTable | null>(null);
  const [pasteValidation, setPasteValidation] = useState<AccountPasteValidation | null>(null);
  const [pasteAllowMissingCredentials, setPasteAllowMissingCredentials] = useState(false);
  const [pasteRevalidating, setPasteRevalidating] = useState(false);
  const [pasteForceSaveInfoOpen, setPasteForceSaveInfoOpen] = useState(false);
  const [pasteQuery, setPasteQuery] = useState("");
  const [pasteShowAllFields, setPasteShowAllFields] = useState(false);
  const [pasteSelectedRows, setPasteSelectedRows] = useState<Set<number>>(new Set());
  const [pasteError, setPasteError] = useState<string | null>(null);
  const [pasteConflict, setPasteConflict] = useState(false);
  const [focusRequest, setFocusRequest] = useState<{
    kind: "row" | "account";
    key: string;
    token: number;
  } | null>(null);
  const [highlightKey, setHighlightKey] = useState<string | null>(null);
  const focusHandledRef = useRef<string | null>(null);
  const addTriggerRef = useRef<HTMLButtonElement>(null);
  const forceSaveInfoRef = useRef<HTMLButtonElement>(null);
  const forceSaveInfoCloseRef = useRef<HTMLButtonElement>(null);
  const singleFieldRefs = useRef<
    Partial<Record<AccountPasteField, HTMLInputElement | HTMLSelectElement | null>>
  >({});
  const singleRunRef = useRef(0);
  const addTabRefs = useRef<Record<AddTab, HTMLButtonElement | null>>({
    single: null,
    batch: null,
  });
  const directoryValidation = useAccountDirectoryValidation();
  const directoryInputRef = useRef<HTMLInputElement>(null);
  const csvInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const zipInputRef = useRef<HTMLInputElement>(null);
  const runRef = useRef(0);
  const uploadRunRef = useRef(0);
  const pasteRunRef = useRef(0);
  const pasteHistoryRef = useRef<AccountPasteEditHistory>(createAccountPasteEditHistory());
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
        uploadRunRef.current += 1;
        setUploadOpen(false);
        setUploadPhase("choose");
        setUploadPending(null);
        setUploadValidation(null);
        setUploadError(null);
        setUploadConflict(false);
        setUploadNotice(null);
        singleRunRef.current += 1;
        setAddOpen(false);
        setAddTab("single");
        setSingleForm(createEmptySingleAccountForm());
        setSingleErrors({});
        setSingleError(null);
        setSingleNotice(null);
        setSinglePhase("idle");
        pasteRunRef.current += 1;
        setPastePhase("edit");
        pasteHistoryRef.current = createAccountPasteEditHistory();
        setPasteEdit(pasteHistoryRef.current.present);
        setPasteCanUndo(false);
        setPasteCanRedo(false);
        setPasteResetKey((value) => value + 1);
        setPasteParseError(null);
        setPasteNotice(null);
        setPasteValidatedTable(null);
        setPasteValidation(null);
        setPasteQuery("");
        setPasteShowAllFields(false);
        setPasteSelectedRows(new Set());
        setPasteError(null);
        setPasteConflict(false);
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
      pasteRunRef.current += 1;
      singleRunRef.current += 1;
    };
  }, [open, loadLatest]);

  const confirmingRemoval = removeDialogTargets.length > 0;
  const confirmingApply = applyPlan !== null;
  const confirmingClean = cleanPlan !== null;
  const confirmingAny = confirmingRemoval || confirmingApply || confirmingClean;
  const editingRow = rowEditor !== null;
  const uploadBusy = uploadPhase === "validating" || uploadPhase === "applying";
  const pasteBusy = pastePhase === "validating" || pastePhase === "applying" || pasteRevalidating;
  const singleBusy = singlePhase !== "idle";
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
    uploadBusy ||
    pasteBusy ||
    singleBusy;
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
      if (busy || confirmingAny || editingRow || uploadOpen || addOpen) return;
      void loadLatest(true);
    };
    window.addEventListener("focus", refreshOnFocus);
    document.addEventListener("visibilitychange", refreshOnFocus);
    return () => {
      window.removeEventListener("focus", refreshOnFocus);
      document.removeEventListener("visibilitychange", refreshOnFocus);
    };
  }, [open, busy, confirmingAny, editingRow, uploadOpen, addOpen, loadLatest]);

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
  const canApplyChanges = importableRows.length > 0 || removedAccounts.length > 0;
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
  const selectedImportableAll = useMemo(
    () => importableRows.filter((row) => selected.has(rowKey(row))),
    [importableRows, selected],
  );
  const selectedImportable = useMemo(
    () => visibleSelectable.filter((row) => selected.has(rowKey(row))),
    [visibleSelectable, selected],
  );
  const selectedImportableOutside = Math.max(
    0,
    selectedImportableAll.length - selectedImportable.length,
  );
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
  const selectedRemovedAll = useMemo(
    () => removedAccounts.filter((candidate) => selectedRemoved.has(candidate.accountId)),
    [removedAccounts, selectedRemoved],
  );
  const selectedRemovedCandidates = useMemo(
    () => filteredRemoved.filter((candidate) => selectedRemoved.has(candidate.accountId)),
    [filteredRemoved, selectedRemoved],
  );
  const selectedRemovedOutside = Math.max(
    0,
    selectedRemovedAll.length - selectedRemovedCandidates.length,
  );
  const allVisibleRemovedSelected =
    filteredRemoved.length > 0 &&
    filteredRemoved.every((candidate) => selectedRemoved.has(candidate.accountId));
  const someVisibleRemovedSelected = filteredRemoved.some((candidate) =>
    selectedRemoved.has(candidate.accountId),
  );
  const hasFilter = query.trim() !== "";

  const pasteNonEmptyRowCount = useMemo(() => pasteTableRowCount(pasteEdit.rows), [pasteEdit.rows]);
  const pasteVisibleFields = useMemo(
    () =>
      accountPasteVisibleFields({
        providerDefault: pasteEdit.providerDefault,
        rows: pasteEdit.rows,
        showAllFields: pasteShowAllFields,
      }),
    [pasteEdit.providerDefault, pasteEdit.rows, pasteShowAllFields],
  );
  const pasteRowsInValidation = useMemo(() => pasteValidation?.rows ?? [], [pasteValidation]);
  const filteredPasteRows = useMemo(() => {
    const needle = pasteQuery.trim().toLowerCase();
    if (!needle) return pasteRowsInValidation;
    return pasteRowsInValidation.filter((row) =>
      [
        String(row.row),
        row.provider ?? "",
        row.provider ? PROVIDER_LABELS[row.provider] : "",
        row.account,
        row.label,
        accountPasteActionLabel(row.action),
        row.targetFile ?? "",
        row.message ?? "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(needle),
    );
  }, [pasteQuery, pasteRowsInValidation]);
  const pasteVisibleSelectable = useMemo(
    () => filteredPasteRows.filter(isPasteApplicable),
    [filteredPasteRows],
  );
  const pasteSelectableRows = useMemo(
    () => pasteRowsInValidation.filter(isPasteApplicable),
    [pasteRowsInValidation],
  );
  const pasteSelectedInScope = useMemo(
    () => pasteVisibleSelectable.filter((row) => pasteSelectedRows.has(row.row)),
    [pasteSelectedRows, pasteVisibleSelectable],
  );
  const pasteSelectedAll = useMemo(
    () => pasteSelectableRows.filter((row) => pasteSelectedRows.has(row.row)),
    [pasteSelectableRows, pasteSelectedRows],
  );
  const pasteSelectedOutside = Math.max(0, pasteSelectedAll.length - pasteSelectedInScope.length);
  const allVisiblePasteSelected =
    pasteVisibleSelectable.length > 0 &&
    pasteVisibleSelectable.every((row) => pasteSelectedRows.has(row.row));
  const someVisiblePasteSelected = pasteVisibleSelectable.some((row) =>
    pasteSelectedRows.has(row.row),
  );
  const pasteConfirmTargets = useMemo(() => {
    if (!pasteValidation) return [];
    const files = new Set(
      pasteSelectedInScope
        .map((row) => row.targetFile)
        .filter((file): file is string => Boolean(file)),
    );
    return pasteValidation.targets.filter((target) => files.has(target.file));
  }, [pasteSelectedInScope, pasteValidation]);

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
      file,
      rowNumber: item.rowNumber,
      values: file.preview.columns.map((_, index) =>
        masked.has(index) ? "" : (item.values[index] ?? ""),
      ),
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
      const result = await updateAccountImportRow({
        file: editor.file.name,
        fileHash: editor.file.fileHash,
        row: editor.rowNumber,
        values: editor.values,
      });
      const saved = result.saved;
      setRowEditor(null);
      setData(result.list);
      setActiveFile(saved.file);
      setFocusRequest({
        kind: "row",
        key: `${saved.file}#${saved.row}`,
        token: Date.now(),
      });
      if (saved.action === "created") {
        setPostImportSyncNotice(true);
        setQuickSyncError(null);
      }
      onImported();
      if (saved.action === "created") {
        notify(
          "ok",
          "已保存并导入",
          "已写入 CSV 并创建本地账号；尚未测试或同步域名，需要时请在账号页处理。",
        );
      } else if (saved.action === "updated") {
        notify(
          "ok",
          "已保存并导入",
          "已写入 CSV 并更新本地账号；尚未测试或同步域名，需要时请在账号页处理。",
        );
      } else {
        notify("ok", "已保存", "已写入 CSV，配置与本地账号一致，无需更新。");
      }
      await loadLatest(true);
    } catch (caught) {
      setRowError(errorMessage(caught));
    } finally {
      setRowSaving(false);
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
    if (targets.length === 0 || removeBusy || applyBusy || cleanBusy) return;
    setRemoveDialogTargets(targets);
  }

  function openApplyDialog() {
    if (applyBusy || cleanBusy || removeBusy) return;
    if (selectedImportable.length === 0) return;
    setApplyError(null);
    setApplyPlan({ rows: selectedImportable });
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
      setApplyBusy(false);
      setApplyPlan(null);
      clearImportedSelection(outcome.importedKeys);
      if (outcome.imported > 0) onImported();
      await loadLatest(true);
      if (outcome.created > 0) {
        setPostImportSyncNotice(true);
        setQuickSyncError(null);
      }
      const importedSummary =
        outcome.imported > 0
          ? `已导入 ${outcome.imported} 个账号（新建 ${outcome.created}、更新 ${outcome.updated}）`
          : "";
      if (outcome.configChanged) {
        const detail = [
          outcome.imported > 0 ? importedSummary : null,
          outcome.failed > 0 ? `${outcome.failed} 个导入失败` : null,
          "已重新读取最新配置，请确认剩余行后重新应用。",
        ]
          .filter(Boolean)
          .join("；");
        notify("info", "配置文件已更新", detail);
        return;
      }
      if (outcome.failed > 0) {
        notify(
          "bad",
          outcome.imported > 0
            ? `已导入 ${outcome.imported} 个账号，${outcome.failed} 个导入失败`
            : `导入失败：${outcome.failed} 个账号`,
          "失败项已保留，可点击行内“重试”。",
        );
        return;
      }
      if (outcome.imported > 0) {
        notify(
          "ok",
          "已应用所选配置行",
          `${importedSummary}。${outcome.created > 0 ? "导入账号尚未测试或同步。" : ""}`,
        );
      }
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
      const detail = `目标：${targetSummary}${backupSummary}。尚未应用到本地账号，请继续在文件配置行勾选并点击“应用所选”，或切换到“全新导入”。`;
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
                  CSV，不会修改或清空本地账号；确认后仍需在文件配置行勾选并点击“应用所选”，或切换到“全新导入”才会更新本地账号。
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

  function clearPastePreviewState() {
    setPasteValidation(null);
    setPasteValidatedTable(null);
    setPasteSelectedRows(new Set());
    setPasteAllowMissingCredentials(false);
    setPasteRevalidating(false);
    setPasteForceSaveInfoOpen(false);
    setPasteQuery("");
    setPasteError(null);
    setPasteConflict(false);
  }

  function resetPasteState(providerDefault = "") {
    pasteRunRef.current += 1;
    pasteHistoryRef.current = createAccountPasteEditHistory(providerDefault);
    setPastePhase("edit");
    setPasteEdit(pasteHistoryRef.current.present);
    setPasteCanUndo(false);
    setPasteCanRedo(false);
    setPasteResetKey((value) => value + 1);
    setPasteParseError(null);
    setPasteNotice(null);
    setPasteValidatedTable(null);
    setPasteValidation(null);
    setPasteAllowMissingCredentials(false);
    setPasteRevalidating(false);
    setPasteForceSaveInfoOpen(false);
    setPasteQuery("");
    setPasteShowAllFields(false);
    setPasteSelectedRows(new Set());
    setPasteError(null);
    setPasteConflict(false);
  }

  function resetSingleAddState(providerDefault = "") {
    singleRunRef.current += 1;
    setSingleForm(createEmptySingleAccountForm(providerDefault));
    setSingleErrors({});
    setSingleError(null);
    setSingleNotice(null);
    setSinglePhase("idle");
  }

  function openAddView() {
    if (busy || addOpen || uploadOpen || !activeFileData) return;
    const providerDefault = activeFileData.provider ?? "";
    resetPasteState(providerDefault);
    resetSingleAddState(providerDefault);
    setAddTab("single");
    setAddOpen(true);
  }

  function closeAddView() {
    if (pasteBusy || singleBusy) return;
    resetPasteState();
    resetSingleAddState();
    setAddTab("single");
    setAddOpen(false);
    window.setTimeout(() => addTriggerRef.current?.focus(), 0);
  }

  function switchAddTab(tab: AddTab) {
    if (pasteBusy || singleBusy || addTab === tab) return;
    setAddTab(tab);
  }

  function handleAddTabKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>, tab: AddTab) {
    if (event.key === "Escape") return;
    const keys = ["ArrowLeft", "ArrowRight", "Home", "End"];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const order: AddTab[] = ["single", "batch"];
    let next: AddTab = tab;
    if (event.key === "ArrowLeft")
      next = order[(order.indexOf(tab) + order.length - 1) % order.length] ?? tab;
    else if (event.key === "ArrowRight")
      next = order[(order.indexOf(tab) + 1) % order.length] ?? tab;
    else if (event.key === "Home") next = order[0] ?? tab;
    else if (event.key === "End") next = order[order.length - 1] ?? tab;
    if (pasteBusy || singleBusy) return;
    setAddTab(next);
    addTabRefs.current[next]?.focus();
  }

  function updateSingleField(field: AccountPasteField, value: string) {
    setSingleForm((current) => ({ ...current, [field]: value }));
    if (field === "provider") {
      setSingleErrors({});
      setSingleNotice(null);
    } else if (singleErrors[field]) {
      setSingleErrors((current) => {
        const next = { ...current };
        delete next[field];
        return next;
      });
    }
    if (singleError) setSingleError(null);
    if (singleNotice) setSingleNotice(null);
  }

  function focusSingleField(field: AccountPasteField) {
    singleFieldRefs.current[field]?.focus();
  }

  async function submitSingleAccount() {
    if (singleBusy) return;
    const errors = validateSingleAccountForm(singleForm);
    setSingleErrors(errors);
    setSingleNotice(null);
    const order: AccountPasteField[] = [
      "provider",
      "account",
      "label",
      ...singleAccountExtraFields(singleForm.provider).map((item) => item.field),
    ];
    const firstError = order.find((field) => Boolean(errors[field]));
    if (firstError) {
      setSingleError(null);
      focusSingleField(firstError);
      return;
    }
    const built = buildSingleAccountTable(singleForm);
    if (!built.ok) {
      setSingleError(built.error);
      return;
    }
    setSingleError(null);
    const runId = ++singleRunRef.current;
    setSinglePhase("validating");
    try {
      const validation = await validateAccountPaste({ table: built.table });
      if (singleRunRef.current !== runId) return;
      const row = validation.rows[0];
      if (!row) {
        setSingleError(validation.errors.join("；") || "校验未返回结果，请检查后重试。");
        setSinglePhase("idle");
        return;
      }
      if (validation.errors.length > 0 || row.action === "invalid" || row.action === "deduped") {
        setSingleError(
          row.message || validation.errors.join("；") || "配置校验失败，请检查后重试。",
        );
        setSinglePhase("idle");
        return;
      }
      if (row.action === "unchanged") {
        setSingleNotice(row.message ?? "配置与本地账号一致，无需应用。");
        setSinglePhase("idle");
        return;
      }
      const target = validation.targets.find((item) => item.file === row.targetFile);
      if (!target) {
        setSingleError("目标文件信息不完整，请稍后重试。");
        setSinglePhase("idle");
        return;
      }
      setSinglePhase("applying");
      const result = await applyAccountPaste({
        table: built.table,
        selectedRows: [row.row],
        expectedTargets: [{ file: target.file, fileHash: target.fileHash }],
      });
      if (singleRunRef.current !== runId) return;
      setData(result.list);
      setActiveFile(target.file);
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
      setError(null);
      setPostImportSyncNotice(result.applied.created > 0);
      setQuickSyncError(null);
      const created = result.applied.created;
      const updated = result.applied.updated;
      const appliedFile = result.applied.files[0];
      const title = created > 0 ? "已新增账号" : "已更新账号";
      const backupText = appliedFile?.backupFile
        ? `（备份 ${appliedFile.backupFile}）`
        : "（新建）";
      const detail = `目标：${appliedFile?.targetFile ?? target.file}${backupText}。已写回配置 CSV 并更新本地 live 账号（新建 ${created}、更新 ${updated}）；尚未测试或同步域名。`;
      resetPasteState();
      resetSingleAddState();
      setAddTab("single");
      setAddOpen(false);
      setUploadNotice({ title, message: detail });
      notify("ok", title, detail);
      onImported();
    } catch (caught) {
      if (singleRunRef.current !== runId) return;
      if (caught instanceof ApiError && caught.code === "CONFIG_CHANGED") {
        setSingleError("配置已变化，未写入任何文件；请检查后再次点击“保存并导入”。");
      } else {
        setSingleError(errorMessage(caught));
      }
      setSinglePhase("idle");
    }
  }

  function commitPasteContent(
    next: AccountPasteEditContent,
    options: { coalesceKey?: string | null; notice?: string | null } = {},
  ) {
    const previous = pasteHistoryRef.current;
    const committed = commitAccountPasteEdit(previous, next, {
      coalesceKey: options.coalesceKey ?? null,
    });
    if (committed === previous) return;
    pasteHistoryRef.current = committed;
    setPasteEdit(committed.present);
    setPasteCanUndo(accountPasteHistoryCanUndo(committed));
    setPasteCanRedo(accountPasteHistoryCanRedo(committed));
    setPasteParseError(null);
    setPasteNotice(options.notice ?? null);
    if (pasteValidation || pasteValidatedTable) clearPastePreviewState();
  }

  const stepPasteHistory = useCallback(
    (direction: "undo" | "redo") => {
      if (pasteBusy || pastePhase !== "edit") return;
      const previous = pasteHistoryRef.current;
      const next =
        direction === "undo" ? undoAccountPasteEdit(previous) : redoAccountPasteEdit(previous);
      if (next === previous) return;
      pasteHistoryRef.current = next;
      setPasteEdit(next.present);
      setPasteCanUndo(accountPasteHistoryCanUndo(next));
      setPasteCanRedo(accountPasteHistoryCanRedo(next));
      setPasteResetKey((value) => value + 1);
      setPasteParseError(null);
      setPasteNotice(null);
      setPasteValidatedTable(null);
      setPasteValidation(null);
      setPasteAllowMissingCredentials(false);
      setPasteRevalidating(false);
      setPasteForceSaveInfoOpen(false);
      setPasteSelectedRows(new Set());
      setPasteQuery("");
      setPasteError(null);
      setPasteConflict(false);
    },
    [pasteBusy, pastePhase],
  );

  useEffect(() => {
    if (!pasteForceSaveInfoOpen) return;
    forceSaveInfoCloseRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      setPasteForceSaveInfoOpen(false);
      forceSaveInfoRef.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [pasteForceSaveInfoOpen]);

  useEffect(() => {
    if (!open || !addOpen || addTab !== "batch" || pastePhase !== "edit" || pasteBusy) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.altKey) return;
      if (!(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (key === "z" && !event.shiftKey) {
        event.preventDefault();
        stepPasteHistory("undo");
      } else if ((key === "z" && event.shiftKey) || (key === "y" && !event.shiftKey)) {
        event.preventDefault();
        stepPasteHistory("redo");
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, addOpen, addTab, pastePhase, pasteBusy, stepPasteHistory]);

  function handlePasteProviderDefaultChange(value: string) {
    if (pasteBusy) return;
    const present = pasteHistoryRef.current.present;
    commitPasteContent({ ...present, providerDefault: value });
  }

  function handleTogglePasteShowAllFields() {
    if (pasteBusy) return;
    setPasteShowAllFields((value) => !value);
  }

  function handlePasteRowsChange(rows: string[][], meta: AccountPasteGridChangeMeta) {
    if (pasteBusy) return;
    const present = pasteHistoryRef.current.present;
    if (meta.source === "paste") {
      commitPasteContent({ ...present, rows }, { coalesceKey: null, notice: meta.notice ?? null });
      return;
    }
    let diffCount = 0;
    let diffKey: string | null = null;
    if (present.rows.length === rows.length) {
      outer: for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
        const beforeRow = present.rows[rowIndex] ?? [];
        const afterRow = rows[rowIndex] ?? [];
        if (beforeRow.length !== afterRow.length) {
          diffCount = 2;
          break;
        }
        for (let columnIndex = 0; columnIndex < afterRow.length; columnIndex += 1) {
          if ((beforeRow[columnIndex] ?? "") !== (afterRow[columnIndex] ?? "")) {
            diffCount += 1;
            if (diffCount > 1) break outer;
            diffKey = `grid:${rowIndex}:${columnIndex}`;
          }
        }
      }
    }
    commitPasteContent({ ...present, rows }, { coalesceKey: diffCount === 1 ? diffKey : null });
  }

  function handlePastePasteError(message: string) {
    if (pasteBusy) return;
    setPasteParseError(message);
    setPasteNotice(null);
  }

  function handlePasteClearGrid() {
    if (pasteBusy) return;
    const present = pasteHistoryRef.current.present;
    commitPasteContent(
      { ...present, rows: createEmptyPasteGridRows() },
      { coalesceKey: null, notice: null },
    );
    setPasteResetKey((value) => value + 1);
    setPasteParseError(null);
    setPasteNotice(null);
    clearPastePreviewState();
    setPastePhase("edit");
  }

  function handlePasteBackToEdit() {
    if (pasteBusy) return;
    setPastePhase("edit");
    setPasteAllowMissingCredentials(false);
    setPasteRevalidating(false);
    setPasteForceSaveInfoOpen(false);
    setPasteError(null);
    setPasteConflict(false);
  }

  async function handleValidatePaste() {
    if (pasteBusy || pasteNonEmptyRowCount === 0) return;
    setPasteForceSaveInfoOpen(false);
    const built = buildPastedAccountTable({
      providerDefault: pasteEdit.providerDefault,
      rows: pasteEdit.rows,
    });
    if (!built.ok) {
      setPasteParseError(built.error);
      setPasteNotice(null);
      setPastePhase("edit");
      return;
    }
    const wasPreview = pastePhase === "preview" && pasteValidation !== null;
    const runId = ++pasteRunRef.current;
    setPastePhase("validating");
    setPasteError(null);
    setPasteConflict(false);
    try {
      const result = await validateAccountPaste({
        table: built.table,
        ...(pasteAllowMissingCredentials ? { allowMissingCredentials: true } : {}),
      });
      if (pasteRunRef.current !== runId) return;
      setPasteValidatedTable(built.table);
      setPasteValidation(result);
      setPasteSelectedRows(new Set(result.rows.filter(isPasteApplicable).map((row) => row.row)));
      setPasteQuery("");
      setPastePhase("preview");
    } catch (caught) {
      if (pasteRunRef.current !== runId) return;
      setPasteError(errorMessage(caught));
      setPastePhase(wasPreview ? "preview" : "edit");
    }
  }

  async function handleTogglePasteAllowMissingCredentials(next: boolean) {
    if (pasteBusy || pastePhase !== "preview" || !pasteValidation) return;
    const previous = pasteAllowMissingCredentials;
    if (next === previous) return;
    const built = buildPastedAccountTable({
      providerDefault: pasteEdit.providerDefault,
      rows: pasteEdit.rows,
    });
    if (!built.ok) {
      setPasteError(built.error);
      setPasteNotice(null);
      return;
    }
    const runId = ++pasteRunRef.current;
    setPasteAllowMissingCredentials(next);
    setPasteRevalidating(true);
    setPasteError(null);
    setPasteConflict(false);
    try {
      const result = await validateAccountPaste({
        table: built.table,
        ...(next ? { allowMissingCredentials: true } : {}),
      });
      if (pasteRunRef.current !== runId) return;
      setPasteValidatedTable(built.table);
      setPasteValidation(result);
      setPasteSelectedRows(new Set(result.rows.filter(isPasteApplicable).map((row) => row.row)));
      setPasteQuery("");
    } catch (caught) {
      if (pasteRunRef.current !== runId) return;
      setPasteAllowMissingCredentials(previous);
      setPasteError(errorMessage(caught));
    } finally {
      if (pasteRunRef.current === runId) setPasteRevalidating(false);
    }
  }

  function togglePasteRow(row: AccountPasteRowResult) {
    if (!isPasteApplicable(row) || pasteBusy) return;
    setPasteSelectedRows((current) => {
      const next = new Set(current);
      if (next.has(row.row)) next.delete(row.row);
      else next.add(row.row);
      return next;
    });
  }

  function toggleVisiblePasteRows() {
    if (pasteBusy) return;
    setPasteSelectedRows((current) => {
      const next = new Set(current);
      if (allVisiblePasteSelected) {
        for (const row of pasteVisibleSelectable) next.delete(row.row);
      } else {
        for (const row of pasteVisibleSelectable) next.add(row.row);
      }
      return next;
    });
  }

  function clearPasteSelection() {
    if (pasteBusy) return;
    setPasteSelectedRows(new Set());
  }

  function openPasteConfirm() {
    if (pasteBusy || pasteSelectedInScope.length === 0) return;
    setPasteForceSaveInfoOpen(false);
    setPasteError(null);
    setPasteConflict(false);
    setPastePhase("confirm");
  }

  async function confirmPasteApply() {
    if (pastePhase !== "confirm" || !pasteValidation || pasteSelectedInScope.length === 0) return;
    const table = pasteValidatedTable;
    if (!table) {
      setPasteError("校验表格已失效，请返回编辑并重新校验后再应用。");
      setPastePhase("preview");
      return;
    }
    const selected = pasteSelectedInScope;
    const selectedRows = selected.map((row) => row.row);
    const files = new Set(
      selected.map((row) => row.targetFile).filter((file): file is string => Boolean(file)),
    );
    const expectedTargets = pasteValidation.targets
      .filter((target) => files.has(target.file))
      .map((target) => ({ file: target.file, fileHash: target.fileHash }));
    if (expectedTargets.length !== files.size || expectedTargets.length === 0) {
      setPasteError("目标文件信息不完整，请重新校验后再应用。");
      setPastePhase("preview");
      return;
    }
    const runId = ++pasteRunRef.current;
    setPastePhase("applying");
    setPasteError(null);
    setPasteConflict(false);
    try {
      const result = await applyAccountPaste({
        table,
        selectedRows,
        expectedTargets,
        ...(pasteAllowMissingCredentials ? { allowMissingCredentials: true } : {}),
      });
      if (pasteRunRef.current !== runId) return;
      const firstTarget = result.applied.files[0]?.targetFile ?? "";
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
      setError(null);
      setPostImportSyncNotice(result.applied.created > 0);
      setQuickSyncError(null);
      resetPasteState();
      resetSingleAddState();
      setAddTab("single");
      setAddOpen(false);
      const fileSummary = result.applied.files
        .map(
          (file) =>
            `${file.targetFile}${file.backupFile ? `（备份 ${file.backupFile}）` : "（新建）"}`,
        )
        .join("、");
      const title = `已应用粘贴导入：新建 ${result.applied.created} 个、更新 ${result.applied.updated} 个`;
      const detail = `目标：${fileSummary}。已合并写回配置 CSV 并更新本地 live 账号；导入后的账号尚未测试或同步域名。`;
      setUploadNotice({ title, message: detail });
      notify("ok", title, detail);
      onImported();
    } catch (caught) {
      if (pasteRunRef.current !== runId) return;
      const message = errorMessage(caught);
      if (caught instanceof ApiError && caught.code === "CONFIG_CHANGED") {
        setPasteConflict(true);
        setPasteError(message);
        setPastePhase("preview");
        return;
      }
      setPasteError(message);
      setPastePhase("preview");
    }
  }

  function renderAddTabs() {
    const tabsBusy = pasteBusy || singleBusy;
    return (
      <div className="import-tabs account-add-tabs" role="tablist" aria-label="新增账号配置方式">
        {(["single", "batch"] as const).map((tab) => {
          const selected = addTab === tab;
          return (
            <button
              key={tab}
              ref={(element) => {
                addTabRefs.current[tab] = element;
              }}
              id={`account-add-tab-${tab}`}
              className="import-tab"
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`account-add-panel-${tab}`}
              tabIndex={selected ? 0 : -1}
              disabled={tabsBusy}
              onClick={() => switchAddTab(tab)}
              onKeyDown={(event) => handleAddTabKeyDown(event, tab)}
            >
              <Icon name={tab === "single" ? "plus" : "table"} size={14} />
              <span className="import-tab-name">
                {tab === "single" ? "单个账号添加" : "批量模式"}
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  function renderSingleAddView() {
    const extraFields = singleAccountExtraFields(singleForm.provider);
    const requiredMark = (
      <span className="account-add-required" aria-hidden="true">
        {" "}
        *
      </span>
    );
    const optionalMark = <span className="account-add-optional">（可选）</span>;
    const describedBy = (field: AccountPasteField, helpId: string) =>
      singleErrors[field] ? `${helpId} account-add-${field}-error` : helpId;
    return (
      <div
        className="account-paste-view account-single-add-view"
        role="tabpanel"
        id="account-add-panel-single"
        aria-labelledby="account-add-tab-single"
      >
        <div className="form-stack">
          <div className="form-grid">
            <div className="field">
              <label htmlFor="account-add-provider">注册商{requiredMark}</label>
              <select
                id="account-add-provider"
                className="select"
                value={singleForm.provider}
                disabled={singleBusy}
                aria-required="true"
                aria-invalid={singleErrors.provider ? "true" : undefined}
                aria-describedby={describedBy("provider", "account-add-provider-help")}
                ref={(element) => {
                  singleFieldRefs.current.provider = element;
                }}
                onChange={(event) => updateSingleField("provider", event.target.value)}
              >
                <option value="">请选择注册商</option>
                {SINGLE_ACCOUNT_PROVIDERS.map((provider) => (
                  <option key={provider} value={provider}>
                    {PROVIDER_LABELS[provider]}
                  </option>
                ))}
              </select>
              <span className="field-help" id="account-add-provider-help">
                只列出当前支持导入的注册商；保存时会自动匹配已有配置 CSV 或按规范文件名新建。
              </span>
              {singleErrors.provider ? (
                <p className="field-error" id="account-add-provider-error" role="alert">
                  {singleErrors.provider}
                </p>
              ) : null}
            </div>
            <div className="field">
              <label htmlFor="account-add-account">账号{requiredMark}</label>
              <input
                id="account-add-account"
                type="text"
                value={singleForm.account}
                disabled={singleBusy}
                autoComplete="off"
                spellCheck={false}
                placeholder="例如 alice@example.com 或账号标识"
                aria-required="true"
                aria-invalid={singleErrors.account ? "true" : undefined}
                aria-describedby={describedBy("account", "account-add-account-help")}
                ref={(element) => {
                  singleFieldRefs.current.account = element;
                }}
                onChange={(event) => updateSingleField("account", event.target.value)}
              />
              <span className="field-help" id="account-add-account-help">
                登录名或账号标识（account）；与注册商共同确定唯一账号，修改账号会视为新账号。
                OpenProvider 同时作为用户名。
              </span>
              {singleErrors.account ? (
                <p className="field-error" id="account-add-account-error" role="alert">
                  {singleErrors.account}
                </p>
              ) : null}
            </div>
            <div className="field">
              <label htmlFor="account-add-label">显示名{optionalMark}</label>
              <input
                id="account-add-label"
                type="text"
                value={singleForm.label}
                disabled={singleBusy}
                autoComplete="off"
                placeholder="例如 主账号"
                aria-invalid={singleErrors.label ? "true" : undefined}
                aria-describedby={describedBy("label", "account-add-label-help")}
                ref={(element) => {
                  singleFieldRefs.current.label = element;
                }}
                onChange={(event) => updateSingleField("label", event.target.value)}
              />
              <span className="field-help" id="account-add-label-help">
                显示名（label），最多 80
                个字符；可省略，省略时已有账号保留原显示名，新账号默认使用账号。
              </span>
              {singleErrors.label ? (
                <p className="field-error" id="account-add-label-error" role="alert">
                  {singleErrors.label}
                </p>
              ) : null}
            </div>
            {extraFields.map((spec) => {
              const field = spec.field;
              const error = singleErrors[field];
              const helpId = `account-add-${field}-help`;
              const mark =
                spec.requirement === "required" ? (
                  requiredMark
                ) : spec.requirement === "one-of" ? (
                  <span className="account-add-optional">（二选一）</span>
                ) : (
                  optionalMark
                );
              return (
                <div className="field" key={field}>
                  <label htmlFor={`account-add-${field}`}>
                    {spec.label}
                    {mark}
                  </label>
                  <input
                    id={`account-add-${field}`}
                    type={spec.password ? "password" : "text"}
                    value={singleForm[field]}
                    disabled={singleBusy}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder={spec.placeholder}
                    aria-required={spec.requirement === "required" ? "true" : undefined}
                    aria-invalid={error ? "true" : undefined}
                    aria-describedby={describedBy(field, helpId)}
                    ref={(element) => {
                      singleFieldRefs.current[field] = element;
                    }}
                    onChange={(event) => updateSingleField(field, event.target.value)}
                  />
                  <span className="field-help" id={helpId}>
                    {spec.help}
                  </span>
                  {error ? (
                    <p className="field-error" id={`account-add-${field}-error`} role="alert">
                      {error}
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>
          {singleError ? (
            <div className="inline-error" role="alert">
              <Icon name="alert" size={15} />
              <span>{singleError}</span>
            </div>
          ) : null}
          {singleNotice ? (
            <div className="account-paste-feedback" role="status">
              <Icon name="info" size={14} />
              <span>{singleNotice}</span>
            </div>
          ) : null}
          <p className="field-help">
            凭据字段使用密码输入且不回显；保存并导入会写回配置目录 CSV 并立即更新本地 live
            账号（凭据同时加密保存到本地）；覆盖已有 CSV 前自动备份，写文件或数据库失败整体回滚。
          </p>
        </div>
      </div>
    );
  }

  function renderSingleAddFooter() {
    const phaseLabel =
      singlePhase === "validating"
        ? "正在校验账号配置…"
        : singlePhase === "applying"
          ? "正在写回 CSV 并更新本地账号…"
          : "保存并导入会写回配置 CSV 并立即更新本地 live 账号，不测试连接、不同步域名；已有文件覆盖前自动备份。";
    const submitLabel =
      singlePhase === "validating"
        ? "正在校验…"
        : singlePhase === "applying"
          ? "保存并导入中…"
          : "保存并导入";
    return (
      <div className="import-footer">
        <span className="field-help" style={{ marginRight: "auto" }}>
          {phaseLabel}
        </span>
        <button
          className="btn btn-ghost"
          type="button"
          disabled={singleBusy}
          onClick={closeAddView}
        >
          取消
        </button>
        <button
          className="btn btn-primary"
          type="button"
          disabled={singleBusy}
          title="按当前注册商写回配置 CSV 并立即更新本地账号（不测试连接、不同步域名）"
          onClick={() => void submitSingleAccount()}
        >
          {submitLabel}
        </button>
      </div>
    );
  }

  function renderPasteView() {
    if (pastePhase === "confirm" || pastePhase === "applying") {
      const createCount = pasteSelectedInScope.filter((row) => row.action === "create").length;
      const updateCount = pasteSelectedInScope.filter((row) => row.action === "update").length;
      const missingCredentialCount = countMissingCredentialRows(pasteSelectedInScope);
      return (
        <div className="remove-confirm-view">
          <div className="remove-body">
            <div className="alert alert-info">
              <Icon name="info" size={16} />
              <div>
                <strong>将应用粘贴导入所选（{pasteSelectedInScope.length} 行）</strong>
                ：新建 {createCount} 个、更新 {updateCount}{" "}
                个。仅当前搜索内已勾选行会被写入；覆盖已有 CSV 前自动生成同目录按日期命名的 .bak
                备份；新建目标文件不备份。
                {missingCredentialCount > 0 ? (
                  <>
                    <br />
                    <strong>其中 {missingCredentialCount} 行缺少凭据</strong>
                    ：将仅写入配置 CSV
                    并创建未配置凭据的本地账号，补齐凭据前不能测试连接、同步或执行其他外部操作。
                  </>
                ) : null}
              </div>
            </div>
            <section className="import-apply-section" aria-label="将写入的目标文件">
              <h3 className="import-apply-title">
                将写入的目标文件（{pasteConfirmTargets.length}）
              </h3>
              <ul className="remove-account-list">
                {pasteConfirmTargets.map((target) => {
                  const selectedCount = pasteSelectedInScope.filter(
                    (row) => row.targetFile === target.file,
                  ).length;
                  return (
                    <li key={target.file} className="remove-account-item">
                      <div className="remove-account-main">
                        <strong title={target.file}>{target.file}</strong>
                        <span className="remove-account-meta">
                          <ProviderBadge provider={target.provider} />
                          <span>
                            {target.exists
                              ? `覆盖已有文件 · 备份 ${target.backupFile ?? "未确定"}`
                              : "新建文件 · 无需备份"}
                          </span>
                        </span>
                      </div>
                      <span className="remove-account-count">{selectedCount} 行</span>
                    </li>
                  );
                })}
              </ul>
            </section>
            <section className="import-apply-section" aria-label="将应用的行">
              <h3 className="import-apply-title">将应用的行（{pasteSelectedInScope.length}）</h3>
              <ul className="remove-account-list">
                {pasteSelectedInScope.map((row) => (
                  <li key={row.row} className="remove-account-item">
                    <div className="remove-account-main">
                      <strong title={row.label}>{row.label || row.account || "未命名"}</strong>
                      <span className="remove-account-meta">
                        {row.provider ? <ProviderBadge provider={row.provider} /> : null}
                        <span>{accountPasteActionLabel(row.action)}</span>
                        <span>
                          第 {row.row} 行 · {row.targetFile}
                        </span>
                      </span>
                    </div>
                    <span className="remove-account-count">
                      {row.missingCredentials
                        ? "新建 · 待补凭据"
                        : row.action === "create"
                          ? "新建"
                          : "更新"}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
            <p className="field-help">
              确认后一次性合并写回配置 CSV 并在单个数据库事务中更新本地 live
              账号；更新只覆盖明确填写的非空字段，未提供字段保留本地值，并保留账号
              ID、域名缓存与上次同步时间，凭据变化时状态重置为未检查；仅资料/显示名变化保留连接状态。配置变化返回
              409 且不写入；写文件或数据库失败整体回滚。不展示凭据值；不测试连接、不同步域名。
            </p>
            {pasteError ? (
              <div className="inline-error" role="alert">
                <Icon name="alert" size={15} />
                <span>{pasteError}</span>
              </div>
            ) : null}
          </div>
        </div>
      );
    }
    if (pastePhase === "validating") {
      return (
        <div
          className="account-paste-view"
          role="tabpanel"
          id="account-add-panel-batch"
          aria-labelledby="account-add-tab-batch"
        >
          <div className="import-loading">
            <Icon name="loader" size={15} className="spin" /> 正在校验粘贴表，请稍候…
          </div>
        </div>
      );
    }
    if (pastePhase === "preview" && pasteValidation) {
      const validation = pasteValidation;
      const missingCredentialCount = countMissingCredentialRows(validation.rows);
      return (
        <div
          className="account-paste-view"
          role="tabpanel"
          id="account-add-panel-batch"
          aria-labelledby="account-add-tab-batch"
        >
          <div className="import-summary">
            <span>总行数 {validation.rows.length}</span>
            <span>{validation.summary.create} 个新建</span>
            <span>{validation.summary.update} 个更新</span>
            {missingCredentialCount > 0 ? <span>{missingCredentialCount} 个待补凭据</span> : null}
            {validation.summary.unchanged > 0 ? (
              <span>{validation.summary.unchanged} 个未变化</span>
            ) : null}
            {validation.summary.deduped > 0 ? (
              <span>{validation.summary.deduped} 个已去重</span>
            ) : null}
            {validation.summary.invalid > 0 ? (
              <span>{validation.summary.invalid} 个已跳过</span>
            ) : null}
            {validation.targets.length > 0 ? (
              <span>{validation.targets.length} 个目标文件</span>
            ) : null}
          </div>
          {validation.targets.length > 0 ? (
            <section className="account-paste-targets" aria-label="目标文件与备份">
              {validation.targets.map((target) => {
                const label = `${target.file}：${
                  target.exists
                    ? `覆盖（备份 ${target.backupFile ?? "未确定"}）`
                    : "新建（无需备份）"
                } · 待应用 ${target.pendingRows} 行`;
                return (
                  <span key={target.file} className="import-cell-text" title={label}>
                    {label}
                  </span>
                );
              })}
            </section>
          ) : null}
          {validation.errors.length > 0 ? (
            <div className="alert alert-warning" role="alert">
              <Icon name="alert" size={16} />
              <div>
                <strong>批次提示</strong>：{validation.errors.join("；")}
              </div>
            </div>
          ) : null}
          {pasteConflict ? (
            <div className="alert alert-warning" role="alert">
              <Icon name="alert" size={16} />
              <div>
                <strong>配置已变化，未写入任何文件</strong>：
                {pasteError ?? "目标文件或配置已变化，请点击“重新校验”后再应用。"}
              </div>
            </div>
          ) : pasteError ? (
            <div className="inline-error" role="alert">
              <Icon name="alert" size={15} />
              <span>{pasteError}</span>
            </div>
          ) : null}
          <div className="import-toolbar">
            <label className="search-field import-search">
              <span className="sr-only">搜索粘贴校验结果</span>
              <Icon name="search" size={15} />
              <input
                type="search"
                placeholder="搜索账号、显示名、注册商、结果或说明"
                value={pasteQuery}
                disabled={pasteBusy}
                onChange={(event) => setPasteQuery(event.target.value)}
              />
              {pasteQuery ? (
                <button
                  className="search-clear"
                  type="button"
                  aria-label="清除搜索"
                  onClick={() => setPasteQuery("")}
                >
                  <Icon name="x" size={14} />
                </button>
              ) : null}
            </label>
            {pasteQuery.trim() !== "" ? (
              <button
                className="btn btn-secondary btn-sm"
                type="button"
                onClick={() => setPasteQuery("")}
              >
                <Icon name="x" size={12} /> 清除筛选
              </button>
            ) : null}
          </div>
          {filteredPasteRows.length === 0 ? (
            <div className="import-empty">
              <p>
                {validation.rows.length === 0 ? "没有可预览的校验结果。" : "没有匹配的校验结果。"}
              </p>
              {pasteQuery.trim() !== "" ? (
                <button
                  className="btn btn-secondary btn-sm"
                  type="button"
                  onClick={() => setPasteQuery("")}
                >
                  清除筛选
                </button>
              ) : null}
            </div>
          ) : (
            <AccountPastePreviewTable
              rows={filteredPasteRows}
              selected={pasteSelectedRows}
              busy={pasteBusy}
              allVisibleSelected={allVisiblePasteSelected}
              someVisibleSelected={someVisiblePasteSelected}
              onToggleVisible={toggleVisiblePasteRows}
              onToggleRow={togglePasteRow}
            />
          )}
          <p className="field-help">
            默认自动勾选全部“新建/更新”行，可手动取消或调整；未变化、已去重与已跳过行不可应用。只应用当前搜索内已勾选的行；筛选外已勾选保留但不参与本次。更新只覆盖明确填写的非空字段，留空或未提供的字段保留本地已有值。
          </p>
        </div>
      );
    }
    return (
      <div
        className="account-paste-view account-paste-edit-view"
        role="tabpanel"
        id="account-add-panel-batch"
        aria-labelledby="account-add-tab-batch"
      >
        <div className="account-paste-controls">
          <div className="account-paste-provider-field">
            <label htmlFor="account-paste-provider-default">默认注册商（provider）</label>
            <select
              id="account-paste-provider-default"
              className="select"
              value={pasteEdit.providerDefault}
              disabled={pasteBusy}
              onChange={(event) => handlePasteProviderDefaultChange(event.target.value)}
            >
              <option value="">不设置默认（仅使用表格 provider 列）</option>
              {PASTE_PROVIDER_OPTIONS.map((provider) => (
                <option key={provider} value={provider}>
                  {PROVIDER_LABELS[provider]}
                </option>
              ))}
            </select>
            <span className="field-help">
              整批默认注册商；表格 provider 列非空值逐行覆盖。每列表头的 ⓘ
              可查看字段说明；更新已有账号时，留空字段保留本地值。
            </span>
          </div>
          <div className="account-paste-history-toolbar" role="toolbar" aria-label="粘贴编辑历史">
            <button
              className="btn btn-secondary btn-sm"
              type="button"
              disabled={!pasteCanUndo || pasteBusy}
              title={pasteCanUndo ? "撤销上一步编辑（Ctrl+Z）" : "暂无可撤销的编辑操作"}
              onClick={() => stepPasteHistory("undo")}
            >
              <Icon name="undo" size={13} /> 撤销
            </button>
            <button
              className="btn btn-secondary btn-sm"
              type="button"
              disabled={!pasteCanRedo || pasteBusy}
              title={
                pasteCanRedo ? "重做下一步编辑（Ctrl+Shift+Z / Ctrl+Y）" : "暂无可重做的编辑操作"
              }
              onClick={() => stepPasteHistory("redo")}
            >
              <Icon name="redo" size={13} /> 重做
            </button>
            <span className="field-help">
              {!pasteCanUndo && !pasteCanRedo ? "暂无可撤销或重做的编辑操作；" : ""}
              Ctrl+Z 撤销 · Ctrl+Shift+Z / Ctrl+Y 重做 · 最多 50 步
            </span>
          </div>
        </div>
        <AccountPasteGridLoader
          columns={ACCOUNT_PASTE_TEMPLATE_COLUMNS}
          visibleColumns={pasteVisibleFields}
          initialRows={pasteEdit.rows}
          resetKey={pasteResetKey}
          showAllFields={pasteShowAllFields}
          onToggleShowAllFields={handleTogglePasteShowAllFields}
          onRowsChange={handlePasteRowsChange}
          onPasteError={handlePastePasteError}
          onClear={handlePasteClearGrid}
        />
        {pasteParseError ? (
          <div className="inline-error" role="alert">
            <Icon name="alert" size={15} />
            <span>{pasteParseError}</span>
          </div>
        ) : pasteNotice ? (
          <div className="account-paste-feedback" role="status">
            <Icon name="info" size={14} />
            <span>{pasteNotice}</span>
          </div>
        ) : null}
        {pasteError ? (
          <div className="inline-error" role="alert">
            <Icon name="alert" size={15} />
            <span>{pasteError}</span>
          </div>
        ) : null}
      </div>
    );
  }

  function renderPasteFooter() {
    if (pastePhase === "validating") {
      return (
        <div className="import-footer">
          <span className="field-help" style={{ marginRight: "auto" }}>
            正在校验粘贴表，请稍候…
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
    if (pastePhase === "applying") {
      return (
        <div className="import-footer">
          <span className="field-help" style={{ marginRight: "auto" }}>
            正在写入 CSV 并更新本地账号，请稍候…
          </span>
          <button className="btn btn-ghost" type="button" disabled>
            返回
          </button>
          <button className="btn btn-primary" type="button" disabled>
            正在应用…
          </button>
        </div>
      );
    }
    if (pastePhase === "confirm") {
      return (
        <div className="import-footer">
          <span className="field-help" style={{ marginRight: "auto" }}>
            确认后仅应用所选 {pasteSelectedInScope.length} 行；覆盖前自动备份，失败整体回滚。
          </span>
          <button
            className="btn btn-ghost"
            type="button"
            disabled={pasteBusy}
            onClick={() => {
              setPastePhase("preview");
              setPasteError(null);
              setPasteConflict(false);
            }}
          >
            返回
          </button>
          <button
            className="btn btn-primary"
            type="button"
            disabled={pasteBusy || pasteSelectedInScope.length === 0}
            onClick={() => void confirmPasteApply()}
          >
            应用所选（{pasteSelectedInScope.length}）
          </button>
        </div>
      );
    }
    if (pastePhase === "preview" && pasteValidation) {
      const selectionSummary = `已选 ${pasteSelectedAll.length} · 当前筛选内 ${pasteSelectedInScope.length} 参与本次${
        pasteSelectedOutside > 0 ? ` · 筛选外 ${pasteSelectedOutside} 不参与` : ""
      }`;
      return (
        <div className="import-footer">
          <button
            className="btn btn-ghost"
            type="button"
            disabled={pasteBusy}
            onClick={handlePasteBackToEdit}
          >
            返回编辑
          </button>
          <span className="import-selection">{selectionSummary}</span>
          {pasteSelectedAll.length > 0 ? (
            <button
              className="btn btn-ghost btn-sm"
              type="button"
              disabled={pasteBusy}
              onClick={clearPasteSelection}
            >
              <Icon name="x" size={12} /> 清除选择
            </button>
          ) : null}
          <span className="import-footer-spacer" />
          <div className="account-paste-force-save">
            <label
              className="account-paste-force-save-toggle"
              htmlFor="account-paste-allow-missing-credentials"
            >
              <input
                id="account-paste-allow-missing-credentials"
                type="checkbox"
                role="switch"
                aria-checked={pasteAllowMissingCredentials}
                checked={pasteAllowMissingCredentials}
                disabled={pasteBusy}
                onChange={(event) =>
                  void handleTogglePasteAllowMissingCredentials(event.target.checked)
                }
              />
              <span>不检查完整性并保存</span>
              {pasteRevalidating ? (
                <span className="account-paste-force-save-busy" role="status">
                  <Icon name="loader" size={12} className="spin" /> 正在重新校验…
                </span>
              ) : null}
            </label>
            <button
              ref={forceSaveInfoRef}
              className="icon-btn account-paste-force-save-info"
              type="button"
              aria-label="不检查完整性并保存说明"
              aria-haspopup="dialog"
              aria-expanded={pasteForceSaveInfoOpen}
              aria-controls={
                pasteForceSaveInfoOpen ? "account-paste-force-save-info-popover" : undefined
              }
              title="不检查完整性并保存说明"
              onClick={() => setPasteForceSaveInfoOpen((value) => !value)}
            >
              <Icon name="info" size={15} />
            </button>
            {pasteForceSaveInfoOpen ? (
              <AnchoredPopover
                id="account-paste-force-save-info-popover"
                anchorRef={forceSaveInfoRef}
                maxWidth={340}
                className="account-paste-force-save-info-popover"
                label="不检查完整性并保存说明"
                preferAbove
                onDismiss={(reason: PopoverDismissReason) => {
                  setPasteForceSaveInfoOpen(false);
                  if (reason === "escape") forceSaveInfoRef.current?.focus();
                }}
              >
                <div className="filter-help-head">
                  <strong>不检查完整性并保存</strong>
                  <button
                    ref={forceSaveInfoCloseRef}
                    className="filter-help-close"
                    type="button"
                    aria-label="关闭保存说明"
                    title="关闭保存说明"
                    onClick={() => {
                      setPasteForceSaveInfoOpen(false);
                      forceSaveInfoRef.current?.focus();
                    }}
                  >
                    <Icon name="x" size={12} />
                  </button>
                </div>
                <div className="popover-body">
                  <p className="account-paste-field-help-text">
                    开启后仅放宽新账号缺少凭据的行（如
                    api_key、api_token、password），仍校验账号、注册商与凭据格式；缺少账号或注册商、凭据格式非法或冲突，以及已有账号缺凭据的行仍会跳过。
                  </p>
                  <p className="account-paste-field-help-text">
                    强制保存只写入配置 CSV
                    并创建未配置凭据的本地账号，不测试连接、不同步；补齐凭据前不能测试连接、同步或执行其他外部操作。开关默认关闭，切换后会重新校验，返回编辑后恢复关闭。
                  </p>
                </div>
              </AnchoredPopover>
            ) : null}
          </div>
          <button
            className="btn btn-secondary"
            type="button"
            disabled={pasteBusy || pasteNonEmptyRowCount === 0}
            onClick={() => void handleValidatePaste()}
          >
            重新校验
          </button>
          <button
            className="btn btn-primary"
            type="button"
            disabled={pasteBusy || pasteSelectedInScope.length === 0}
            title={
              pasteSelectedInScope.length === 0
                ? "请先勾选当前搜索内可应用行（新建或更新）"
                : "预览并确认应用当前搜索内已勾选行"
            }
            onClick={openPasteConfirm}
          >
            应用所选（{pasteSelectedInScope.length}）
          </button>
        </div>
      );
    }
    const canValidate = pasteNonEmptyRowCount > 0 && !pasteBusy;
    return (
      <div className="import-footer">
        <span className="field-help" style={{ marginRight: "auto" }}>
          {pasteNonEmptyRowCount === 0
            ? "请先在表格中粘贴或输入至少一行账号数据。"
            : "校验并预览后只应用勾选行；只写配置 CSV 与本地 live 账号，不测试连接、不同步域名。"}
        </span>
        <button className="btn btn-ghost" type="button" disabled={pasteBusy} onClick={closeAddView}>
          取消
        </button>
        <button
          className="btn btn-primary"
          type="button"
          disabled={!canValidate}
          title={
            pasteNonEmptyRowCount === 0
              ? "至少需要一行非空数据后才能校验"
              : "校验表格并预览逐行结果"
          }
          onClick={() => void handleValidatePaste()}
        >
          校验并预览（{pasteNonEmptyRowCount} 行）
        </button>
      </div>
    );
  }

  const directoryLabel = data?.directory ?? (error ? "目录读取失败" : "正在读取账号凭据目录…");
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

  const addBatchConfirming =
    addOpen && addTab === "batch" && (pastePhase === "confirm" || pastePhase === "applying");
  const dialogTitle = addOpen
    ? addBatchConfirming
      ? "确认应用粘贴导入"
      : "新增账号配置"
    : uploadOpen
      ? "导入账号配置（覆盖旧配置）"
      : confirmingClean
        ? "确认全新导入"
        : confirmingApply
          ? "确认应用所选配置行"
          : confirmingRemoval
            ? removeTargets.length === 1
              ? "确认移除账号"
              : `确认移除 ${removeTargets.length} 个账号`
            : rowEditor
              ? "编辑配置行"
              : "账号配置";
  const dialogSubtitle = addOpen
    ? addBatchConfirming
      ? "仅应用当前搜索内已勾选的新建/更新行；合并写回配置 CSV 并更新本地 live 账号，覆盖前自动备份，失败整体回滚。"
      : addTab === "batch"
        ? "在标准字段表格中粘贴或编辑 → 校验预览 → 只应用勾选行 → 合并写回 CSV 并更新本地账号；覆盖前自动备份，不测试连接、不同步域名。"
        : "按标准字段添加单个账号：选择注册商并填写账号与凭据；保存并导入会写回配置目录 CSV 并立即更新本地账号，不测试连接、不同步域名。"
    : uploadOpen
      ? "从客户端选择 CSV 文件、文件夹或 ZIP 包，校验注册商字段后覆盖配置目录对应文件并自动备份旧文件；只写 CSV，不会自动更新本地账号。"
      : confirmingClean
        ? "仅清空并重建本地账号与域名缓存，不影响注册商后台的域名，也不会执行 NS 变更。"
        : confirmingApply
          ? "仅导入当前文件与搜索内已勾选的配置行到本地账号；不修改 CSV、不测试连接、不同步域名。"
          : confirmingRemoval
            ? "仅删除本地数据，不影响注册商后台的域名，也不会执行 NS 变更。"
            : rowEditor
              ? `${rowEditor.file.name} 第 ${rowEditor.rowNumber} 行 · 按原始 CSV 列编辑；凭据列留空保持原值；保存并导入会写回 CSV 并立即更新本地账号，不测试连接、不同步域名。`
              : "以配置目录 CSV 为账号真源：可通过当前文件页签上的“新增账号配置”添加单个账号或批量粘贴导入、编辑现有配置行、从客户端导入 CSV 覆盖旧配置，预览新增、更新、未变化、冲突、缺少凭据与待移除账号；保存/应用会同时写回 CSV 并更新本地账号；上传覆盖只写 CSV；不测试连接、不同步域名。";

  const applyConfirmLabel = applyBusy
    ? "正在导入所选配置行…"
    : `确认导入所选 ${applyPlan?.rows.length ?? 0} 行`;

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
    if (
      removeBusy ||
      applyBusy ||
      cleanBusy ||
      rowSaving ||
      uploadBusy ||
      pasteBusy ||
      singleBusy
    ) {
      return;
    }
    if (addOpen) {
      closeAddView();
      return;
    }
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
      closeDisabled={uploadBusy || pasteBusy || singleBusy}
      footer={
        addOpen ? (
          addTab === "single" ? (
            renderSingleAddFooter()
          ) : (
            renderPasteFooter()
          )
        ) : uploadOpen ? (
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
                  : "正在导入所选配置行…"
                : "确认后仅导入当前文件与搜索内已勾选的行；不修改 CSV。"}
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
              className="btn btn-primary"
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
        ) : rowEditor ? (
          <div className="import-footer">
            <span className="field-help" style={{ marginRight: "auto" }}>
              {rowSaving
                ? "正在写回 CSV 并导入本地账号…"
                : "保存并导入会原子写回 CSV 并立即更新本地账号，不测试连接、不同步域名；失败时回滚 CSV。"}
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
              {rowSaving ? "保存并导入中…" : "保存并导入"}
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
              已选 {selectedRemovedAll.length} · 当前搜索内 {selectedRemovedCandidates.length}{" "}
              参与本次
              {selectedRemovedOutside > 0 ? ` · 筛选外 ${selectedRemovedOutside} 不参与` : ""} /
              待移除 {removedAccounts.length}
            </span>
            {selectedRemovedAll.length > 0 ? (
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
              className="btn btn-danger"
              type="button"
              disabled={busy || selectedRemovedCandidates.length === 0}
              title={
                selectedRemovedCandidates.length === 0
                  ? "请先勾选当前搜索内的待移除账号"
                  : "仅移除当前搜索内已勾选的待移除账号"
              }
              onClick={() => openRemoveDialog(selectedRemovedCandidates)}
            >
              移除所选（{selectedRemovedCandidates.length}）
            </button>
          </div>
        ) : (
          <div className="import-footer">
            <span className="import-selection">
              {selectedImportableAll.length > 0
                ? `已选 ${selectedImportableAll.length} · 当前筛选内 ${selectedImportable.length} 参与本次${
                    selectedImportableOutside > 0
                      ? ` · 筛选外 ${selectedImportableOutside} 不参与`
                      : ""
                  }`
                : canApplyChanges
                  ? `待应用：新建 ${counts.creates} · 更新 ${counts.updates}${removedAccounts.length > 0 ? ` · 待移除 ${removedAccounts.length}` : ""}`
                  : "当前配置与本地账号已对齐"}
            </span>
            {selectedImportableAll.length > 0 ? (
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
              className="btn btn-primary"
              type="button"
              disabled={busy || selectedImportable.length === 0}
              title={
                selectedImportable.length === 0
                  ? "请先勾选当前文件与搜索内可导入行"
                  : "预览并确认导入当前文件与搜索内已勾选行"
              }
              onClick={openApplyDialog}
            >
              应用所选（{selectedImportable.length}）
            </button>
          </div>
        )
      }
    >
      {addOpen ? (
        <div className="import-body account-add-view">
          {addBatchConfirming ? null : renderAddTabs()}
          {addTab === "single" ? renderSingleAddView() : renderPasteView()}
        </div>
      ) : uploadOpen ? (
        renderUploadView()
      ) : confirmingClean && cleanPlan ? (
        <div className="remove-confirm-view">
          <div className="remove-body">
            <div className="alert alert-danger">
              <Icon name="alert" size={16} />
              <div>
                <strong>将清空全部本地账号与域名缓存</strong>：
                {`${cleanPlan.localSummary.accounts} 个本地账号（其中配置来源 ${cleanPlan.localSummary.configAccounts} 个）与 ${cleanPlan.localSummary.domains.toLocaleString("zh-CN")} 个域名缓存会立即删除，然后按当前配置新建 ${cleanPlan.resetPreview.importableCount} 个账号。`}
              </div>
            </div>
            <ul className="remove-account-list">
              <li className="remove-account-item">
                <div className="remove-account-main">
                  <strong>清空本地账号</strong>
                  <span className="remove-account-meta">
                    配置来源 {cleanPlan.localSummary.configAccounts} 个，含全部凭据密文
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
            <div className="alert alert-info">
              <Icon name="info" size={16} />
              <div>
                <strong>将导入所选配置行</strong>：导入 {applyPlan.rows.length} 行（新建{" "}
                {applyCreateCount}、更新 {applyUpdateCount}
                ）。仅当前文件与搜索内已勾选行会被导入；不修改 CSV，不测试连接、不同步域名。
              </div>
            </div>
            <section className="import-apply-section" aria-label="将导入的配置行">
              <h3 className="import-apply-title">将导入的配置行（{applyPlan.rows.length}）</h3>
              <ul className="remove-account-list">
                {applyPlan.rows.map((row) => (
                  <li key={rowKey(row)} className="remove-account-item">
                    <div className="remove-account-main">
                      <strong title={row.label}>{row.label}</strong>
                      <span className="remove-account-meta">
                        <ProviderBadge provider={row.provider} />
                        <span>{accountImportActionLabel(row.action)}</span>
                        <span>
                          {row.file} 第 {row.row} 行
                        </span>
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
            <p className="field-help">
              确认后逐行导入上列配置行到本地账号；导入失败或配置文件变化时会中止并重新读取最新配置。导入后的账号尚未测试或同步。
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
      ) : rowEditor ? (
        <div className="import-body">
          <div className="form-stack">
            <div className="callout">
              <Icon name="info" size={15} />
              <div>
                按 <code>{rowEditor.file.name}</code> 的原始 CSV 列编辑。
                凭据列不回填原值，留空表示保留原值；非凭据列留空会清空该列。 保存并导入会在写回 CSV
                后立即更新本地账号，不测试连接、不同步域名。
              </div>
            </div>
            <div className="form-grid">
              {rowEditor.file.preview.columns.map((raw, index) => {
                const label = raw.trim() || `列 ${index + 1}`;
                const masked = rowEditor.file.preview.maskedColumns.includes(index);
                const fieldId = `import-row-field-${index}`;
                const hint = masked ? "（留空保持原值）" : "";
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
                      placeholder={masked ? "留空保持原值" : ""}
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
                    ? "保留本地现有数据，只应用所选中的新增、更新与待移除变更。"
                    : "清空全部本地账号与域名缓存，再按当前配置重新创建账号。"}
                </span>
              </div>

              {cleanModeActive && resetPreview && localSummary ? (
                <>
                  <div className="alert alert-warning">
                    <Icon name="alert" size={15} />
                    <div>
                      <strong>全新导入会清空全部本地账号与域名缓存</strong>
                      ：包括全部本地账号及凭据；随后按当前配置重新创建账号。不会改动注册商后台、设置与已有名称服务器操作审计。
                    </div>
                  </div>
                  <ul className="remove-account-list">
                    <li className="remove-account-item">
                      <div className="remove-account-main">
                        <strong>将清空本地数据</strong>
                        <span className="remove-account-meta">
                          配置来源 {localSummary.configAccounts} 个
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
                    全新导入不使用逐行选择：确认后会清空全部本地账号、凭据密文与域名缓存，再按当前配置目录创建
                    live 账号；不测试连接、不同步域名，也不会执行 NS
                    变更。适用于想彻底丢弃本地旧状态、按配置重新开始的场景；确认后无法在面板撤销。
                  </p>
                </>
              ) : (
                <>
                  <div className="import-summary">
                    <span>{data.files.length} 个文件</span>
                    <span>{allRows.length} 行</span>
                    <span>{counts.updates} 个更新</span>
                    <span>{counts.creates} 个新建</span>
                    {counts.unchanged > 0 ? <span>{counts.unchanged} 个未变化</span> : null}
                    {counts.conflicts > 0 ? <span>{counts.conflicts} 个冲突</span> : null}
                    {counts.missing > 0 ? <span>{counts.missing} 个缺少凭据</span> : null}
                    {removedAccounts.length > 0 ? (
                      <span>{removedAccounts.length} 个待移除</span>
                    ) : null}
                    {!canApplyChanges ? <span>当前配置与本地账号已对齐</span> : null}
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
                      <button
                        className="btn btn-secondary btn-sm"
                        type="button"
                        onClick={clearFilters}
                      >
                        <Icon name="x" size={12} /> 清除筛选
                      </button>
                    ) : null}
                    {!isRemovedTab && activeFileData ? (
                      <button
                        ref={addTriggerRef}
                        className="btn btn-secondary btn-sm"
                        type="button"
                        disabled={busy || Boolean(activeFileData.error)}
                        title={
                          activeFileData.error
                            ? activeFileData.error
                            : busy
                              ? "正在处理配置操作，请稍候"
                              : "为当前文件对应的注册商添加单个账号或批量导入账号配置（写回 CSV 并更新本地账号）"
                        }
                        onClick={openAddView}
                      >
                        <Icon name="plus" size={13} /> 新增账号配置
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
                        这里列出本地 live 账号中已不在当前 CSV
                        的账号；它们不会自动删除，移除前会显示确认页核对本地域名缓存数量。移除仅删除本地账号、凭据与域名缓存，不影响注册商后台，也不会回写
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
                          highlightKey={highlightKey}
                          onToggleVisible={toggleVisible}
                          onToggleRow={toggle}
                          onImportRow={(row) => void importRows([row])}
                          onEditRow={(item) => openEditRow(activeFileData, item)}
                        />
                      ) : null}
                      <p className="field-help">
                        表格直接渲染 CSV
                        原始列，凭据列显示为掩码；点击行内编辑保存并导入后会把该行写回 CSV
                        并立即更新本地账号与凭据（凭据列留空保持原值），不测试连接、不同步域名；新增账号请使用当前文件页签工具栏的“新增账号配置”（单个账号添加或批量模式）；勾选当前文件与搜索范围内的行后点击“应用所选”，仅导入当前筛选内已勾选行，筛选外/其他文件已选不参与；逐行“导入”仍可用。导入后的账号尚未测试或同步。每次打开、切回窗口或点击“重新读取”都会读取磁盘上的最新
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
