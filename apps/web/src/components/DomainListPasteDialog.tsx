import {
  type DomainMatchResponse,
  type DomainSummary,
  MAX_DOMAIN_MATCH,
  MAX_NAMESERVER_BATCH,
} from "@domain-dashboard/shared";
import { useEffect, useMemo, useRef, useState } from "react";
import { ApiError } from "../api/client.js";
import { useMatchDomains } from "../api/queries.js";
import { parseDomainList } from "../lib/domain-list.js";
import { Icon } from "../lib/icons.js";
import { Dialog } from "./Dialog.js";
import { LineNumberedTextarea } from "./LineNumberedTextarea.js";
import { useToast } from "./ToastProvider.js";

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
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const applyButtonRef = useRef<HTMLButtonElement>(null);
  const backButtonRef = useRef<HTMLButtonElement>(null);
  const matchMutation = useMatchDomains();
  const { notify } = useToast();

  useEffect(() => {
    if (!open) return;
    setText("");
    setReplaceExisting(false);
    setResult(null);
    setError("");
  }, [open]);

  useEffect(() => {
    if (open && !result) textareaRef.current?.focus();
  }, [open, result]);

  const parsed = useMemo(() => parseDomainList(text), [text]);
  const overLimit = parsed.names.length > MAX_DOMAIN_MATCH;
  const canMatch = parsed.names.length > 0 && !overLimit && !matchMutation.isPending;

  const matched = result?.items ?? [];
  const selectable = matched.filter((domain) => domain.accountMode === "read_write");
  const readOnly = matched.filter((domain) => domain.accountMode !== "read_write");
  const alreadySelected = selectable.filter((domain) => selectedIds.has(domain.id)).length;
  const newCount = selectable.length - alreadySelected;
  const projected = replaceExisting ? selectable.length : selectedIds.size + newCount;
  const overBatch = projected > MAX_NAMESERVER_BATCH;

  useEffect(() => {
    if (!result) return;
    if (selectable.length > 0) applyButtonRef.current?.focus();
    else backButtonRef.current?.focus();
  }, [result, selectable.length]);

  async function runMatch() {
    if (!canMatch) return;
    setError("");
    try {
      const response = await matchMutation.mutateAsync({ names: parsed.names });
      setResult(response);
    } catch (matchError) {
      setError(matchError instanceof ApiError ? matchError.message : "匹配失败，请稍后重试。");
    }
  }

  function apply() {
    if (!result || selectable.length === 0) return;
    onApply(selectable, { replaceExisting });
    const detail = [
      result.missing.length > 0 ? `未找到 ${result.missing.length} 个` : "",
      readOnly.length > 0 ? `只读账号跳过 ${readOnly.length} 个` : "",
      overBatch ? `超过单次变更上限 ${MAX_NAMESERVER_BATCH} 个` : "",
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
      title="粘贴域名清单"
      subtitle="每行一个域名，也支持逗号或空格分隔。只匹配本地数据库中的域名，不受当前筛选影响。"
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
              disabled={selectable.length === 0}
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
                输入去重后 {parsed.names.length} 个；命中 {matched.length} 个域名记录；可勾选{" "}
                {selectable.length} 个
                {readOnly.length > 0 ? `；只读跳过 ${readOnly.length} 个` : ""}
                {result.missing.length > 0 ? `；未找到 ${result.missing.length} 个` : ""}。
              </div>
            </div>
          </div>
          {overBatch ? (
            <div className="alert alert-danger">
              <Icon name="alert" size={15} />
              <div>
                <strong>超过单次变更上限</strong>
                <br />
                勾选后将达到 {projected} 个，NS 向导最多允许 {MAX_NAMESERVER_BATCH} 个。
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
            <label htmlFor="paste-domain-list">域名清单</label>
            <LineNumberedTextarea
              id="paste-domain-list"
              value={text}
              onChange={(value) => {
                setText(value);
                setResult(null);
                setError("");
              }}
              rows={10}
              textareaRef={textareaRef}
              placeholder={"example.com\nexample.net\nhttps://example.org/path"}
            />
            <p className="field-help">
              支持大小写、末尾点、协议和路径；空行与 <code>#</code> 注释会被忽略。
            </p>
          </div>
          <p className="meta-line" style={overLimit ? { color: "var(--c-danger)" } : undefined}>
            <Icon name={overLimit ? "alert" : "info"} size={13} /> 共 {parsed.total} 个 · 去重后{" "}
            {parsed.names.length} 个{parsed.duplicates > 0 ? ` · 重复 ${parsed.duplicates} 个` : ""}{" "}
            · 上限 {MAX_DOMAIN_MATCH} 个
          </p>
          {overLimit ? (
            <div className="inline-error">
              <Icon name="alert" size={15} />
              <span>超过单次匹配上限 {MAX_DOMAIN_MATCH} 个，请分批粘贴。</span>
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
