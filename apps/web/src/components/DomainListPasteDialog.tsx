import {
  batchCount,
  type DomainMatchResponse,
  type DomainSummary,
  MAX_DOMAIN_MATCH,
  MAX_NAMESERVER_BATCH,
  MAX_NAMESERVER_SELECTION,
} from "@domain-dashboard/shared";
import { type ChangeEvent, useEffect, useMemo, useRef, useState } from "react";
import { ApiError } from "../api/client.js";
import { useMatchDomains } from "../api/queries.js";
import { extractFirstColumn, parseDomainList } from "../lib/domain-list.js";
import { Icon } from "../lib/icons.js";
import { Dialog } from "./Dialog.js";
import { LineNumberedTextarea } from "./LineNumberedTextarea.js";
import { useToast } from "./ToastProvider.js";

const MAX_DOMAIN_LIST_FILE_BYTES = 1024 * 1024;

export function DomainListPasteDialog({
  open,
  onClose,
  onApply,
  selectedIds,
}: {
  open: boolean;
  onClose: () => void;
  onApply: (domains: DomainSummary[], options: { replaceExisting: boolean }) => void;
  selectedIds: ReadonlySet<string>;
}) {
  const [text, setText] = useState("");
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [result, setResult] = useState<DomainMatchResponse | null>(null);
  const [error, setError] = useState("");
  const [sourceFile, setSourceFile] = useState<string | null>(null);
  const [sourceEdited, setSourceEdited] = useState(false);
  const [cleanupEnabled, setCleanupEnabled] = useState(true);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const applyButtonRef = useRef<HTMLButtonElement>(null);
  const backButtonRef = useRef<HTMLButtonElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const matchMutation = useMatchDomains();
  const { notify } = useToast();

  useEffect(() => {
    if (!open) return;
    setText("");
    setReplaceExisting(false);
    setResult(null);
    setError("");
    setSourceFile(null);
    setSourceEdited(false);
    setCleanupEnabled(true);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, [open]);

  useEffect(() => {
    if (open && !result) textareaRef.current?.focus();
  }, [open, result]);

  const parsed = useMemo(() => parseDomainList(text, cleanupEnabled), [text, cleanupEnabled]);
  const cleanedCount = parsed.cleanedNames.length;
  const ignoredCount = parsed.entries.filter((entry) => entry.cleaned === null).length;
  const previewEntries = useMemo(
    () => [...new Map(parsed.entries.map((entry) => [entry.raw, entry])).values()],
    [parsed.entries],
  );
  const overLimit = parsed.names.length > MAX_DOMAIN_MATCH;
  const canMatch = parsed.names.length > 0 && !overLimit && !matchMutation.isPending;

  const matched = result?.items ?? [];
  const selectable = matched.filter((domain) => domain.accountMode === "read_write");
  const readOnly = matched.filter((domain) => domain.accountMode !== "read_write");
  const alreadySelected = selectable.filter((domain) => selectedIds.has(domain.id)).length;
  const newCount = selectable.length - alreadySelected;
  const projected = replaceExisting ? selectable.length : selectedIds.size + newCount;
  const overBatch = projected > MAX_NAMESERVER_SELECTION;
  const projectedBatches = batchCount(projected);

  useEffect(() => {
    if (!result) return;
    if (selectable.length > 0) applyButtonRef.current?.focus();
    else backButtonRef.current?.focus();
  }, [result, selectable.length]);

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void importFile(file);
  }

  async function importFile(file: File) {
    if (file.size > MAX_DOMAIN_LIST_FILE_BYTES) {
      setError("文件超过 1 MB，请拆分后再导入。");
      return;
    }
    try {
      const raw = await file.text();
      const content = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
      const firstColumn = extractFirstColumn(content);
      setText(firstColumn);
      setSourceFile(file.name);
      setSourceEdited(false);
      setResult(null);
      setError(
        parseDomainList(firstColumn, cleanupEnabled).names.length === 0
          ? "文件中没有可匹配的域名。"
          : "",
      );
      textareaRef.current?.focus();
    } catch {
      setError("文件读取失败，请确认文件是 UTF-8 文本。");
    }
  }

  async function runMatch() {
    if (!canMatch) return;
    setError("");
    try {
      const response = await matchMutation.mutateAsync({
        names: parsed.names,
        normalize: cleanupEnabled,
      });
      setResult(response);
    } catch (matchError) {
      setError(matchError instanceof ApiError ? matchError.message : "匹配失败，请稍后重试。");
    }
  }

  function apply() {
    if (!result || selectable.length === 0 || overBatch) return;
    onApply(selectable, { replaceExisting });
    const detail = [
      result.missing.length > 0 ? `未找到 ${result.missing.length} 个` : "",
      readOnly.length > 0 ? `只读账号跳过 ${readOnly.length} 个` : "",
      projectedBatches > 1 ? `分 ${projectedBatches} 批执行` : "",
    ]
      .filter(Boolean)
      .join("；");
    notify("ok", `已勾选 ${selectable.length} 个域名`, detail || undefined);
    onClose();
  }

  const selectionToggle =
    selectedIds.size > 0 ? (
      <label className="check-row">
        <input
          type="checkbox"
          checked={replaceExisting}
          onChange={(event) => setReplaceExisting(event.target.checked)}
        />
        <span>先清空当前选择（当前已选 {selectedIds.size} 个）</span>
      </label>
    ) : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="按清单勾选域名"
      subtitle="粘贴或从文件导入域名清单；始终在本地数据库的全部域名中匹配，不受当前分类、搜索或筛选影响。"
      width={640}
      initialFocusRef={textareaRef}
      footer={
        result ? (
          <>
            <button
              ref={backButtonRef}
              className="btn btn-ghost"
              type="button"
              onClick={() => setResult(null)}
            >
              返回修改
            </button>
            <button
              ref={applyButtonRef}
              className="btn btn-primary"
              type="button"
              onClick={apply}
              disabled={selectable.length === 0 || overBatch}
            >
              <Icon name="check" size={14} /> 勾选 {selectable.length} 个
            </button>
          </>
        ) : (
          <>
            <button className="btn btn-ghost" type="button" onClick={onClose}>
              取消
            </button>
            <button
              className="btn btn-primary"
              type="button"
              onClick={() => void runMatch()}
              disabled={!canMatch}
            >
              {matchMutation.isPending ? (
                <>
                  <Icon name="loader" size={14} className="spin" /> 正在匹配…
                </>
              ) : (
                <>
                  <Icon name="search" size={14} /> 匹配域名
                </>
              )}
            </button>
          </>
        )
      }
    >
      {result ? (
        <div className="form-stack">
          <div className="callout">
            <Icon name="checkCircle" size={15} />
            <div>
              <strong>匹配结果</strong>
              <div className="meta-line" style={{ marginTop: 6 }}>
                输入{cleanupEnabled ? "清理" : "原始"}去重后 {parsed.names.length} 个；命中{" "}
                {matched.length} 个域名记录；可勾选 {selectable.length} 个
                {readOnly.length > 0 ? `；只读跳过 ${readOnly.length} 个` : ""}
                {result.missing.length > 0 ? `；未找到 ${result.missing.length} 个` : ""}。
              </div>
            </div>
          </div>
          {overBatch ? (
            <div className="alert alert-danger">
              <Icon name="alert" size={15} />
              <div>
                <strong>超过单次选择上限</strong>
                <br />
                勾选后将达到 {projected} 个，最多选择 {MAX_NAMESERVER_SELECTION}{" "}
                个域名；请先取消部分已选，或分多次导入。
              </div>
            </div>
          ) : projected > MAX_NAMESERVER_BATCH ? (
            <div className="callout">
              <Icon name="info" size={15} />
              <div>
                勾选后共 {projected} 个；超过 {MAX_NAMESERVER_BATCH} 个将分 {projectedBatches}{" "}
                批执行，每批执行前都会重新预览。
              </div>
            </div>
          ) : null}
          {result.missing.length > 0 ? (
            <details className="paste-result">
              <summary>查看未找到的 {result.missing.length} 个域名</summary>
              <div className="selected-domain-list">
                {result.missing.map((name) => (
                  <div className="selected-domain-row" key={name}>
                    <code>{name}</code>
                    <span>未找到</span>
                  </div>
                ))}
              </div>
            </details>
          ) : null}
          {selectable.length > 0 ? (
            <details className="paste-result">
              <summary>查看将勾选的 {selectable.length} 个域名</summary>
              <div className="selected-domain-list">
                {selectable.map((domain) => (
                  <div className="selected-domain-row" key={domain.id}>
                    <code>{domain.name}</code>
                    <span>{domain.accountLabel}</span>
                  </div>
                ))}
              </div>
            </details>
          ) : null}
          {readOnly.length > 0 ? (
            <details className="paste-result">
              <summary>查看只读账号的 {readOnly.length} 个域名</summary>
              <div className="selected-domain-list">
                {readOnly.map((domain) => (
                  <div className="selected-domain-row" key={domain.id}>
                    <code>{domain.name}</code>
                    <span>{domain.accountLabel} · 只读</span>
                  </div>
                ))}
              </div>
            </details>
          ) : null}
          {selectionToggle}
          <p className="meta-line">
            <Icon name="info" size={13} /> 勾选后共 {projected} 个；默认追加，不会改动未勾选的域名。
          </p>
        </div>
      ) : (
        <div className="form-stack">
          <div className="field">
            <div className="field-head">
              <label htmlFor="domain-list-input">域名清单</label>
              <div className="field-head-actions">
                {sourceFile ? (
                  <span className="meta-line" title={sourceFile}>
                    <Icon name="fileDown" size={13} /> 已读取 {sourceFile}（按首列提取）
                    {sourceEdited ? " · 已修改" : ""}
                  </span>
                ) : null}
                <button
                  className="btn btn-secondary btn-sm"
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={matchMutation.isPending}
                >
                  <Icon name="importFile" size={13} /> 从文件导入
                </button>
              </div>
            </div>
            <input ref={fileInputRef} type="file" hidden onChange={handleFileChange} />
            <LineNumberedTextarea
              id="domain-list-input"
              value={text}
              onChange={(value) => {
                setText(value);
                if (sourceFile) setSourceEdited(true);
                setResult(null);
                setError("");
              }}
              rows={10}
              textareaRef={textareaRef}
              placeholder={"example.com\nexample.net\nhttps://www.example.org/path"}
            />
            <p className="field-help">
              支持 .txt、.csv、.tsv、.conf
              等文本文件，不限制后缀；文件导入按每行第一列读取，自动识别
              Tab、逗号、分号或空白，多余列忽略。
              粘贴时可每行一个，也支持逗号、空格或制表符分隔；空行与 # 注释行跳过。
              启用清理后自动统一小写、去除首尾空白，并忽略 http(s)://、开头
              www.、路径、端口和末尾点。
            </p>
          </div>
          <label className="check-row">
            <input
              type="checkbox"
              checked={cleanupEnabled}
              onChange={(event) => {
                setCleanupEnabled(event.target.checked);
                setResult(null);
                setError("");
              }}
            />
            <span>
              <strong>启用清理</strong>
              <span className="subtle">
                （默认）统一小写并忽略协议、开头 www.、路径、端口和末尾点。
              </span>
            </span>
          </label>
          {parsed.entries.length > 0 ? (
            <div className="domain-list-preview">
              <div className="domain-list-preview-head">
                <div>
                  <strong>清理前后预览</strong>
                  <div className="meta-line">
                    清理前 {parsed.total} 条 → 清理后 {cleanedCount} 个
                    {ignoredCount > 0 ? ` · 无法规范化 ${ignoredCount} 条` : ""}
                  </div>
                </div>
                <span className={`preview-mode ${cleanupEnabled ? "on" : "off"}`}>
                  {cleanupEnabled ? "清理已启用" : "清理已关闭"}
                </span>
              </div>
              <div className="domain-list-preview-body">
                {previewEntries.map((entry) => (
                  <div className="domain-list-preview-row" key={entry.raw}>
                    <code className="preview-raw" title={entry.raw}>
                      {entry.raw}
                    </code>
                    <Icon name="arrowRight" size={12} />
                    {entry.cleaned ? (
                      <code className="preview-clean" title={entry.cleaned}>
                        {entry.cleaned}
                      </code>
                    ) : (
                      <span className="preview-ignored">无法规范化</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ) : null}
          {!cleanupEnabled ? (
            <div className="callout">
              <Icon name="info" size={14} /> 清理已关闭：匹配使用原始输入；协议、开头
              www.、路径、端口和大小写都不会自动处理。
            </div>
          ) : null}
          <p className="meta-line" style={overLimit ? { color: "var(--c-danger)" } : undefined}>
            <Icon name={overLimit ? "alert" : "info"} size={13} /> 共 {parsed.total} 条 ·{" "}
            {cleanupEnabled ? "清理" : "原始"}去重后 {parsed.names.length} 个
            {parsed.duplicates > 0 ? ` · 重复 ${parsed.duplicates} 个` : ""}
            {ignoredCount > 0 ? ` · 无法规范化 ${ignoredCount} 条` : ""} · 匹配上限{" "}
            {MAX_DOMAIN_MATCH} 个 · 单次最多选择 {MAX_NAMESERVER_SELECTION} 个
          </p>
          {overLimit ? (
            <div className="inline-error">
              <Icon name="alert" size={15} />
              <span>超过单次匹配上限 {MAX_DOMAIN_MATCH} 个，请分批粘贴或拆分文件。</span>
            </div>
          ) : null}
          {error ? (
            <div className="inline-error">
              <Icon name="alert" size={15} />
              <span>{error}</span>
            </div>
          ) : null}
          {selectionToggle}
        </div>
      )}
    </Dialog>
  );
}
