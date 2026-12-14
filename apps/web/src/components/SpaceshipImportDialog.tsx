import type { SpaceshipImportRow } from "@domain-dashboard/shared";
import { useEffect, useRef, useState } from "react";
import {
  ApiError,
  applySpaceshipImportRow,
  getSpaceshipImportAccounts,
  testSpaceshipImportRow,
} from "../api/client.js";
import { Icon } from "../lib/icons.js";
import { Dialog } from "./Dialog.js";
import { useToast } from "./ToastProvider.js";

type RowPhase = "idle" | "testing" | "ok" | "error" | "importing" | "imported" | "skipped";

interface RowState {
  phase: RowPhase;
  total?: number | null;
  domainCount?: number;
  message?: string | null;
}

interface Props {
  open: boolean;
  onClose: () => void;
  onImported: () => void;
}

function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : "操作失败，请重试。";
}

function rowStateLabel(row: SpaceshipImportRow, state: RowState | undefined): string {
  if (row.existing) return "已导入";
  if (!row.hasCredentials) return "缺少凭据";
  if (!state) return "待检测";
  if (state.phase === "testing") return "检测中…";
  if (state.phase === "ok") return `可导入 · ${state.total ?? 0} 个域名`;
  if (state.phase === "error") return state.message ?? "检测失败";
  if (state.phase === "importing") return "导入中…";
  if (state.phase === "imported") {
    return state.message ? "已导入，但同步失败" : `已导入 · ${state.domainCount ?? 0} 个域名`;
  }
  if (state.phase === "skipped") return "已存在，已跳过";
  return "待检测";
}

export function SpaceshipImportDialog({ open, onClose, onImported }: Props) {
  const { notify } = useToast();
  const [path, setPath] = useState("");
  const [rows, setRows] = useState<SpaceshipImportRow[]>([]);
  const [status, setStatus] = useState<Record<number, RowState>>({});
  const [selected, setSelected] = useState<Set<number>>(new Set());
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
    setTesting(false);
    setImporting(false);
    setError(null);
    setRows([]);
    setStatus({});
    setSelected(new Set());
    setProgress({ done: 0, total: 0 });

    void (async () => {
      try {
        const data = await getSpaceshipImportAccounts();
        if (runRef.current !== runId) return;
        setPath(data.path);
        setRows(data.items);
        setStatus(
          Object.fromEntries(
            data.items.map((item) => [
              item.row,
              item.existing
                ? { phase: "skipped" as const }
                : item.hasCredentials
                  ? { phase: "idle" as const }
                  : { phase: "error" as const, message: "缺少 API Key 或 Secret" },
            ]),
          ),
        );
        setLoading(false);
        setTesting(true);
        for (const item of data.items) {
          if (runRef.current !== runId) return;
          if (item.existing || !item.hasCredentials) continue;
          setStatus((current) => ({ ...current, [item.row]: { phase: "testing" } }));
          try {
            const result = await testSpaceshipImportRow(item.row);
            if (runRef.current !== runId) return;
            setStatus((current) => ({
              ...current,
              [item.row]: {
                phase: result.ok ? "ok" : "error",
                total: result.total,
                message: result.message,
              },
            }));
          } catch (caught) {
            if (runRef.current !== runId) return;
            setStatus((current) => ({
              ...current,
              [item.row]: { phase: "error", message: errorMessage(caught) },
            }));
          }
        }
        if (runRef.current === runId) setTesting(false);
      } catch (caught) {
        if (runRef.current !== runId) return;
        setError(errorMessage(caught));
        setLoading(false);
        setTesting(false);
      }
    })();

    return () => {
      runRef.current += 1;
    };
  }, [open]);

  const importable = rows.filter(
    (row) =>
      !row.existing &&
      row.hasCredentials &&
      status[row.row]?.phase !== "imported" &&
      status[row.row]?.phase !== "skipped",
  );
  const selectedRows = importable.filter((row) => selected.has(row.row));
  const busy = loading || testing || importing;

  function toggle(row: number) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(row)) next.delete(row);
      else next.add(row);
      return next;
    });
  }

  function selectAll() {
    setSelected(new Set(importable.map((row) => row.row)));
  }

  async function importRows(target: SpaceshipImportRow[]) {
    if (target.length === 0) return;
    const runId = runRef.current;
    setImporting(true);
    setProgress({ done: 0, total: target.length });
    let imported = 0;
    let failed = 0;
    let skipped = 0;
    let syncFailed = 0;
    for (const row of target) {
      if (runRef.current !== runId) return;
      setStatus((current) => ({
        ...current,
        [row.row]: { ...current[row.row], phase: "importing" },
      }));
      try {
        const result = await applySpaceshipImportRow(row.row);
        if (runRef.current !== runId) return;
        setStatus((current) => ({
          ...current,
          [row.row]: {
            phase: result.skipped ? "skipped" : "imported",
            domainCount: result.account.domainCount,
            message: result.syncError,
          },
        }));
        if (result.skipped) skipped += 1;
        else {
          imported += 1;
          if (result.syncError) syncFailed += 1;
        }
      } catch (caught) {
        if (runRef.current !== runId) return;
        failed += 1;
        setStatus((current) => ({
          ...current,
          [row.row]: { phase: "error", message: errorMessage(caught) },
        }));
      }
      setProgress((current) => ({ ...current, done: current.done + 1 }));
    }
    if (runRef.current !== runId) return;
    setImporting(false);
    setSelected(new Set());
    if (imported > 0) onImported();
    if (failed > 0) {
      notify(
        "bad",
        `导入完成：${imported} 个成功，${failed} 个失败${skipped > 0 ? `，${skipped} 个跳过` : ""}`,
        "失败项已保留在列表中。",
      );
    } else if (syncFailed > 0) {
      notify(
        "bad",
        `已导入 ${imported} 个账号`,
        `${syncFailed} 个账号首次同步失败，请在账号页点“同步”重试。`,
      );
    } else if (skipped > 0) {
      notify("info", `已导入 ${imported} 个账号`, `${skipped} 个账号已存在，已跳过。`);
    } else {
      notify("ok", `已导入 ${imported} 个账号`, "域名已同步到本地。");
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="从配置文件导入"
      subtitle="读取 Spaceship 凭据 CSV；API Secret 只在服务端使用，不会返回前端。"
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
            {importing ? "导入中…" : `导入所选（${selectedRows.length}）`}
          </button>
        </div>
      }
    >
      <div className="import-body">
        <div className="import-path">
          <Icon name="fileDown" size={15} />
          <code>{path || "正在读取配置文件…"}</code>
        </div>

        {error ? (
          <div className="inline-error">
            <Icon name="alert" size={15} />
            <span>
              {error}
              <br />
              可通过环境变量 <code>DD_SPACESHIP_CONFIG</code> 指定其他 CSV 路径。
            </span>
          </div>
        ) : loading ? (
          <div className="import-loading">
            <Icon name="loader" size={15} className="spin" /> 正在读取配置…
          </div>
        ) : rows.length === 0 ? (
          <p className="field-help">配置文件中没有账号行。</p>
        ) : (
          <>
            <div className="import-summary">
              <span>{rows.length} 个账号</span>
              <span>{rows.filter((row) => row.existing).length} 个已导入</span>
              <span>{importable.length} 个可导入</span>
              {testing ? (
                <span className="testing">
                  <Icon name="loader" size={13} className="spin" /> 正在逐个检测
                </span>
              ) : null}
              {importing ? (
                <span>
                  导入进度 {progress.done}/{progress.total}
                </span>
              ) : null}
            </div>
            <div className="import-list">
              {rows.map((row) => {
                const state = status[row.row];
                const disabled =
                  row.existing ||
                  !row.hasCredentials ||
                  state?.phase === "imported" ||
                  state?.phase === "skipped" ||
                  busy;
                return (
                  <label className={`import-row ${row.existing ? "existing" : ""}`} key={row.row}>
                    <input
                      type="checkbox"
                      checked={selected.has(row.row)}
                      disabled={disabled}
                      onChange={() => toggle(row.row)}
                    />
                    <span className="import-row-copy">
                      <span className="import-row-label">{row.label}</span>
                      <span className="import-row-meta">
                        第 {row.row} 行 · {row.hasCredentials ? "凭据已提供" : "缺少凭据"}
                      </span>
                    </span>
                    <span
                      className={`import-row-status ${
                        state?.phase === "imported" && state.message
                          ? "warn"
                          : (state?.phase ?? "idle")
                      }`}
                    >
                      {state?.phase === "testing" || state?.phase === "importing" ? (
                        <Icon name="loader" size={13} className="spin" />
                      ) : null}
                      {rowStateLabel(row, state)}
                    </span>
                  </label>
                );
              })}
            </div>
            <p className="field-help">
              导入会创建可写账号并同步域名，不会自动执行 NS 变更。已存在的账号按标签跳过。
            </p>
          </>
        )}
      </div>
    </Dialog>
  );
}
