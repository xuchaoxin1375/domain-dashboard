import {
  ACCOUNT_MODES,
  type AccountMode,
  type AccountSummary,
  type AccountTestResult,
  PROVIDER_AVAILABILITY,
  PROVIDER_CREDENTIAL_KIND,
  PROVIDER_INTEGRATIONS,
  PROVIDER_LABELS,
  PROVIDERS,
} from "@domain-dashboard/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ApiError, testConnection } from "../api/client.js";
import {
  useAccounts,
  useCreateAccount,
  useSyncAccount,
  useTestAccount,
  useUpdateAccount,
} from "../api/queries.js";
import { Dialog } from "../components/Dialog.js";
import { LoadingScreen } from "../components/LoadingScreen.js";
import { PageHeader } from "../components/PageHeader.js";
import { ProviderBadge } from "../components/ProviderBadge.js";
import { SpaceshipImportDialog } from "../components/SpaceshipImportDialog.js";
import { useToast } from "../components/ToastProvider.js";
import { accountDataLabel } from "../lib/accounts.js";
import { relativeTime } from "../lib/format.js";
import { Icon } from "../lib/icons.js";

interface AccountForm {
  provider: AccountSummary["provider"];
  label: string;
  mode: AccountMode;
  apiKey: string;
  apiSecret: string;
  writeConfirm: boolean;
  testStatus: "idle" | "testing" | "ok" | "error";
  test: AccountTestResult | null;
}

function emptyForm(): AccountForm {
  return {
    provider: "spaceship",
    label: "",
    mode: "read_only",
    apiKey: "",
    apiSecret: "",
    writeConfirm: false,
    testStatus: "idle",
    test: null,
  };
}

function modeBadge(mode: AccountMode) {
  return (
    <span className={`mode-badge ${mode === "read_write" ? "write" : ""}`}>
      <Icon name={mode === "read_write" ? "key" : "lock"} size={12} />
      {mode === "read_write" ? "可写" : "只读"}
    </span>
  );
}

export function AccountsPage() {
  const accountsQuery = useAccounts();
  const createAccount = useCreateAccount();
  const updateAccount = useUpdateAccount();
  const testAccount = useTestAccount();
  const syncAccount = useSyncAccount();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [editing, setEditing] = useState<AccountSummary | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [form, setForm] = useState<AccountForm>(emptyForm);
  const [errors, setErrors] = useState<Record<string, string>>({});

  if (accountsQuery.isPending) return <LoadingScreen label="正在加载账号…" />;
  if (accountsQuery.isError) {
    return (
      <div className="error-state">
        <span className="error-icon">
          <Icon name="alertCircle" size={20} />
        </span>
        <h3>账号列表加载失败</h3>
        <p>本地数据库暂时不可读，重试不会修改已有账号。</p>
        <button
          className="btn btn-primary"
          type="button"
          onClick={() => void accountsQuery.refetch()}
        >
          <Icon name="refresh" size={15} /> 重试
        </button>
      </div>
    );
  }

  const accounts = accountsQuery.data?.items ?? [];
  const healthy = accounts.filter((account) => account.status === "connected").length;
  const errorCount = accounts.filter((account) => account.status === "error").length;
  const totalDomains = accounts.reduce((sum, account) => sum + account.domainCount, 0);
  const open = createOpen || editing !== null;
  const editingMode = editing !== null;
  const providerLive = PROVIDER_INTEGRATIONS[form.provider] === "live";
  const providerNeedsSecret = PROVIDER_CREDENTIAL_KIND[form.provider] === "key-secret";
  const credentialHint = providerNeedsSecret ? "API Key 和 API Secret" : "API Token";
  const credentialsChanged = form.apiKey.trim() !== "" || form.apiSecret.trim() !== "";
  const credentialsReady =
    !providerLive ||
    (form.apiKey.trim() !== "" && (!providerNeedsSecret || form.apiSecret.trim() !== ""));
  const saveDisabled =
    !form.label.trim() ||
    (form.mode === "read_write" && !form.writeConfirm) ||
    (!editingMode && form.testStatus !== "ok") ||
    (editingMode && credentialsChanged && form.testStatus !== "ok") ||
    (!editingMode && providerLive && !credentialsReady);
  const saveReason = !form.label.trim()
    ? "请填写账号标签。"
    : form.mode === "read_write" && !form.writeConfirm
      ? "请勾选可写风险确认。"
      : !editingMode && providerLive && !credentialsReady
        ? `请填写 ${credentialHint}。`
        : !editingMode && form.testStatus !== "ok"
          ? "请先测试连接。"
          : editingMode && credentialsChanged && form.testStatus !== "ok"
            ? "凭据已修改，请重新测试连接。"
            : "";

  function handleImported() {
    void queryClient.invalidateQueries({ queryKey: ["accounts"] });
    void queryClient.invalidateQueries({ queryKey: ["domains"] });
    void queryClient.invalidateQueries({ queryKey: ["stats"] });
  }

  function openCreate() {
    setForm(emptyForm());
    setErrors({});
    setEditing(null);
    setCreateOpen(true);
  }

  function openEdit(account: AccountSummary) {
    setForm({
      provider: account.provider,
      label: account.label,
      mode: account.mode,
      apiKey: "",
      apiSecret: "",
      writeConfirm: account.mode === "read_write",
      testStatus: "idle",
      test: null,
    });
    setErrors({});
    setCreateOpen(false);
    setEditing(account);
  }

  function closeModal() {
    setCreateOpen(false);
    setEditing(null);
    setErrors({});
  }

  async function runTest() {
    if (providerLive && !credentialsReady && (!editing || credentialsChanged)) {
      setForm((current) => ({
        ...current,
        testStatus: "error",
        test: {
          ok: false,
          status: "error",
          latencyMs: 0,
          checkedAt: new Date().toISOString(),
          message: `请填写 ${credentialHint}。`,
        },
      }));
      return;
    }
    setForm((current) => ({ ...current, testStatus: "testing", test: null }));
    try {
      const result =
        editing && !credentialsChanged
          ? await testAccount.mutateAsync(editing.id)
          : await testConnection({
              provider: form.provider,
              credentials: providerLive
                ? {
                    apiKey: form.apiKey,
                    apiSecret: providerNeedsSecret ? form.apiSecret : "",
                  }
                : form.apiKey.trim() || form.apiSecret.trim()
                  ? { apiKey: form.apiKey || "mock", apiSecret: form.apiSecret || "mock" }
                  : undefined,
            });
      setForm((current) => ({
        ...current,
        testStatus: result.ok ? "ok" : "error",
        test: result,
      }));
    } catch (error) {
      setForm((current) => ({
        ...current,
        testStatus: "error",
        test: {
          ok: false,
          status: "error",
          latencyMs: 0,
          checkedAt: new Date().toISOString(),
          message: error instanceof ApiError ? error.message : "连接测试失败。",
        },
      }));
    }
  }

  async function save() {
    const nextErrors: Record<string, string> = {};
    if (!form.label.trim()) nextErrors.label = "请填写账号标签。";
    if (!PROVIDER_AVAILABILITY[form.provider].available) nextErrors.form = "该注册商尚未接入。";
    if (form.mode === "read_write" && !form.writeConfirm) nextErrors.form = "请勾选可写风险确认。";
    if (!editingMode && form.testStatus !== "ok") nextErrors.form = "请先测试连接。";
    if (!editingMode && providerLive && !credentialsReady) {
      nextErrors.form = `请填写 ${credentialHint}。`;
    }
    if (editingMode && credentialsChanged && form.testStatus !== "ok") {
      nextErrors.form = "凭据已修改，请重新测试连接。";
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    const credentials = providerLive
      ? { apiKey: form.apiKey, apiSecret: providerNeedsSecret ? form.apiSecret : "" }
      : credentialsChanged
        ? { apiKey: form.apiKey || "mock", apiSecret: form.apiSecret || "mock" }
        : undefined;
    try {
      if (editing) {
        const updated = await updateAccount.mutateAsync({
          id: editing.id,
          input: {
            label: form.label.trim(),
            mode: form.mode,
            ...(credentials && credentialsChanged ? { credentials } : {}),
          },
        });
        if (updated.kind === "live" && credentialsChanged) {
          if (updated.status === "error") {
            notify("bad", "账号已更新，但同步失败", "请到账号列表点“同步”重试。");
          } else {
            notify("ok", "账号已更新", "已用新凭据重新同步域名。");
          }
        } else {
          notify(
            "ok",
            "账号已更新",
            form.mode === "read_write" ? "此账号现在可以执行 NS 变更。" : "此账号现在为只读。",
          );
        }
      } else {
        const created = await createAccount.mutateAsync({
          provider: form.provider,
          label: form.label.trim(),
          mode: form.mode,
          ...(credentials ? { credentials } : {}),
        });
        if (created.kind === "live") {
          if (created.status === "error") {
            notify("bad", "账号已添加，但同步失败", "请到账号列表点“同步”重试。");
          } else {
            notify("ok", "账号已添加", `已同步 ${created.domainCount} 个真实域名。`);
          }
        } else {
          notify("ok", "账号已添加", "已导入 60 个 Mock 域名。");
        }
      }
      closeModal();
    } catch (error) {
      setErrors({ form: error instanceof ApiError ? error.message : "保存失败。" });
    }
  }

  return (
    <>
      <PageHeader
        title="账号"
        description="Spaceship、Hostinger 直连真实 API；OpenProvider 仅有 Mock 能力。凭据只存本地密文。"
        actions={
          <>
            <button className="btn btn-secondary" type="button" onClick={() => setImportOpen(true)}>
              <Icon name="upload" size={15} /> 从配置文件导入
            </button>
            <button className="btn btn-primary" type="button" onClick={openCreate}>
              <Icon name="plus" size={15} /> 添加账号
            </button>
          </>
        }
        meta={
          <>
            <span className="mock-pill">
              <i />
              {accountDataLabel(accounts)}
            </span>
            <span>Spaceship + Hostinger 已接真实 API</span>
          </>
        }
      />

      <div className="summary-strip">
        <div className="summary-item">
          <strong>{accounts.length}</strong> 个账号
        </div>
        <div className="summary-item">
          <strong>{totalDomains.toLocaleString("zh-CN")}</strong> 个域名
        </div>
        <div className="summary-item">
          <strong>{healthy}</strong> 正常连接
        </div>
        <div className="summary-item">
          <strong>{errorCount}</strong> 需要处理
        </div>
      </div>

      <div className="alert alert-info" style={{ marginBottom: 16 }}>
        <Icon name="info" size={16} />
        <div>
          <strong>真实接入</strong>：Spaceship 和 Hostinger 账号会调用真实 API 同步域名。Spaceship
          读取需要 <code>domains:read</code>，执行 NS 变更需要 <code>domains:write</code>；
          Hostinger 使用 API Token。OpenProvider 仍为 Mock，新增后会导入演示域名。
        </div>
      </div>

      {accounts.length === 0 ? (
        <div className="empty-state">
          <span className="empty-icon">
            <Icon name="users" size={22} />
          </span>
          <h3>还没有账号</h3>
          <p>
            添加一个 Spaceship 或 Hostinger 账号后会同步真实域名；选择 Mock 注册商会导入演示域名。
          </p>
          <button className="btn btn-primary" type="button" onClick={openCreate}>
            <Icon name="plus" size={15} /> 添加账号
          </button>
        </div>
      ) : (
        <div className="table-card">
          {/* biome-ignore lint/a11y/noNoninteractiveTabindex: horizontally scrollable table region must be keyboard reachable */}
          <section className="table-scroll" tabIndex={0} aria-label="账号列表，可横向滚动">
            <table className="data-table account-table">
              <colgroup>
                <col style={{ width: 200 }} />
                <col style={{ width: 130 }} />
                <col style={{ width: 90 }} />
                <col style={{ width: 120 }} />
                <col style={{ width: 90 }} />
                <col style={{ width: 130 }} />
                <col style={{ width: 240 }} />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">账号</th>
                  <th scope="col">注册商</th>
                  <th scope="col">模式</th>
                  <th scope="col">连接状态</th>
                  <th scope="col">域名数</th>
                  <th scope="col">最后检查</th>
                  <th scope="col" className="col-actions">
                    <span className="sr-only">操作</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {accounts.map((account) => {
                  const testing = testAccount.isPending && testAccount.variables === account.id;
                  const syncing = syncAccount.isPending && syncAccount.variables === account.id;
                  return (
                    <tr key={account.id}>
                      <td>
                        <div className="account-name">
                          <span className="avatar" style={{ width: 28, height: 28, fontSize: 10 }}>
                            {account.label.slice(0, 1)}
                          </span>
                          <div className="account-name-copy">
                            <strong>{account.label}</strong>
                            <span>{account.id}</span>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className="provider-kind">
                          <ProviderBadge provider={account.provider} />
                          <span className={`kind-badge ${account.kind}`}>
                            {account.kind === "live" ? "真实" : "Mock"}
                          </span>
                        </span>
                      </td>
                      <td>{modeBadge(account.mode)}</td>
                      <td>
                        {testing ? (
                          <span className="testing">
                            <Icon name="loader" size={14} className="spin" /> 测试中…
                          </span>
                        ) : (
                          <span
                            className={`connection ${account.status === "connected" ? "ok" : account.status === "error" ? "bad" : "unknown"}`}
                          >
                            <span className="status-dot" />
                            {account.status === "connected"
                              ? "正常"
                              : account.status === "error"
                                ? "需要处理"
                                : "未检查"}
                          </span>
                        )}
                      </td>
                      <td className="mono">{account.domainCount}</td>
                      <td className="expiry-cell">{relativeTime(account.lastCheckedAt)}</td>
                      <td className="col-actions">
                        <span className="account-actions">
                          {account.kind === "live" ? (
                            <button
                              className="btn btn-secondary btn-sm"
                              type="button"
                              disabled={syncing}
                              onClick={() => {
                                void syncAccount
                                  .mutateAsync(account.id)
                                  .then((result) =>
                                    notify("ok", "同步完成", `${result.domainCount} 个域名。`),
                                  )
                                  .catch((error) =>
                                    notify(
                                      "bad",
                                      "同步失败",
                                      error instanceof Error ? error.message : "",
                                    ),
                                  );
                              }}
                            >
                              {syncing ? (
                                <>
                                  <Icon name="loader" size={13} className="spin" /> 同步中
                                </>
                              ) : (
                                "同步"
                              )}
                            </button>
                          ) : null}
                          <button
                            className="btn btn-secondary btn-sm"
                            type="button"
                            disabled={testing}
                            onClick={() => {
                              void testAccount
                                .mutateAsync(account.id)
                                .then((result) =>
                                  notify(
                                    result.ok ? "ok" : "bad",
                                    result.ok ? "连接正常" : "连接测试失败",
                                    result.message ?? `${result.latencyMs}ms`,
                                  ),
                                )
                                .catch((error) =>
                                  notify(
                                    "bad",
                                    "连接测试失败",
                                    error instanceof Error ? error.message : "",
                                  ),
                                );
                            }}
                          >
                            {testing ? (
                              <>
                                <Icon name="loader" size={13} className="spin" /> 测试中
                              </>
                            ) : (
                              "测试连接"
                            )}
                          </button>
                          <button
                            className="icon-btn icon-btn-sm"
                            type="button"
                            aria-label={`编辑 ${account.label}`}
                            title="编辑账号"
                            onClick={() => openEdit(account)}
                          >
                            <Icon name="pencil" size={15} />
                          </button>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        </div>
      )}

      <p className="meta-line" style={{ marginTop: 12 }}>
        <Icon name="shield" size={14} />{" "}
        凭据不会出现在前端响应、日志或导出文件中。只读账号可在编辑弹窗中切换为可写，切换时需要显式确认。
      </p>

      <Dialog
        open={open}
        onClose={closeModal}
        title={editingMode ? "编辑账号" : "添加账号"}
        subtitle={
          providerLive
            ? `${PROVIDER_LABELS[form.provider]} 凭据只存本地密文；保存后会同步真实域名。`
            : "Mock 注册商不访问外部 API；保存后会导入演示域名。"
        }
        footer={
          <>
            <span className="field-help" style={{ marginRight: "auto" }}>
              {saveDisabled ? saveReason : ""}
            </span>
            <button className="btn btn-ghost" type="button" onClick={closeModal}>
              取消
            </button>
            <button
              className="btn btn-primary"
              type="button"
              disabled={saveDisabled || createAccount.isPending || updateAccount.isPending}
              onClick={() => void save()}
            >
              {createAccount.isPending || updateAccount.isPending
                ? "保存中…"
                : editingMode
                  ? "保存修改"
                  : "保存账号"}
            </button>
          </>
        }
      >
        <div className="form-stack">
          <div className="form-grid">
            <div className="field">
              <label htmlFor="account-provider">注册商</label>
              <select
                id="account-provider"
                value={form.provider}
                disabled={editingMode}
                onChange={(event) =>
                  setForm({
                    ...form,
                    provider: event.target.value as AccountForm["provider"],
                    testStatus: "idle",
                    test: null,
                  })
                }
              >
                {PROVIDERS.map((provider) => (
                  <option
                    key={provider}
                    value={provider}
                    disabled={!PROVIDER_AVAILABILITY[provider].available}
                  >
                    {PROVIDER_LABELS[provider]}
                    {PROVIDER_INTEGRATIONS[provider] === "live"
                      ? "（真实 API）"
                      : PROVIDER_INTEGRATIONS[provider] === "mock"
                        ? "（Mock）"
                        : "（待接入）"}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="account-label">账号标签</label>
              <input
                id="account-label"
                value={form.label}
                placeholder="例如：个人主账号"
                onChange={(event) => setForm({ ...form, label: event.target.value })}
                aria-invalid={Boolean(errors.label)}
              />
              {errors.label ? <span className="field-error">{errors.label}</span> : null}
            </div>
          </div>
          <div className="field">
            <span className="field-label">写权限</span>
            <fieldset className="segmented">
              <legend className="sr-only">写权限</legend>
              {ACCOUNT_MODES.map((mode) => (
                <label key={mode}>
                  <input
                    type="radio"
                    name="account-mode"
                    value={mode}
                    checked={form.mode === mode}
                    onChange={() =>
                      setForm({
                        ...form,
                        mode,
                        writeConfirm: mode === "read_write" ? form.writeConfirm : false,
                      })
                    }
                  />
                  {mode === "read_only" ? "只读" : "可写"}
                </label>
              ))}
            </fieldset>
            <span className="field-help">只读账号只能查看；可写账号允许执行 NS 变更。</span>
          </div>
          {form.mode === "read_write" ? (
            <label
              className="check-row"
              style={{
                padding: 10,
                border: "1px solid var(--c-warning-border)",
                borderRadius: "var(--radius-sm)",
                background: "var(--c-warning-bg)",
              }}
            >
              <input
                type="checkbox"
                checked={form.writeConfirm}
                onChange={(event) => setForm({ ...form, writeConfirm: event.target.checked })}
              />
              <span>
                <strong>我理解此账号可以修改域名名称服务器。</strong>
                <br />
                <span className="subtle">
                  开启后可写操作会记录 before/after，但仍可能受注册商状态或限流影响。
                </span>
              </span>
            </label>
          ) : null}
          <div className="form-divider" />
          <div className="form-grid">
            <div className="field">
              <label htmlFor="account-key">{providerNeedsSecret ? "API Key" : "API Token"}</label>
              <input
                id="account-key"
                type="password"
                value={form.apiKey}
                placeholder={
                  editingMode
                    ? "留空表示不修改"
                    : providerLive
                      ? providerNeedsSecret
                        ? "Spaceship API Key"
                        : "Hostinger API Token"
                      : "Mock 环境可填任意非空值"
                }
                onChange={(event) =>
                  setForm({ ...form, apiKey: event.target.value, testStatus: "idle", test: null })
                }
                autoComplete="off"
              />
            </div>
            {providerNeedsSecret ? (
              <div className="field">
                <label htmlFor="account-secret">API Secret</label>
                <input
                  id="account-secret"
                  type="password"
                  value={form.apiSecret}
                  placeholder={
                    editingMode
                      ? "留空表示不修改"
                      : providerLive
                        ? "Spaceship API Secret"
                        : "Mock 环境可填任意非空值"
                  }
                  onChange={(event) =>
                    setForm({
                      ...form,
                      apiSecret: event.target.value,
                      testStatus: "idle",
                      test: null,
                    })
                  }
                  autoComplete="off"
                />
              </div>
            ) : null}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <button
              className="btn btn-secondary"
              type="button"
              disabled={form.testStatus === "testing"}
              onClick={() => void runTest()}
            >
              {form.testStatus === "testing" ? (
                <>
                  <Icon name="loader" size={14} className="spin" /> 测试中…
                </>
              ) : (
                "测试连接"
              )}
            </button>
            <span className="field-help">
              {editingMode
                ? "修改凭据后需要重新测试才能保存。"
                : providerLive
                  ? `将调用 ${PROVIDER_LABELS[form.provider]} API 校验凭据；新增账号必须测试成功后才能保存。`
                  : "新增账号必须测试成功后才能保存。"}
            </span>
          </div>
          {form.test ? (
            <div className={`test-result ${form.test.ok ? "ok" : "bad"}`}>
              <Icon name={form.test.ok ? "checkCircle" : "xCircle"} size={15} />
              <span>
                <strong>{form.test.ok ? "连接正常" : "连接失败"}</strong>
                {form.test.ok
                  ? ` · ${form.test.latencyMs}ms`
                  : ` · ${form.test.message ?? "请检查凭据。"}`}
              </span>
            </div>
          ) : (
            <div className="test-result">
              <Icon name="info" size={15} />
              <span>尚未测试连接。</span>
            </div>
          )}
          {errors.form ? (
            <div className="inline-error">
              <Icon name="alert" size={15} />
              <span>{errors.form}</span>
            </div>
          ) : null}
        </div>
      </Dialog>
      <SpaceshipImportDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={handleImported}
      />
    </>
  );
}
