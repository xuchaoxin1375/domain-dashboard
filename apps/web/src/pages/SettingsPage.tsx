import {
  DEFAULT_IGNORE_AUTH_FAILED_ACCOUNTS,
  DEFAULT_LIST_PAGE_SIZE,
  DEFAULT_WHOIS_CONCURRENCY,
  LIST_PAGE_SIZE_OPTIONS,
  type ListPageSize,
  MAX_SKIP_FRESH_MINUTES,
  MAX_WHOIS_CONCURRENCY,
  type SettingsUpdate,
  skipFreshMinutesSchema,
  whoisConcurrencySchema,
} from "@domain-dashboard/shared";
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useAccountImportList, useSettings, useUpdateSettings } from "../api/queries.js";
import { AccountImportFilePreview } from "../components/AccountImportFilePreview.js";
import { Dialog } from "../components/Dialog.js";
import { DirectoryValidationFeedback } from "../components/DirectoryValidationFeedback.js";
import { PageHeader } from "../components/PageHeader.js";
import { useToast } from "../components/ToastProvider.js";
import { hasDesktopDirectoryPicker, pickDesktopDirectory } from "../lib/desktop-directory.js";
import { Icon } from "../lib/icons.js";
import { isListPageSize } from "../lib/list-page-size.js";
import {
  type DirectoryValidationOutcome,
  isDirectoryValidationInvalid,
  useAccountDirectoryValidation,
} from "../lib/use-account-directory-validation.js";

type DraftValidation = { ok: true; value: number } | { ok: false; message: string };
type SettingsGroup = "sync" | "domains" | "lists" | "whois" | "accounts";

const VALIDATION_MESSAGE = `请输入 0–${MAX_SKIP_FRESH_MINUTES} 的整数分钟。`;
const WHOIS_CONCURRENCY_MESSAGE = `请输入 1–${MAX_WHOIS_CONCURRENCY} 的整数并发数。`;

function validateDraft(value: string): DraftValidation {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return { ok: false, message: VALIDATION_MESSAGE };
  const parsed = skipFreshMinutesSchema.safeParse(Number(trimmed));
  if (!parsed.success) return { ok: false, message: VALIDATION_MESSAGE };
  return { ok: true, value: parsed.data };
}

function validateWhoisDraft(value: string): DraftValidation {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return { ok: false, message: WHOIS_CONCURRENCY_MESSAGE };
  const parsed = whoisConcurrencySchema.safeParse(Number(trimmed));
  if (!parsed.success || String(parsed.data) !== trimmed) {
    return { ok: false, message: WHOIS_CONCURRENCY_MESSAGE };
  }
  return { ok: true, value: parsed.data };
}

export function SettingsPage() {
  const settingsQuery = useSettings();
  const updateSettings = useUpdateSettings();
  const { notify } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const inputRef = useRef<HTMLInputElement>(null);
  const whoisInputRef = useRef<HTMLInputElement>(null);
  const accountsInputRef = useRef<HTMLInputElement>(null);
  const continueRef = useRef<HTMLButtonElement>(null);
  const [activeGroup, setActiveGroup] = useState<SettingsGroup>("sync");
  const [draftValue, setDraftValue] = useState<string | null>(null);
  const [domainsDraftValue, setDomainsDraftValue] = useState<boolean | null>(null);
  const [listsDraftValue, setListsDraftValue] = useState<ListPageSize | null>(null);
  const [whoisDraftValue, setWhoisDraftValue] = useState<string | null>(null);
  const [accountsDraftValue, setAccountsDraftValue] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [whoisError, setWhoisError] = useState<string | null>(null);
  const [accountsError, setAccountsError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [pendingPath, setPendingPath] = useState<string | null>(null);
  const [openingPicker, setOpeningPicker] = useState(false);
  const [checkingBeforeSave, setCheckingBeforeSave] = useState(false);
  const directoryValidation = useAccountDirectoryValidation();
  const importListQuery = useAccountImportList(activeGroup === "accounts");
  const nativePickerAvailable = hasDesktopDirectoryPicker();

  const savedValue = settingsQuery.data?.sync.skipFreshMinutes;
  const savedDomainsValue = settingsQuery.data?.domains.ignoreAuthFailedAccounts;
  const savedListsValue = settingsQuery.data?.lists.defaultPageSize;
  const savedWhoisValue = settingsQuery.data?.whois.concurrency;
  const savedAccountsDirectory = settingsQuery.data?.accounts.directory;
  const hasData =
    savedValue !== undefined &&
    savedDomainsValue !== undefined &&
    savedListsValue !== undefined &&
    savedWhoisValue !== undefined &&
    savedAccountsDirectory !== undefined;
  const saved = savedValue ?? 0;
  const savedDomains = savedDomainsValue ?? DEFAULT_IGNORE_AUTH_FAILED_ACCOUNTS;
  const savedLists = savedListsValue ?? DEFAULT_LIST_PAGE_SIZE;
  const savedWhois = savedWhoisValue ?? DEFAULT_WHOIS_CONCURRENCY;
  const savedAccounts = savedAccountsDirectory ?? "";
  const draft = draftValue ?? (hasData ? String(saved) : "");
  const domainsDraft = domainsDraftValue ?? savedDomains;
  const listsDraft = listsDraftValue ?? savedLists;
  const whoisDraft = whoisDraftValue ?? (hasData ? String(savedWhois) : "");
  const accountsDraft = accountsDraftValue ?? (hasData ? savedAccounts : "");
  const syncDirty = hasData && draftValue !== null && draftValue.trim() !== String(saved);
  const domainsDirty = hasData && domainsDraftValue !== null && domainsDraftValue !== savedDomains;
  const listsDirty = hasData && listsDraftValue !== null && listsDraftValue !== savedLists;
  const whoisDirty =
    hasData && whoisDraftValue !== null && whoisDraft.trim() !== String(savedWhois);
  const accountsDirty =
    hasData && accountsDraftValue !== null && accountsDraftValue.trim() !== savedAccounts;
  const dirty = syncDirty || domainsDirty || listsDirty || whoisDirty || accountsDirty;
  const updateSaving = updateSettings.isPending;
  const saving = updateSaving || checkingBeforeSave;
  const accountsFeedbackInvalid =
    Boolean(accountsError) || isDirectoryValidationInvalid(directoryValidation.state);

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

  function handleDomainsChange(checked: boolean) {
    setDomainsDraftValue(checked === savedDomains ? null : checked);
    if (saveError) setSaveError(null);
  }

  function handleListsChange(value: string) {
    const parsed = Number(value);
    if (!isListPageSize(parsed)) return;
    setListsDraftValue(parsed === savedLists ? null : parsed);
    if (saveError) setSaveError(null);
  }

  function handleWhoisChange(value: string) {
    setWhoisDraftValue(value);
    if (whoisError) setWhoisError(null);
    if (saveError) setSaveError(null);
  }

  function handleWhoisBlur() {
    if (whoisDraftValue === null || !hasData) return;
    const result = validateWhoisDraft(whoisDraft);
    if (!result.ok) {
      setWhoisError(result.message);
      return;
    }
    setWhoisError(null);
    if (result.value === savedWhois) setWhoisDraftValue(null);
  }

  function handleAccountsChange(value: string) {
    setAccountsDraftValue(value);
    if (accountsError) setAccountsError(null);
    if (saveError) setSaveError(null);
    directoryValidation.scheduleValidation(value);
  }

  function handleAccountsBlur() {
    if (saving) return;
    if (accountsError) setAccountsError(null);
    void directoryValidation.validateNow(accountsDraft);
  }

  async function pickNativeDirectory() {
    if (saving || openingPicker) return;
    setAccountsError(null);
    if (saveError) setSaveError(null);
    setOpeningPicker(true);
    try {
      const startPath =
        directoryValidation.state.phase === "valid" &&
        directoryValidation.state.value === accountsDraft
          ? directoryValidation.state.result.directory
          : savedAccounts;
      const picked = await pickDesktopDirectory(startPath || undefined);
      if (!picked) return;
      setAccountsDraftValue(picked);
      setAccountsError(null);
      if (saveError) setSaveError(null);
      void directoryValidation.validateNow(picked);
      window.setTimeout(() => accountsInputRef.current?.focus(), 0);
    } catch {
      setAccountsError("无法打开系统目录选择窗口，请手动输入路径。");
    } finally {
      setOpeningPicker(false);
    }
  }

  function resetDraft() {
    setDraftValue(null);
    setDomainsDraftValue(null);
    setListsDraftValue(null);
    setWhoisDraftValue(null);
    setAccountsDraftValue(null);
    setFieldError(null);
    setWhoisError(null);
    setAccountsError(null);
    setSaveError(null);
    setOpeningPicker(false);
    directoryValidation.reset();
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hasData || saving || openingPicker) return;
    const result = validateDraft(draft);
    if (!result.ok) {
      setFieldError(result.message);
      setSaveError(null);
      setActiveGroup("sync");
      window.requestAnimationFrame(() => inputRef.current?.focus());
      return;
    }
    setFieldError(null);
    setSaveError(null);
    setAccountsError(null);
    const whoisResult = validateWhoisDraft(whoisDraft);
    if (!whoisResult.ok) {
      setWhoisError(whoisResult.message);
      setActiveGroup("whois");
      window.requestAnimationFrame(() => whoisInputRef.current?.focus());
      return;
    }
    setWhoisError(null);
    const update: SettingsUpdate = {};
    if (result.value !== saved) update.sync = { skipFreshMinutes: result.value };
    if (domainsDraftValue !== null && domainsDraftValue !== savedDomains) {
      update.domains = { ignoreAuthFailedAccounts: domainsDraftValue };
    }
    if (listsDirty) update.lists = { defaultPageSize: listsDraft };
    if (whoisDirty || whoisResult.value !== savedWhois) {
      update.whois = { concurrency: whoisResult.value };
    }
    if (accountsDirty) {
      setCheckingBeforeSave(true);
      let outcome: DirectoryValidationOutcome;
      try {
        outcome = await directoryValidation.validateNow(accountsDraft);
      } finally {
        setCheckingBeforeSave(false);
      }
      if (!outcome.valid) {
        if (outcome.stale && outcome.message) setAccountsError(outcome.message);
        setActiveGroup("accounts");
        window.setTimeout(() => accountsInputRef.current?.focus(), 0);
        return;
      }
      update.accounts = { directory: accountsDraft.trim() };
    }
    if (!update.sync && !update.domains && !update.lists && !update.whois && !update.accounts) {
      setDraftValue(null);
      setDomainsDraftValue(null);
      setListsDraftValue(null);
      setWhoisDraftValue(null);
      setAccountsDraftValue(null);
      setFieldError(null);
      setWhoisError(null);
      setAccountsError(null);
      directoryValidation.reset();
      return;
    }
    try {
      const next = await updateSettings.mutateAsync(update);
      setDraftValue(null);
      setDomainsDraftValue(null);
      setListsDraftValue(null);
      setWhoisDraftValue(null);
      setAccountsDraftValue(null);
      setWhoisError(null);
      directoryValidation.reset();
      setAccountsError(null);
      const messages: string[] = [];
      if (update.sync) {
        const minutes = next.sync.skipFreshMinutes;
        messages.push(
          minutes > 0
            ? `全量刷新将跳过最近 ${minutes} 分钟内已同步的账号。`
            : "全量刷新不再按近期同步时间跳过账号。",
        );
      }
      if (update.domains) {
        messages.push(
          next.domains.ignoreAuthFailedAccounts
            ? "默认统计已忽略账号认证失败账号，只计入活跃账号下的域名。"
            : "默认统计已重新纳入账号认证失败账号。",
        );
      }
      if (update.lists) {
        messages.push(`分页列表默认每页显示 ${next.lists.defaultPageSize} 条。`);
      }
      if (update.whois) {
        messages.push(`后续新建批量查询任务将使用 ${next.whois.concurrency} 个并发。`);
      }
      if (update.accounts) {
        messages.push(`账号配置文件目录已更新为 ${next.accounts.directory}。`);
      }
      notify("ok", "设置已保存", messages.join(" "));
    } catch (error) {
      const message = error instanceof Error ? error.message : "请稍后重试。";
      setSaveError(`保存失败：${message}`);
      if (update.accounts) {
        setAccountsError(message);
        setActiveGroup("accounts");
      }
      if (update.whois) {
        setWhoisError(message);
        setActiveGroup("whois");
      }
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
        <form className="settings-layout" noValidate onSubmit={(event) => void handleSubmit(event)}>
          <nav className="settings-nav" aria-label="设置分组">
            <button
              className="settings-nav-item"
              type="button"
              aria-current={activeGroup === "sync" ? "page" : undefined}
              onClick={() => setActiveGroup("sync")}
            >
              <Icon name="refresh" size={17} />
              <span>
                <strong>同步</strong>
                <span>全量刷新跳过阈值</span>
              </span>
            </button>
            <button
              className="settings-nav-item"
              type="button"
              aria-current={activeGroup === "domains" ? "page" : undefined}
              onClick={() => setActiveGroup("domains")}
            >
              <Icon name="globe" size={17} />
              <span>
                <strong>域名统计</strong>
                <span>默认统计范围</span>
              </span>
            </button>
            <button
              className="settings-nav-item"
              type="button"
              aria-current={activeGroup === "lists" ? "page" : undefined}
              onClick={() => setActiveGroup("lists")}
            >
              <Icon name="columns" size={17} />
              <span>
                <strong>列表显示</strong>
                <span>默认列表项目数</span>
              </span>
            </button>
            <button
              className="settings-nav-item"
              type="button"
              aria-current={activeGroup === "whois" ? "page" : undefined}
              onClick={() => setActiveGroup("whois")}
            >
              <Icon name="search" size={17} />
              <span>
                <strong>注册局查询</strong>
                <span>批量查询并发数</span>
              </span>
            </button>
            <button
              className="settings-nav-item"
              type="button"
              aria-current={activeGroup === "accounts" ? "page" : undefined}
              onClick={() => setActiveGroup("accounts")}
            >
              <Icon name="folder" size={17} />
              <span>
                <strong>账号配置</strong>
                <span>配置文件目录与预览</span>
              </span>
            </button>
          </nav>

          <section
            className="settings-panel"
            aria-labelledby={
              activeGroup === "sync"
                ? "settings-sync-title"
                : activeGroup === "domains"
                  ? "settings-domains-title"
                  : activeGroup === "lists"
                    ? "settings-lists-title"
                    : activeGroup === "whois"
                      ? "settings-whois-title"
                      : "settings-accounts-title"
            }
          >
            {activeGroup === "sync" ? (
              <div className="settings-panel-head">
                <span className="settings-panel-icon" aria-hidden="true">
                  <Icon name="refresh" size={18} />
                </span>
                <div>
                  <h2 id="settings-sync-title">同步</h2>
                  <p>控制全量刷新如何跳过近期已同步的账号。</p>
                </div>
              </div>
            ) : activeGroup === "domains" ? (
              <div className="settings-panel-head">
                <span className="settings-panel-icon" aria-hidden="true">
                  <Icon name="globe" size={18} />
                </span>
                <div>
                  <h2 id="settings-domains-title">域名统计</h2>
                  <p>控制默认统计范围与忽略规则。</p>
                </div>
              </div>
            ) : activeGroup === "lists" ? (
              <div className="settings-panel-head">
                <span className="settings-panel-icon" aria-hidden="true">
                  <Icon name="columns" size={18} />
                </span>
                <div>
                  <h2 id="settings-lists-title">列表显示</h2>
                  <p>控制分页列表默认每页显示的项目数。</p>
                </div>
              </div>
            ) : activeGroup === "whois" ? (
              <div className="settings-panel-head">
                <span className="settings-panel-icon" aria-hidden="true">
                  <Icon name="search" size={18} />
                </span>
                <div>
                  <h2 id="settings-whois-title">注册局查询</h2>
                  <p>控制批量注册局查询的并行并发数。</p>
                </div>
              </div>
            ) : (
              <div className="settings-panel-head">
                <span className="settings-panel-icon" aria-hidden="true">
                  <Icon name="folder" size={18} />
                </span>
                <div>
                  <h2 id="settings-accounts-title">账号配置</h2>
                  <p>设置账号配置文件目录，并按文件预览解析结果。</p>
                </div>
              </div>
            )}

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

              {activeGroup === "sync" ? (
                <div className="field settings-field">
                  <div className="field-head">
                    <label htmlFor="settings-skip-fresh">
                      全量刷新跳过阈值
                      <span className="sr-only">（分钟）</span>
                    </label>
                    {syncDirty ? (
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
              ) : activeGroup === "domains" ? (
                <div className="field settings-field">
                  <div className="field-head">
                    <label htmlFor="settings-ignore-auth-failed">忽略认证失败账号</label>
                    {domainsDirty ? (
                      <span className="settings-saved">
                        已保存 <strong>{savedDomains ? "开启" : "关闭"}</strong>
                      </span>
                    ) : null}
                  </div>
                  <div className="settings-check-control">
                    <input
                      id="settings-ignore-auth-failed"
                      type="checkbox"
                      checked={domainsDraft}
                      disabled={saving}
                      aria-describedby="settings-ignore-auth-failed-help"
                      onChange={(event) => handleDomainsChange(event.target.checked)}
                    />
                    <label htmlFor="settings-ignore-auth-failed">
                      {domainsDraft ? "已开启" : "已关闭"}
                    </label>
                  </div>
                  <div className="settings-help" id="settings-ignore-auth-failed-help">
                    <p>
                      开启（默认）：概览默认统计、侧栏域名数、域名默认列表与计数、账号页摘要、默认导出和名称服务器候选都不计入账号认证失败账号及其全部域名（含被停止解析等状态）。
                    </p>
                    <p>这些域名仍可在域名分类中选择“账号认证失败”或“全部域名”查看、筛选与导出。</p>
                    <p>
                      关闭后，默认口径改为全部本地域名，重新纳入这些账号；不会删除数据，也不改变同步。
                    </p>
                  </div>
                </div>
              ) : activeGroup === "lists" ? (
                <div className="field settings-field">
                  <div className="field-head">
                    <label htmlFor="settings-default-page-size">默认列表项目数</label>
                    {listsDirty ? (
                      <span className="settings-saved">
                        已保存 <strong>{savedLists}</strong> 条
                      </span>
                    ) : null}
                  </div>
                  <div
                    className={`settings-number-field settings-select-field${saving ? " is-disabled" : ""}`}
                  >
                    <select
                      id="settings-default-page-size"
                      value={listsDraft}
                      disabled={saving}
                      aria-describedby="settings-default-page-size-help"
                      onChange={(event) => handleListsChange(event.target.value)}
                    >
                      {LIST_PAGE_SIZE_OPTIONS.map((size) => (
                        <option key={size} value={size}>
                          {size}
                        </option>
                      ))}
                    </select>
                    <span className="settings-unit" aria-hidden="true">
                      条 / 页
                    </span>
                  </div>
                  <div className="settings-help" id="settings-default-page-size-help">
                    <p>
                      新打开的分页列表默认每页显示 <strong>{listsDraft}</strong> 条；首次使用默认 50
                      条。
                    </p>
                    <p>
                      适用于域名、账号、批次历史与逐域名结果、NS 候选域名和 OpenProvider
                      账单等分页列表。
                    </p>
                    <p>
                      在单个列表底部切换“每页”只影响当次查看，不会修改这里的默认值；保存后对本实例所有设备生效。
                    </p>
                  </div>
                </div>
              ) : activeGroup === "whois" ? (
                <div className="field settings-field">
                  <div className="field-head">
                    <label htmlFor="settings-whois-concurrency">批量查询并发数</label>
                    {whoisDirty ? (
                      <span className="settings-saved">
                        已保存 <strong>{savedWhois}</strong> 个并发
                      </span>
                    ) : null}
                  </div>
                  <div
                    className={`settings-number-field${whoisError ? " is-invalid" : ""}${saving ? " is-disabled" : ""}`}
                  >
                    <input
                      ref={whoisInputRef}
                      id="settings-whois-concurrency"
                      type="number"
                      min={1}
                      max={MAX_WHOIS_CONCURRENCY}
                      step={1}
                      inputMode="numeric"
                      value={whoisDraft}
                      disabled={saving}
                      aria-invalid={whoisError ? "true" : undefined}
                      aria-describedby={
                        whoisError
                          ? "settings-whois-concurrency-help settings-whois-concurrency-error"
                          : "settings-whois-concurrency-help"
                      }
                      onChange={(event) => handleWhoisChange(event.target.value)}
                      onBlur={handleWhoisBlur}
                    />
                    <span className="settings-unit" aria-hidden="true">
                      并发
                    </span>
                  </div>
                  {whoisError ? (
                    <p className="field-error" id="settings-whois-concurrency-error" role="alert">
                      {whoisError}
                    </p>
                  ) : null}
                  <div className="settings-help" id="settings-whois-concurrency-help">
                    <p>
                      新建批量查询任务时读取；运行中任务与重试沿用创建时的并发数。默认 2，可选范围为
                      1–{MAX_WHOIS_CONCURRENCY}。
                    </p>
                    <p>提高并发会增加注册局限流与超时风险；保存后仅对后续新建任务生效。</p>
                    <p>
                      当前设置为 <strong>{whoisDraft || "—"}</strong> 个并发；本实例所有设备共用。
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  <div className="field settings-field">
                    <div className="field-head">
                      <label htmlFor="settings-accounts-directory">配置文件目录</label>
                      {accountsDirty ? (
                        <span className="settings-saved">
                          已保存 <strong>{savedAccounts}</strong>
                        </span>
                      ) : null}
                    </div>
                    <div className="settings-path-field">
                      <input
                        ref={accountsInputRef}
                        id="settings-accounts-directory"
                        type="text"
                        value={accountsDraft}
                        disabled={saving}
                        spellCheck={false}
                        placeholder="例如 C:/Users/.../deploy_configs/domain_accounts 或 ~/Desktop/..."
                        aria-invalid={accountsFeedbackInvalid ? "true" : undefined}
                        aria-describedby="settings-accounts-directory-feedback settings-accounts-directory-help"
                        onChange={(event) => handleAccountsChange(event.target.value)}
                        onBlur={handleAccountsBlur}
                      />
                      {nativePickerAvailable ? (
                        <button
                          className="btn btn-secondary"
                          type="button"
                          disabled={saving || openingPicker}
                          onClick={() => void pickNativeDirectory()}
                        >
                          <Icon
                            name={openingPicker ? "loader" : "folder"}
                            size={14}
                            className={openingPicker ? "spin" : undefined}
                          />
                          {openingPicker ? "正在打开…" : "选择目录"}
                        </button>
                      ) : null}
                    </div>
                    <DirectoryValidationFeedback
                      id="settings-accounts-directory-feedback"
                      state={directoryValidation.state}
                      serverError={accountsError}
                      onRetry={() => {
                        setAccountsError(null);
                        void directoryValidation.validateNow(accountsDraft);
                      }}
                    />
                    <div className="settings-help" id="settings-accounts-directory-help">
                      <p>账号凭据目录是唯一配置真源；这里的路径用于“同步账号配置”和下方预览。</p>
                      <p>
                        支持绝对路径、相对仓库根目录的路径与 <code>~</code> 展开。
                      </p>
                      <p>
                        {nativePickerAvailable
                          ? "可点击“选择目录”调起系统文件夹选择窗口并回填路径；选择后仍需保存。"
                          : "当前通过浏览器访问，浏览器不会向网页提供本机目录的完整路径，请手动输入路径；在 Electron 桌面端可使用“选择目录”调起系统窗口。"}
                      </p>
                      <p>输入或失焦后会实时校验目录是否存在且可读取；无效路径不能保存。</p>
                      <p>
                        未在此保存时回退到环境变量 <code>DD_ACCOUNTS_DIR</code> 或默认目录。
                      </p>
                    </div>
                  </div>

                  <div className="settings-preview">
                    <div className="settings-preview-head">
                      <div>
                        <h3>配置文件预览</h3>
                        <p>按文件查看已保存目录中的 CSV 解析结果；不显示任何凭据。</p>
                      </div>
                      <button
                        className="btn btn-secondary btn-sm"
                        type="button"
                        disabled={importListQuery.isFetching}
                        onClick={() => void importListQuery.refetch()}
                      >
                        <Icon
                          name={importListQuery.isFetching ? "loader" : "refresh"}
                          size={13}
                          className={importListQuery.isFetching ? "spin" : undefined}
                        />
                        刷新
                      </button>
                    </div>
                    {accountsDirty ? (
                      <p className="field-help">
                        当前目录修改尚未保存，下面预览的是已保存目录：{savedAccounts}
                      </p>
                    ) : null}
                    {importListQuery.isPending ? (
                      <div className="import-loading">
                        <Icon name="loader" size={15} className="spin" /> 正在读取配置文件…
                      </div>
                    ) : importListQuery.isError ? (
                      <div className="inline-error">
                        <Icon name="alert" size={15} />
                        <span>
                          {importListQuery.error instanceof Error
                            ? importListQuery.error.message
                            : "无法读取配置目录。"}
                        </span>
                      </div>
                    ) : importListQuery.data ? (
                      <AccountImportFilePreview data={importListQuery.data} />
                    ) : null}
                  </div>
                </>
              )}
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
                ) : checkingBeforeSave ? (
                  <>
                    <Icon name="loader" size={14} className="spin" />
                    <span>正在校验配置文件目录…</span>
                  </>
                ) : updateSaving ? (
                  <>
                    <Icon name="loader" size={14} className="spin" />
                    <span>正在保存设置…</span>
                  </>
                ) : dirty ? (
                  <>
                    <Icon name="info" size={14} />
                    <span>有未保存的更改；保存后对本实例所有设备生效。</span>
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
          </section>
        </form>
      )}

      <Dialog
        open={pendingPath !== null}
        onClose={() => setPendingPath(null)}
        title="放弃未保存的更改？"
        subtitle="当前设置草稿尚未保存。"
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
