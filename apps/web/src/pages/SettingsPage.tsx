import { MAX_SKIP_FRESH_MINUTES, skipFreshMinutesSchema } from "@domain-dashboard/shared";
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useSettings, useUpdateSettings } from "../api/queries.js";
import { Dialog } from "../components/Dialog.js";
import { PageHeader } from "../components/PageHeader.js";
import { useToast } from "../components/ToastProvider.js";
import { Icon } from "../lib/icons.js";

type DraftValidation = { ok: true; value: number } | { ok: false; message: string };

const VALIDATION_MESSAGE = `请输入 0–${MAX_SKIP_FRESH_MINUTES} 的整数分钟。`;

function validateDraft(value: string): DraftValidation {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return { ok: false, message: VALIDATION_MESSAGE };
  const parsed = skipFreshMinutesSchema.safeParse(Number(trimmed));
  if (!parsed.success) return { ok: false, message: VALIDATION_MESSAGE };
  return { ok: true, value: parsed.data };
}

export function SettingsPage() {
  const settingsQuery = useSettings();
  const updateSettings = useUpdateSettings();
  const { notify } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const inputRef = useRef<HTMLInputElement>(null);
  const continueRef = useRef<HTMLButtonElement>(null);
  const [draftValue, setDraftValue] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [pendingPath, setPendingPath] = useState<string | null>(null);

  const savedValue = settingsQuery.data?.sync.skipFreshMinutes;
  const hasData = savedValue !== undefined;
  const saved = savedValue ?? 0;
  const draft = draftValue ?? (hasData ? String(saved) : "");
  const dirty = hasData && draftValue !== null && draftValue.trim() !== String(saved);
  const saving = updateSettings.isPending;

  useEffect(() => {
    if (!dirty) return;
    const message = "设置有未保存的更改，确定离开当前页面吗？";
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = message;
    };
    const handleClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const target = event.target;
      if (!(target instanceof Element)) return;
      const navButton = target.closest<HTMLElement>(".sidebar .nav-item[data-nav-path]");
      const anchor = target.closest<HTMLAnchorElement>("a[href]");
      let destination: string | null = null;
      if (navButton) {
        destination = navButton.dataset.navPath ?? null;
      } else if (anchor && !anchor.hasAttribute("download") && anchor.target !== "_blank") {
        const url = new URL(anchor.href, window.location.href);
        if (url.origin !== window.location.origin) return;
        if (url.pathname === location.pathname && url.search === location.search) return;
        destination = `${url.pathname}${url.search}${url.hash}`;
      }
      if (!destination) return;
      if (navButton && destination === location.pathname) return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      setPendingPath(destination);
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    document.addEventListener("click", handleClick, true);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      document.removeEventListener("click", handleClick, true);
    };
  }, [dirty, location.pathname, location.search]);

  function handleChange(value: string) {
    setDraftValue(value);
    if (fieldError) setFieldError(null);
    if (saveError) setSaveError(null);
  }

  function handleBlur() {
    if (draftValue === null || !hasData) return;
    const result = validateDraft(draft);
    if (!result.ok) {
      setFieldError(result.message);
      return;
    }
    setFieldError(null);
    if (result.value === saved) setDraftValue(null);
  }

  function resetDraft() {
    setDraftValue(null);
    setFieldError(null);
    setSaveError(null);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hasData || saving) return;
    const result = validateDraft(draft);
    if (!result.ok) {
      setFieldError(result.message);
      setSaveError(null);
      inputRef.current?.focus();
      return;
    }
    if (result.value === saved) {
      setDraftValue(null);
      setFieldError(null);
      return;
    }
    setFieldError(null);
    setSaveError(null);
    try {
      const next = await updateSettings.mutateAsync({
        sync: { skipFreshMinutes: result.value },
      });
      setDraftValue(null);
      const minutes = next.sync.skipFreshMinutes;
      notify(
        "ok",
        "设置已保存",
        minutes > 0
          ? `全量刷新将跳过最近 ${minutes} 分钟内已同步的账号。`
          : "全量刷新不再按近期同步时间跳过账号。",
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : "请稍后重试。";
      setSaveError(`保存失败：${message}`);
      notify("bad", "设置保存失败", message);
    }
  }

  function discardAndLeave() {
    if (!pendingPath) return;
    const path = pendingPath;
    setPendingPath(null);
    resetDraft();
    navigate(path);
  }

  return (
    <>
      <PageHeader
        title="设置"
        description="调整同步与运行参数；保存后对本实例所有设备和后续任务生效。"
      />

      {settingsQuery.isPending ? (
        <div className="settings-state card" role="status">
          <Icon name="loader" size={18} className="spin" />
          正在读取设置…
        </div>
      ) : settingsQuery.isError && !hasData ? (
        <div className="settings-state card">
          <span className="error-icon">
            <Icon name="alertCircle" size={20} />
          </span>
          <h2>设置加载失败</h2>
          <p>无法读取已保存的设置。已保存的数据不会受影响，请检查服务后重试。</p>
          <button
            className="btn btn-primary"
            type="button"
            onClick={() => void settingsQuery.refetch()}
          >
            <Icon name="refresh" size={15} /> 重试
          </button>
        </div>
      ) : (
        <form className="settings-panel" noValidate onSubmit={(event) => void handleSubmit(event)}>
          <div className="settings-panel-head">
            <span className="settings-panel-icon" aria-hidden="true">
              <Icon name="refresh" size={18} />
            </span>
            <div>
              <h2 id="settings-sync-title">同步</h2>
              <p>控制全量刷新如何跳过近期已同步的账号。</p>
            </div>
          </div>

          <div className="settings-panel-body">
            {settingsQuery.isError ? (
              <div className="alert alert-warning" role="status">
                <Icon name="alertCircle" size={16} />
                <div>
                  <strong>设置刷新失败</strong>，当前显示的是上次读取的值。
                  <button
                    className="btn-link"
                    type="button"
                    style={{ marginLeft: 8 }}
                    onClick={() => void settingsQuery.refetch()}
                  >
                    重试
                  </button>
                </div>
              </div>
            ) : null}

            <div className="field settings-field">
              <div className="field-head">
                <label htmlFor="settings-skip-fresh">
                  全量刷新跳过阈值
                  <span className="sr-only">（分钟）</span>
                </label>
                {dirty ? (
                  <span className="settings-saved">
                    已保存 <strong>{saved}</strong> 分钟
                  </span>
                ) : null}
              </div>
              <div
                className={`settings-number-field${fieldError ? " is-invalid" : ""}${saving ? " is-disabled" : ""}`}
              >
                <input
                  ref={inputRef}
                  id="settings-skip-fresh"
                  type="number"
                  min={0}
                  max={MAX_SKIP_FRESH_MINUTES}
                  step={5}
                  inputMode="numeric"
                  value={draft}
                  disabled={saving}
                  aria-invalid={fieldError ? "true" : undefined}
                  aria-describedby={
                    fieldError
                      ? "settings-skip-fresh-help settings-skip-fresh-error"
                      : "settings-skip-fresh-help"
                  }
                  onChange={(event) => handleChange(event.target.value)}
                  onBlur={handleBlur}
                />
                <span className="settings-unit" aria-hidden="true">
                  分钟
                </span>
              </div>
              {fieldError ? (
                <p className="field-error" id="settings-skip-fresh-error" role="alert">
                  {fieldError}
                </p>
              ) : null}
              <div className="settings-help" id="settings-skip-fresh-help">
                <p>
                  <strong>0</strong> 表示不跳过。上次成功同步在阈值内的账号，全量刷新时会跳过。
                </p>
                <p>仅对全量刷新生效；单账号同步、失败重试始终强制执行。</p>
                <p>保存后对本实例所有设备生效，并在下一次全量刷新时使用。</p>
              </div>
            </div>
          </div>

          <footer className="settings-savebar">
            <div
              className={`settings-save-status ${saveError ? "is-error" : dirty ? "is-dirty" : ""}`}
              role="status"
            >
              {saveError ? (
                <>
                  <Icon name="alertCircle" size={14} />
                  <span>{saveError}</span>
                </>
              ) : saving ? (
                <>
                  <Icon name="loader" size={14} className="spin" />
                  <span>正在保存设置…</span>
                </>
              ) : dirty ? (
                <>
                  <Icon name="info" size={14} />
                  <span>有未保存的更改；保存后在下一次全量刷新时生效。</span>
                </>
              ) : (
                <>
                  <Icon name="checkCircle" size={14} />
                  <span>当前设置已保存。</span>
                </>
              )}
            </div>
            <div className="settings-save-actions">
              <button
                className="btn btn-secondary"
                type="button"
                disabled={!dirty || saving}
                onClick={resetDraft}
              >
                撤销更改
              </button>
              <button
                className="btn btn-primary"
                type="submit"
                disabled={!dirty || saving}
                aria-busy={saving || undefined}
              >
                {saving ? (
                  <>
                    <Icon name="loader" size={15} className="spin" /> 保存中…
                  </>
                ) : (
                  "保存设置"
                )}
              </button>
            </div>
          </footer>
        </form>
      )}

      <Dialog
        open={pendingPath !== null}
        onClose={() => setPendingPath(null)}
        title="放弃未保存的更改？"
        subtitle="当前阈值草稿尚未保存。"
        width={420}
        initialFocusRef={continueRef}
        footer={
          <>
            <button className="btn btn-secondary" type="button" onClick={discardAndLeave}>
              放弃更改并离开
            </button>
            <button
              ref={continueRef}
              className="btn btn-primary"
              type="button"
              onClick={() => setPendingPath(null)}
            >
              继续编辑
            </button>
          </>
        }
      >
        <p>离开后本次修改将丢失，已保存的设置保持不变。</p>
      </Dialog>
    </>
  );
}
