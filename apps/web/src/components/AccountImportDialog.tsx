import type {
  AccountImportList,
  AccountImportRow,
  AccountImportRowRequest,
} from "@domain-dashboard/shared";
import { useEffect, useRef, useState } from "react";
import {
  ApiError,
  applyAccountImportRow,
  getAccountImportList,
  testAccountImportRow,
} from "../api/client.js";
import { Icon } from "../lib/icons.js";
import { Dialog } from "./Dialog.js";
import { ProviderBadge } from "./ProviderBadge.js";
import { useToast } from "./ToastProvider.js";

type RowPhase = "idle" | "testing" | "ok" | "error" | "importing" | "imported";

interface RowState {
  phase: RowPhase;
  total?: number | null;
  message?: string | null;
  action?: "created" | "updated";
  domainCount?: number;
  syncError?: string | null;
}

interface Props {
  open: boolean;
  onClose: () => void;
  onImported: () => void;
}

function rowKey(row: AccountImportRow): string {
  return `${row.file}#${row.row}#${row.fileHash}`;
}

function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : "操作失败，请重试。";
}

function request(row: AccountImportRow): AccountImportRowRequest {
  return { file: row.file, fileHash: row.fileHash, row: row.row };
}

function actionLabel(row: AccountImportRow): string {
  if (row.action === "update") return "更新";
  if (row.action === "create") return "新建";
  if (row.action === "conflict") return "冲突";
  return "缺少凭据";
}

function credentialLabel(row: AccountImportRow): string {
  if (row.credentialKind === "username-password") return "用户名/密码";
  if (row.credentialKind === "token") return "API Token";
  return "Key/Secret";
}

function rowStateLabel(row: AccountImportRow, state: RowState | undefined): string {
  if (!state) return row.message ?? "";
  if (state.phase === "testing") return "测试中…";
  if (state.phase === "ok")
    return `连接正常 · ${(state.total ?? 0).toLocaleString("zh-CN")} 个域名`;
  if (state.phase === "error") return state.message ?? "测试失败";
  if (state.phase === "importing") return "导入中…";
  if (state.phase === "imported") {
    if (state.syncError) return `已${state.action === "created" ? "新建" : "更新"}，但同步失败`;
    return `已${state.action === "created" ? "新建" : "更新"} · ${(state.domainCount ?? 0).toLocaleString("zh-CN")} 个域名`;
  }
  return row.message ?? "";
}

export function AccountImportDialog({ open, onClose, onImported }: Props) {
  const { notify } = useToast();
  const [data, setData] = useState<AccountImportList | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [states, setStates] = useState<Record<string, RowState>>({});
  const [loading, setLoading] = useState(false);
  const [testing, setTesting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [error, setError] = useState<string | null>(null);
  const runRef = useRef(0);

  useEffect(() => {
    if (!open) return;
    const runId = ++runRef.current;
    setLoading(true);
    setError(null);
    setData(null);
    setSelected(new Set());
    setStates({});
    setProgress({ done: 0, total: 0 });
    setTesting(false);
    setImporting(false);

    void (async () => {
      try {
        const result = await getAccountImportList();
        if (runRef.current !== runId) return;
        setData(result);
        setLoading(false);
      } catch (caught) {
        if (runRef.current !== runId) return;
        setError(errorMessage(caught));
        setLoading(false);
      }
    })();

    return () => {
      runRef.current += 1;
    };
  }, [open]);

  const rows = data?.files.flatMap((file) => file.rows) ?? [];
  const importable = rows.filter(
    (row) => row.hasCredentials && (row.action === "create" || row.action === "update"),
  );
  const selectedRows = importable.filter((row) => selected.has(rowKey(row)));
  const counts = {
    files: data?.files.length ?? 0,
    updates: importable.filter((row) => row.action === "update").length,
    creates: importable.filter((row) => row.action === "create").length,
    conflicts: rows.filter((row) => row.action === "conflict").length,
    missing: rows.filter((row) => row.action === "missing").length,
  };
  const busy = loading || testing || importing;

  function toggle(row: AccountImportRow) {
    setSelected((current) => {
      const next = new Set(current);
      const key = rowKey(row);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function selectAll() {
    setSelected(new Set(importable.map((row) => rowKey(row))));
  }

  async function testRow(row: AccountImportRow) {
    if (!row.hasCredentials || row.action === "conflict" || row.action === "missing") return;
    const key = rowKey(row);
    setStates((current) => ({ ...current, [key]: { phase: "testing" } }));
    setTesting(true);
    try {
      const result = await testAccountImportRow(request(row));
      setStates((current) => ({
        ...current,
        [key]: {
          phase: result.ok ? "ok" : "error",
          total: result.total,
          message: result.message,
        },
      }));
    } catch (caught) {
      setStates((current) => ({
        ...current,
        [key]: { phase: "error", message: errorMessage(caught) },
      }));
    } finally {
      setTesting(false);
    }
  }

  async function importRows(target: AccountImportRow[]) {
    if (target.length === 0) return;
    const runId = runRef.current;
    setImporting(true);
    setProgress({ done: 0, total: target.length });
    let imported = 0;
    let failed = 0;
    let syncFailed = 0;

    for (const row of target) {
      if (runRef.current !== runId) return;
      const key = rowKey(row);
      setStates((current) => ({ ...current, [key]: { ...current[key], phase: "importing" } }));
      try {
        const result = await applyAccountImportRow(request(row));
        if (runRef.current !== runId) return;
        setStates((current) => ({
          ...current,
          [key]: {
            phase: "imported",
            action: result.action,
            domainCount: result.account.domainCount,
            syncError: result.syncError,
          },
        }));
        imported += 1;
        if (result.syncError) syncFailed += 1;
      } catch (caught) {
        if (runRef.current !== runId) return;
        failed += 1;
        setStates((current) => ({
          ...current,
          [key]: { phase: "error", message: errorMessage(caught) },
        }));
      }
      setProgress((current) => ({ ...current, done: current.done + 1 }));
    }

    if (runRef.current !== runId) return;
    setImporting(false);
    setSelected(new Set());
    if (imported > 0) onImported();
    if (failed > 0) {
      notify("bad", `导入完成：${imported} 个成功，${failed} 个失败`, "失败项已保留在列表中。");
    } else if (syncFailed > 0) {
      notify(
        "bad",
        `已处理 ${imported} 个账号`,
        `${syncFailed} 个账号首次同步失败，请到账号页重试。`,
      );
    } else {
      notify("ok", `已处理 ${imported} 个账号`, "域名数据已刷新。");
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="从配置文件导入"
      subtitle="读取账号凭据目录；密码和 Token 只在服务端使用，不会返回前端。"
      footer={
        <div className="import-footer">
          <button
            className="btn btn-ghost"
            type="button"
            disabled={busy || importable.length === 0}
            onClick={selectAll}
          >
            全选可导入
          </button>
          <span className="import-footer-spacer" />
          <button className="btn btn-ghost" type="button" onClick={onClose} disabled={importing}>
            取消
          </button>
          <button
            className="btn btn-secondary"
            type="button"
            disabled={busy || importable.length === 0}
            onClick={() => void importRows(importable)}
          >
            导入全部（{importable.length}）
          </button>
          <button
            className="btn btn-primary"
            type="button"
            disabled={busy || selectedRows.length === 0}
            onClick={() => void importRows(selectedRows)}
          >
            {importing
              ? `导入中 ${progress.done}/${progress.total}`
              : `导入所选（${selectedRows.length}）`}
          </button>
        </div>
      }
    >
      <div className="import-body">
        <div className="import-path">
          <Icon name="fileDown" size={15} />
          <code>{data?.directory ?? "正在读取账号凭据目录…"}</code>
        </div>

        {error ? (
          <div className="inline-error">
            <Icon name="alert" size={15} />
            <span>
              {error}
              <br />
              可通过环境变量 <code>DD_ACCOUNTS_DIR</code> 指定其他目录。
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
              <span>{counts.files} 个文件</span>
              <span>{rows.length} 行</span>
              <span>{counts.updates} 个更新</span>
              <span>{counts.creates} 个新建</span>
              {counts.conflicts > 0 ? <span>{counts.conflicts} 个冲突</span> : null}
              {counts.missing > 0 ? <span>{counts.missing} 个缺少凭据</span> : null}
              {testing ? (
                <span className="testing">
                  <Icon name="loader" size={13} className="spin" /> 正在测试
                </span>
              ) : null}
              {importing ? (
                <span>
                  导入进度 {progress.done}/{progress.total}
                </span>
              ) : null}
            </div>

            <div className="import-list import-files">
              {data.files.map((file) => (
                <section className="import-file" key={file.name}>
                  <div className="import-file-head">
                    <span className="import-file-name">
                      <Icon name="fileDown" size={14} />
                      {file.name}
                    </span>
                    {file.provider ? <ProviderBadge provider={file.provider} /> : null}
                    <span className="import-file-count">{file.rows.length} 行</span>
                  </div>
                  {file.error ? (
                    <div className="inline-error" style={{ margin: "0 10px 10px" }}>
                      <Icon name="alert" size={14} />
                      <span>{file.error}</span>
                    </div>
                  ) : null}
                  {file.rows.map((row) => {
                    const state = states[rowKey(row)];
                    const disabled =
                      !row.hasCredentials ||
                      row.action === "conflict" ||
                      row.action === "missing" ||
                      state?.phase === "imported" ||
                      busy;
                    return (
                      <div
                        className={`import-row with-test ${row.action === "conflict" ? "existing" : ""}`}
                        key={rowKey(row)}
                      >
                        <input
                          type="checkbox"
                          checked={selected.has(rowKey(row))}
                          disabled={disabled}
                          onChange={() => toggle(row)}
                        />
                        <span className="import-row-copy">
                          <span className="import-row-label">
                            {row.label}
                            <span className={`import-action ${row.action}`}>
                              {actionLabel(row)}
                            </span>
                            <span className="import-action neutral">
                              {row.mode === "read_write" ? "可写" : "只读"}
                            </span>
                          </span>
                          <span className="import-row-meta">
                            第 {row.row} 行 · {credentialLabel(row)}
                            {row.existingAccountId ? " · 将更新现有账号" : ""}
                          </span>
                        </span>
                        <span className={`import-row-status ${state?.phase ?? "idle"}`}>
                          {state?.phase === "testing" || state?.phase === "importing" ? (
                            <Icon name="loader" size={13} className="spin" />
                          ) : null}
                          {rowStateLabel(row, state)}
                        </span>
                        <button
                          className="btn btn-ghost btn-sm import-row-test"
                          type="button"
                          disabled={
                            busy ||
                            !row.hasCredentials ||
                            row.action === "conflict" ||
                            row.action === "missing"
                          }
                          onClick={() => void testRow(row)}
                        >
                          测试
                        </button>
                      </div>
                    );
                  })}
                </section>
              ))}
            </div>
            <p className="field-help">
              导入会创建或更新账号并同步域名；未显式指定 mode 时默认可写，不会自动执行 NS 变更。同名
              live 账号会更新凭据并立即拉取最新数据；同名 Mock 账号或不同注册商账号会标记冲突。
            </p>
          </>
        )}
      </div>
    </Dialog>
  );
}
