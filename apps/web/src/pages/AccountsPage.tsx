import {
  ACCOUNT_MODES,
  ACCOUNT_STATUSES,
  type AccountMode,
  type AccountSummary,
  type AccountTestResult,
  PROVIDER_AVAILABILITY,
  PROVIDER_CREDENTIAL_KIND,
  PROVIDER_INTEGRATIONS,
  PROVIDER_LABELS,
  PROVIDERS,
  parseDomainInventoryText,
} from "@domain-dashboard/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { ApiError, testConnection } from "../api/client.js";
import {
  useAccounts,
  useCreateAccount,
  useMeta,
  useRemoveAccount,
  useStats,
  useTestAccount,
  useUpdateAccount,
} from "../api/queries.js";
import { AccountImportDialog } from "../components/AccountImportDialog.js";
import { AccountRemoveDialog } from "../components/AccountRemoveDialog.js";
import { Dialog } from "../components/Dialog.js";
import { DisplayPanel } from "../components/DisplayPanel.js";
import { EmptyState } from "../components/EmptyState.js";
import { LoadingScreen } from "../components/LoadingScreen.js";
import { NamesiloBillingDialog } from "../components/NamesiloBillingDialog.js";
import { OpenproviderBillingDialog } from "../components/OpenproviderBillingDialog.js";
import { PageHeader } from "../components/PageHeader.js";
import { ProviderBadge } from "../components/ProviderBadge.js";
import { SyncActions } from "../components/SyncActions.js";
import { SyncFreshnessControl } from "../components/SyncFreshnessControl.js";
import { SyncRunPanel } from "../components/SyncRunPanel.js";
import { useSyncRunContext } from "../components/SyncRunProvider.js";
import { useToast } from "../components/ToastProvider.js";
import { ColumnResizer } from "../components/table/ColumnResizer.js";
import {
  FillerBodyCell,
  FillerHeaderCell,
  ResizableColgroup,
} from "../components/table/TableParts.js";
import { useColumnOrderDrag } from "../components/table/useColumnOrderDrag.js";
import { accountDataLabel } from "../lib/accounts.js";
import { formatDateTime, relativeTime } from "../lib/format.js";
import { Icon } from "../lib/icons.js";
import { supportsNamesiloBilling } from "../lib/namesilo-billing.js";
import { supportsOpenproviderBilling } from "../lib/openprovider-billing.js";
import { syncItemShortLabel } from "../lib/sync-runs.js";
import { tableMinWidth } from "../lib/table-geometry.js";
import {
  ACCOUNT_OPTIONAL_COLUMNS,
  ACCOUNT_TABLE_COLUMNS,
  type AccountColumnKey,
  useAccountTablePrefs,
} from "../lib/table-prefs.js";

interface AccountForm {
  provider: AccountSummary["provider"];
  kind: "live" | "mock";
  label: string;
  mode: AccountMode;
  credentialType: "username-password" | "token";
  apiKey: string;
  apiSecret: string;
  accountId: string;
  domainsText: string;
  testStatus: "idle" | "testing" | "ok" | "error";
  test: AccountTestResult | null;
}

function emptyForm(): AccountForm {
  return {
    provider: "spaceship",
    kind: "live",
    label: "",
    mode: "read_write",
    credentialType: "username-password",
    apiKey: "",
    apiSecret: "",
    accountId: "",
    domainsText: "",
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

const ACCOUNT_PAGE_SIZES = [10, 20, 50];
const ACCOUNT_ACTIONS_COLUMN_WIDTH = 280;
const ACCOUNT_STATUS_VALUES = ["attention", "connected", "error", "unknown"] as const;
type AccountStatusFilter = (typeof ACCOUNT_STATUS_VALUES)[number];
type AccountSortOrder = "asc" | "desc";
const ACCOUNT_DEFAULT_SORT: AccountColumnKey = "provider";
const ACCOUNT_DEFAULT_ORDER: AccountSortOrder = "asc";

const ACCOUNT_STATUS_LABELS: Record<AccountStatusFilter, string> = {
  attention: "需要处理",
  connected: "正常",
  error: "异常",
  unknown: "未检查",
};

interface AccountFilters {
  q: string;
  status: AccountStatusFilter | "";
  sort: AccountColumnKey;
  order: AccountSortOrder;
  page: number;
  pageSize: number;
}

function readAccountFilters(params: URLSearchParams): AccountFilters {
  const status = params.get("status");
  const sort = params.get("sort");
  const order = params.get("order");
  return {
    q: params.get("q") ?? "",
    status: ACCOUNT_STATUS_VALUES.includes(status as AccountStatusFilter)
      ? (status as AccountStatusFilter)
      : "",
    sort: ACCOUNT_TABLE_COLUMNS.some((column) => column.key === sort)
      ? (sort as AccountColumnKey)
      : ACCOUNT_DEFAULT_SORT,
    order: order === "asc" || order === "desc" ? order : ACCOUNT_DEFAULT_ORDER,
    page: Math.max(1, Number(params.get("page") ?? "1") || 1),
    pageSize: ACCOUNT_PAGE_SIZES.includes(Number(params.get("pageSize")))
      ? Number(params.get("pageSize"))
      : 10,
  };
}

function accountMatches(
  account: AccountSummary,
  query: string,
  status: AccountFilters["status"],
): boolean {
  if (status === "attention" && account.status === "connected") return false;
  if (status && status !== "attention" && account.status !== status) return false;
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return [account.label, account.id, account.provider, PROVIDER_LABELS[account.provider]]
    .join(" ")
    .toLowerCase()
    .includes(needle);
}

function accountSkipRank(account: AccountSummary): number {
  if (account.lastErrorCode === "PROVIDER_AUTH") return 2;
  if (account.syncPaused) return 1;
  return 0;
}

function compareAccountIdentity(a: AccountSummary, b: AccountSummary): number {
  return (
    a.label.localeCompare(b.label, "zh-CN", { numeric: true, sensitivity: "base" }) ||
    a.id.localeCompare(b.id)
  );
}

function compareAccountField(a: AccountSummary, b: AccountSummary, sort: AccountColumnKey): number {
  switch (sort) {
    case "account":
      return a.label.localeCompare(b.label, "zh-CN", {
        numeric: true,
        sensitivity: "base",
      });
    case "provider":
      return a.provider.localeCompare(b.provider);
    case "mode":
      return ACCOUNT_MODES.indexOf(a.mode) - ACCOUNT_MODES.indexOf(b.mode);
    case "status":
      return ACCOUNT_STATUSES.indexOf(a.status) - ACCOUNT_STATUSES.indexOf(b.status);
    case "domainCount":
      return a.domainCount - b.domainCount;
    case "lastSync": {
      const aTime = a.lastListSyncAt ? Date.parse(a.lastListSyncAt) : 0;
      const bTime = b.lastListSyncAt ? Date.parse(b.lastListSyncAt) : 0;
      return aTime - bTime;
    }
    case "skipSync":
      return accountSkipRank(a) - accountSkipRank(b);
  }
}

function sortAccounts(
  accounts: AccountSummary[],
  sort: AccountColumnKey,
  order: AccountSortOrder,
): AccountSummary[] {
  const direction = order === "desc" ? -1 : 1;
  return [...accounts].sort((a, b) => {
    const primary = compareAccountField(a, b, sort);
    if (primary !== 0) return primary * direction;
    return compareAccountIdentity(a, b);
  });
}

export function AccountsPage() {
  const accountsQuery = useAccounts();
  const metaQuery = useMeta();
  const statsQuery = useStats({});
  const createAccount = useCreateAccount();
  const updateAccount = useUpdateAccount();
  const removeAccount = useRemoveAccount();
  const testAccount = useTestAccount();
  const { run, starting, start: startSync } = useSyncRunContext();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const prefs = useAccountTablePrefs();
  const drag = useColumnOrderDrag<AccountColumnKey>({
    getLabel: (key) => ACCOUNT_TABLE_COLUMNS.find((column) => column.key === key)?.label ?? key,
    onMove: prefs.moveColumnTo,
  });
  const [displayOpen, setDisplayOpen] = useState(false);
  const [editing, setEditing] = useState<AccountSummary | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [billingAccount, setBillingAccount] = useState<AccountSummary | null>(null);
  const [removing, setRemoving] = useState<AccountSummary | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [form, setForm] = useState<AccountForm>(emptyForm);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => readAccountFilters(params), [params]);
  const [search, setSearch] = useState(filters.q);

  const updateParams = useCallback(
    (values: Record<string, string | undefined>) => {
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          for (const [key, value] of Object.entries(values)) {
            if (!value) next.delete(key);
            else next.set(key, value);
          }
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  useEffect(() => {
    setSearch(filters.q);
  }, [filters.q]);

  useEffect(() => {
    if (search === filters.q) return;
    const timer = window.setTimeout(() => {
      updateParams({ q: search, page: "1" });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [filters.q, search, updateParams]);

  const accounts = accountsQuery.data?.items ?? [];
  const runItemByAccount = useMemo(
    () => new Map((run?.items ?? []).map((item) => [item.accountId, item])),
    [run],
  );
  const activeRun = run?.status === "running" ? run : null;
  const hasLiveAccounts = accounts.some((account) => account.kind === "live");
  const filteredAccounts = useMemo(
    () => accounts.filter((account) => accountMatches(account, filters.q, filters.status)),
    [accounts, filters.q, filters.status],
  );
  const sortedAccounts = useMemo(
    () => sortAccounts(filteredAccounts, filters.sort, filters.order),
    [filteredAccounts, filters.sort, filters.order],
  );
  const total = sortedAccounts.length;
  const totalPages = Math.max(1, Math.ceil(total / filters.pageSize));
  const page = Math.min(filters.page, totalPages);
  const start = (page - 1) * filters.pageSize;
  const pageAccounts = sortedAccounts.slice(start, start + filters.pageSize);
  const hasFilters = Boolean(filters.q || filters.status);
  const lastAccountColumnKey = prefs.visibleColumns[prefs.visibleColumns.length - 1]?.key;

  useEffect(() => {
    if (filters.page > totalPages) updateParams({ page: String(totalPages) });
  }, [filters.page, totalPages, updateParams]);

  useEffect(() => {
    if (prefs.visibleColumns.some((column) => column.key === filters.sort)) return;
    updateParams({ sort: undefined, order: undefined, page: "1" });
  }, [prefs.visibleColumns, filters.sort, updateParams]);

  if (accountsQuery.isPending || metaQuery.isPending || statsQuery.isPending) {
    return <LoadingScreen label="正在加载账号…" />;
  }
  if (accountsQuery.isError || statsQuery.isError) {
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

  const healthy = accounts.filter((account) => account.status === "connected").length;
  const errorCount = accounts.filter((account) => account.status === "error").length;
  const skippedCount = accounts.filter(
    (account) => account.syncPaused || account.lastErrorCode === "PROVIDER_AUTH",
  ).length;
  const buckets = statsQuery.data.buckets;
  const mockEnabled = metaQuery.data?.mockMode === true;
  const open = createOpen || editing !== null;
  const editingMode = editing !== null;
  const providerLive = PROVIDER_INTEGRATIONS[form.provider] === "live" && form.kind === "live";
  const credentialKind =
    form.kind === "live" ? PROVIDER_CREDENTIAL_KIND[form.provider] : "key-secret";
  const accountIdTokenMode = credentialKind === "account-id-token";
  const openProviderModes = credentialKind === "username-password-or-token";
  const tokenMode = openProviderModes && form.credentialType === "token";
  const tokenFieldLabel =
    form.provider === "namesilo" || form.provider === "wix" || form.provider === "ultahost"
      ? "API Key"
      : "API Token";
  const providerNeedsSecret = credentialKind === "key-secret" || (openProviderModes && !tokenMode);
  const credentialHint = tokenMode
    ? tokenFieldLabel
    : accountIdTokenMode
      ? "Account ID、API Key 和至少一个域名"
      : credentialKind === "username-password-or-token"
        ? "用户名和密码"
        : credentialKind === "key-secret"
          ? "API Key 和 API Secret"
          : tokenFieldLabel;
  const parsedInventory = parseDomainInventoryText(form.domainsText);
  const wixInventoryDomains = parsedInventory.domains;
  const wixInventoryError =
    accountIdTokenMode && parsedInventory.invalid.length > 0
      ? `域名清单包含无效域名：${parsedInventory.invalid.slice(0, 3).join("、")}。`
      : accountIdTokenMode && wixInventoryDomains.length === 0
        ? "请至少填写一个域名作为 Wix 同步清单。"
        : "";
  const showWixInventoryError =
    Boolean(wixInventoryError) &&
    (parsedInventory.invalid.length > 0 ||
      form.domainsText.trim() !== "" ||
      form.testStatus === "error");
  const credentialsChanged =
    form.apiKey.trim() !== "" ||
    form.apiSecret.trim() !== "" ||
    (accountIdTokenMode && form.accountId.trim() !== "");
  const wixInventoryChanged =
    Boolean(editing) &&
    accountIdTokenMode &&
    (wixInventoryDomains.join("\n") !== (editing?.domainInventory ?? []).join("\n") ||
      parsedInventory.invalid.length > 0);
  const credentialsReady =
    !providerLive ||
    (accountIdTokenMode
      ? form.apiKey.trim() !== "" && form.accountId.trim() !== "" && !wixInventoryError
      : form.apiKey.trim() !== "" && (!providerNeedsSecret || form.apiSecret.trim() !== ""));
  const saveDisabled =
    !form.label.trim() ||
    (!editingMode && form.testStatus !== "ok") ||
    (editingMode && (credentialsChanged || wixInventoryChanged) && form.testStatus !== "ok") ||
    (!editingMode && providerLive && !credentialsReady) ||
    (accountIdTokenMode && Boolean(wixInventoryError));
  const saveReason = !form.label.trim()
    ? "请填写账号标签。"
    : accountIdTokenMode && wixInventoryError
      ? wixInventoryError
      : !editingMode && providerLive && !credentialsReady
        ? `请填写 ${credentialHint}。`
        : !editingMode && form.testStatus !== "ok"
          ? "请先测试连接。"
          : editingMode && credentialsChanged && form.testStatus !== "ok"
            ? "凭据已修改，请重新测试连接。"
            : editingMode && wixInventoryChanged && form.testStatus !== "ok"
              ? "域名清单已修改，请重新测试连接。"
              : "";

  function handleImported() {
    void queryClient.invalidateQueries({ queryKey: ["accounts"] });
    void queryClient.invalidateQueries({ queryKey: ["domains"] });
    void queryClient.invalidateQueries({ queryKey: ["stats"] });
    void queryClient.invalidateQueries({ queryKey: ["account-import-list"] });
  }

  async function toggleSyncPaused(account: AccountSummary, skip: boolean) {
    const wasAuthBlocked = account.lastErrorCode === "PROVIDER_AUTH";
    try {
      await updateAccount.mutateAsync({ id: account.id, input: { syncPaused: skip } });
      if (skip) {
        notify(
          "ok",
          "已跳过全量刷新",
          `${account.label} 不再参与全量刷新；单账号“同步”仍可强制执行。`,
        );
      } else if (wasAuthBlocked) {
        notify("ok", "已恢复全量刷新", "已清除认证失败阻断，下次全量刷新会重新尝试。");
      } else {
        notify("ok", "已恢复全量刷新", `${account.label} 将参与下次全量刷新。`);
      }
    } catch (error) {
      notify("bad", "更新同步设置失败", error instanceof Error ? error.message : "请稍后重试。");
    }
  }

  function clearFilters() {
    setSearch("");
    updateParams({ q: undefined, status: undefined, page: "1" });
  }

  function sortAccountsBy(key: AccountColumnKey) {
    const nextOrder: AccountSortOrder =
      filters.sort === key && filters.order === "asc" ? "desc" : "asc";
    updateParams({ sort: key, order: nextOrder, page: "1" });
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
      kind: account.kind,
      label: account.label,
      mode: account.mode,
      credentialType: "username-password",
      apiKey: "",
      apiSecret: "",
      accountId: "",
      domainsText: account.provider === "wix" ? (account.domainInventory ?? []).join("\n") : "",
      testStatus: "idle",
      test: null,
    });
    setErrors({});
    setCreateOpen(false);
    setEditing(account);
  }

  function openRemove(account: AccountSummary) {
    setRemoveError(null);
    setRemoving(account);
  }

  function closeRemove() {
    if (removeAccount.isPending) return;
    setRemoving(null);
    setRemoveError(null);
  }

  async function confirmRemove(options: { removeConfigRow: boolean }) {
    if (!removing) return;
    setRemoveError(null);
    const target = removing;
    try {
      const result = await removeAccount.mutateAsync({
        id: target.id,
        input: options,
      });
      let configNote = "";
      if (options.removeConfigRow) {
        configNote = result.configRow.removed
          ? `，并已从 ${result.configRow.file} 删除第 ${result.configRow.row} 行。`
          : "；CSV 中未找到对应行（可能已手动删除），仅移除了本地账号。";
      } else if (target.kind === "live" && target.origin === "config") {
        configNote = "；CSV 对应行已保留，可稍后重新导入。";
      }
      notify(
        "ok",
        "已移除账号",
        `已删除本地账号、凭据与 ${result.domainCount} 个域名缓存${configNote}`,
      );
      setRemoving(null);
    } catch (error) {
      setRemoveError(error instanceof ApiError ? error.message : "移除失败，请重试。");
    }
  }

  function liveCredentials() {
    return {
      apiKey: form.apiKey,
      apiSecret: providerNeedsSecret ? form.apiSecret : "",
      ...(accountIdTokenMode ? { accountId: form.accountId.trim() } : {}),
    };
  }

  function setCredentialType(credentialType: AccountForm["credentialType"]) {
    setForm((current) => ({
      ...current,
      credentialType,
      apiKey: "",
      apiSecret: "",
      accountId: "",
      testStatus: "idle",
      test: null,
    }));
  }

  function closeModal() {
    setCreateOpen(false);
    setEditing(null);
    setErrors({});
  }

  async function runTest() {
    const onlyInventoryChanged = Boolean(editing) && !credentialsChanged;
    const requiredMessage = accountIdTokenMode
      ? wixInventoryError
        ? wixInventoryError
        : `请填写 ${credentialHint}。`
      : `请填写 ${credentialHint}。`;
    if (providerLive && !credentialsReady && !onlyInventoryChanged) {
      setForm((current) => ({
        ...current,
        testStatus: "error",
        test: {
          ok: false,
          status: "error",
          latencyMs: 0,
          checkedAt: new Date().toISOString(),
          message: requiredMessage,
        },
      }));
      return;
    }
    if (onlyInventoryChanged && accountIdTokenMode && wixInventoryError) {
      setForm((current) => ({
        ...current,
        testStatus: "error",
        test: {
          ok: false,
          status: "error",
          latencyMs: 0,
          checkedAt: new Date().toISOString(),
          message: wixInventoryError,
        },
      }));
      return;
    }
    setForm((current) => ({ ...current, testStatus: "testing", test: null }));
    try {
      const result =
        editing && !credentialsChanged
          ? await testAccount.mutateAsync({
              id: editing.id,
              input: accountIdTokenMode ? { domainInventory: wixInventoryDomains } : undefined,
            })
          : await testConnection({
              provider: form.provider,
              kind: form.kind,
              credentials: providerLive
                ? liveCredentials()
                : form.apiKey.trim() || form.apiSecret.trim()
                  ? { apiKey: form.apiKey || "mock", apiSecret: form.apiSecret || "mock" }
                  : undefined,
              ...(accountIdTokenMode ? { domainInventory: wixInventoryDomains } : {}),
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
    if (accountIdTokenMode && wixInventoryError) nextErrors.form = wixInventoryError;
    if (!nextErrors.form && !editingMode && form.testStatus !== "ok") {
      nextErrors.form = "请先测试连接。";
    }
    if (!nextErrors.form && !editingMode && providerLive && !credentialsReady) {
      nextErrors.form = `请填写 ${credentialHint}。`;
    }
    if (!nextErrors.form && editingMode && credentialsChanged && form.testStatus !== "ok") {
      nextErrors.form = "凭据已修改，请重新测试连接。";
    }
    if (
      !nextErrors.form &&
      editingMode &&
      !credentialsChanged &&
      wixInventoryChanged &&
      form.testStatus !== "ok"
    ) {
      nextErrors.form = "域名清单已修改，请重新测试连接。";
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    const credentials = providerLive
      ? liveCredentials()
      : credentialsChanged
        ? { apiKey: form.apiKey || "mock", apiSecret: form.apiSecret || "mock" }
        : undefined;
    const reloadChanged = credentialsChanged || wixInventoryChanged;
    try {
      if (editing) {
        const updated = await updateAccount.mutateAsync({
          id: editing.id,
          input: {
            label: form.label.trim(),
            mode: form.mode,
            ...(credentials && credentialsChanged ? { credentials } : {}),
            ...(accountIdTokenMode && wixInventoryChanged
              ? { domainInventory: wixInventoryDomains }
              : {}),
          },
        });
        if (updated.kind === "live" && reloadChanged) {
          if (updated.status === "error") {
            notify("bad", "账号已更新，但同步失败", "请到账号列表点“同步”重试。");
          } else {
            notify("ok", "账号已更新", "已用新配置重新同步域名。");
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
          kind: form.kind,
          label: form.label.trim(),
          mode: form.mode,
          ...(credentials ? { credentials } : {}),
          ...(accountIdTokenMode ? { domainInventory: wixInventoryDomains } : {}),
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
        description="Spaceship、Hostinger、OpenProvider、NameSilo、Wix 和 Ultahost 直连真实 API。凭据只存本地密文。"
        actions={
          <>
            <SyncFreshnessControl disabled={!hasLiveAccounts} />
            <SyncActions hasLiveAccounts={hasLiveAccounts} buttonClassName="btn-secondary" />
            <button className="btn btn-secondary" type="button" onClick={() => setImportOpen(true)}>
              <Icon name="importFile" size={15} /> 同步账号配置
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
            <span>
              Spaceship + Hostinger + OpenProvider + NameSilo + Wix + Ultahost 已接真实 API
            </span>
          </>
        }
      />

      <SyncRunPanel />

      <div className="summary-strip">
        <div className="summary-item">
          <strong>{accounts.length}</strong> 个账号
        </div>
        <div className="summary-item">
          <strong>{buckets.active.toLocaleString("zh-CN")}</strong> 活跃账号域名
        </div>
        <div className="summary-item">
          <strong>{buckets.accountBlocked.toLocaleString("zh-CN")}</strong> 账号认证失败
        </div>
        <div className="summary-item">
          <strong>{buckets.stopped.toLocaleString("zh-CN")}</strong> 被停止解析
        </div>
        <div className="summary-item">
          <strong>{healthy}</strong> 正常连接
        </div>
        <div className="summary-item">
          <strong>{errorCount}</strong> 需要处理
        </div>
        {skippedCount > 0 ? (
          <div className="summary-item">
            <strong>{skippedCount}</strong> 跳过全量
          </div>
        ) : null}
      </div>

      <div className="alert alert-info" style={{ marginBottom: 16 }}>
        <Icon name="info" size={16} />
        <div>
          <strong>真实接入</strong>：Spaceship、Hostinger、OpenProvider、NameSilo、Wix 和 Ultahost
          账号会调用真实 API 同步域名。 Spaceship 读取需要 <code>domains:read</code>，执行 NS
          变更需要 <code>domains:write</code>； Hostinger 使用 API Token；OpenProvider
          支持用户名/密码或 API Token；NameSilo 使用 API Key；Wix 使用 Account ID + API
          Key，并需提供域名清单（Wix 公开 API
          无全量列表，且不返回到期时间、自动续费、转移锁与生命周期状态）；Ultahost 使用 API Key（
          <code>x-api-key</code>），官方 API 不返回当前名称服务器与转移锁，NS 变更支持 2–5
          个但写入后无法回读确认。Ultahost 直连如被 Cloudflare 挑战，请在 <code>.env</code> 配置{" "}
          <code>ULTAHOST_PROXY</code>（本机可用
          <code>http://127.0.0.1:7897</code>）。
        </div>
      </div>

      <div className="toolbar-card">
        <div className="toolbar">
          <label className="search-field">
            <span className="sr-only">搜索账号</span>
            <Icon name="search" size={15} />
            <input
              type="search"
              placeholder="搜索账号标签、ID 或注册商"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            {search ? (
              <button
                className="search-clear"
                type="button"
                aria-label="清除搜索"
                onClick={() => setSearch("")}
              >
                <Icon name="x" size={14} />
              </button>
            ) : null}
          </label>
          <label className="sr-only" htmlFor="account-status-filter">
            连接状态
          </label>
          <select
            id="account-status-filter"
            className="select"
            value={filters.status}
            onChange={(event) => updateParams({ status: event.target.value, page: "1" })}
          >
            <option value="">全部状态</option>
            {ACCOUNT_STATUS_VALUES.map((value) => (
              <option key={value} value={value}>
                {ACCOUNT_STATUS_LABELS[value]}
              </option>
            ))}
          </select>
          <button
            className="btn btn-secondary"
            type="button"
            aria-expanded={displayOpen}
            onClick={() => setDisplayOpen((value) => !value)}
          >
            <Icon name="columns" size={15} /> 显示选项
          </button>
          <div className="toolbar-spacer" />
          <span className="toolbar-count">
            共 {total.toLocaleString("zh-CN")} 个账号
            {hasFilters ? `（全部 ${accounts.length} 个）` : ""}
          </span>
        </div>
        {hasFilters ? (
          <div className="chips-row">
            {filters.q ? (
              <span className="chip">
                搜索：{filters.q}
                <button
                  type="button"
                  aria-label="移除搜索筛选"
                  onClick={() => {
                    setSearch("");
                    updateParams({ q: undefined, page: "1" });
                  }}
                >
                  <Icon name="x" size={11} />
                </button>
              </span>
            ) : null}
            {filters.status ? (
              <span className="chip">
                状态：{ACCOUNT_STATUS_LABELS[filters.status]}
                <button
                  type="button"
                  aria-label="移除状态筛选"
                  onClick={() => updateParams({ status: undefined, page: "1" })}
                >
                  <Icon name="x" size={11} />
                </button>
              </span>
            ) : null}
            <button className="btn btn-secondary btn-sm" type="button" onClick={clearFilters}>
              <Icon name="x" size={12} /> 清除全部
            </button>
          </div>
        ) : null}
        {displayOpen ? (
          <DisplayPanel
            prefs={prefs}
            columns={ACCOUNT_TABLE_COLUMNS}
            optionalColumns={ACCOUNT_OPTIONAL_COLUMNS}
            icon="users"
            onClose={() => setDisplayOpen(false)}
          />
        ) : null}
      </div>

      {accounts.length === 0 ? (
        <div className="empty-state">
          <span className="empty-icon">
            <Icon name="users" size={22} />
          </span>
          <h3>还没有账号</h3>
          <p>
            {mockEnabled
              ? "添加一个 Spaceship、Hostinger、OpenProvider、NameSilo、Wix 或 Ultahost 账号后会同步真实域名；Mock 模式已开启，也可创建演示账号。"
              : "添加一个 Spaceship、Hostinger、OpenProvider、NameSilo、Wix 或 Ultahost 账号后会同步真实域名。"}
          </p>
          <button className="btn btn-primary" type="button" onClick={openCreate}>
            <Icon name="plus" size={15} /> 添加账号
          </button>
        </div>
      ) : pageAccounts.length === 0 ? (
        <EmptyState
          icon="search"
          title="没有匹配的账号"
          description="当前搜索或状态筛选没有结果。"
          action={
            <button className="btn btn-primary" type="button" onClick={clearFilters}>
              清除筛选
            </button>
          }
        />
      ) : (
        <div className="table-card accounts-table-card">
          <span className="sr-only" role="status" aria-live="polite">
            {drag.liveMessage}
          </span>
          {/* biome-ignore lint/a11y/noNoninteractiveTabindex: horizontally scrollable table region must be keyboard reachable */}
          <section className="table-scroll" tabIndex={0} aria-label="账号列表，可横向滚动">
            <table
              className="data-table account-table"
              style={{
                minWidth: tableMinWidth(
                  prefs.visibleColumns,
                  prefs.prefs.widths,
                  ACCOUNT_ACTIONS_COLUMN_WIDTH,
                ),
              }}
            >
              <caption className="sr-only">账号列表</caption>
              <ResizableColgroup
                columns={prefs.visibleColumns}
                widths={prefs.prefs.widths}
                trailingWidth={ACCOUNT_ACTIONS_COLUMN_WIDTH}
              />
              <thead>
                <tr>
                  {prefs.visibleColumns.map((column) => {
                    const active = filters.sort === column.key;
                    const ariaSort = active
                      ? filters.order === "asc"
                        ? "ascending"
                        : "descending"
                      : "none";
                    return (
                      <th
                        scope="col"
                        className="data-col"
                        aria-sort={ariaSort}
                        style={{ width: prefs.prefs.widths[column.key] }}
                        key={column.key}
                        {...drag.getHeaderProps(column.key)}
                      >
                        <div className="th-head">
                          <button
                            className="th-sort"
                            type="button"
                            onClick={() => sortAccountsBy(column.key)}
                            aria-label={`按${column.label}${
                              active && filters.order === "asc" ? "降序" : "升序"
                            }排序`}
                          >
                            <span className="th-label" title={column.label}>
                              {column.label}
                            </span>
                            <span className={`sort-icon ${active ? "active" : ""}`}>
                              <Icon
                                name={
                                  active && filters.order === "asc" ? "chevronUp" : "chevronDown"
                                }
                                size={13}
                              />
                            </span>
                          </button>
                        </div>
                        <ColumnResizer
                          label={column.label}
                          width={prefs.prefs.widths[column.key]}
                          min={column.min}
                          max={column.max}
                          defaultWidth={column.width}
                          onChange={(value) => prefs.setWidth(column.key, value)}
                          isLast={column.key === lastAccountColumnKey}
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
                {pageAccounts.map((account) => {
                  const testing = testAccount.isPending && testAccount.variables?.id === account.id;
                  const runItem = runItemByAccount.get(account.id);
                  const itemPending = runItem?.status === "running" || runItem?.status === "queued";
                  const syncBusy = Boolean(activeRun) || starting;
                  const authBlocked = account.lastErrorCode === "PROVIDER_AUTH";
                  const skipChecked = account.syncPaused || authBlocked;
                  const togglingSkip =
                    updateAccount.isPending && updateAccount.variables?.id === account.id;
                  const skipTitle = authBlocked
                    ? "上次同步认证失败（401/403），已自动跳过全量刷新。取消勾选可清除阻断并在下次全量刷新重试。"
                    : account.syncPaused
                      ? "已手动跳过全量刷新。取消勾选恢复；单账号“同步”始终强制执行。"
                      : "勾选后全量刷新跳过该账号；单账号“同步”仍会强制执行。";
                  return (
                    <tr key={account.id}>
                      {prefs.visibleColumns.map((column) => {
                        switch (column.key) {
                          case "account":
                            return (
                              <td key={column.key}>
                                <div className="account-name">
                                  <span
                                    className="avatar"
                                    style={{ width: 28, height: 28, fontSize: 10 }}
                                  >
                                    {account.label.slice(0, 1)}
                                  </span>
                                  <div className="account-name-copy">
                                    <strong title={account.label}>{account.label}</strong>
                                    <span title={account.id}>{account.id}</span>
                                  </div>
                                </div>
                              </td>
                            );
                          case "provider":
                            return (
                              <td key={column.key}>
                                <span className="provider-kind">
                                  <ProviderBadge provider={account.provider} />
                                  <span className={`kind-badge ${account.kind}`}>
                                    {account.kind === "live" ? "真实" : "Mock"}
                                  </span>
                                </span>
                              </td>
                            );
                          case "mode":
                            return <td key={column.key}>{modeBadge(account.mode)}</td>;
                          case "status":
                            return (
                              <td key={column.key}>
                                {testing ? (
                                  <span className="testing">
                                    <Icon name="loader" size={14} className="spin" /> 测试中…
                                  </span>
                                ) : runItem && itemPending ? (
                                  <span className="testing">
                                    {runItem.status === "queued" ? (
                                      <Icon name="clock" size={14} />
                                    ) : (
                                      <Icon name="loader" size={14} className="spin" />
                                    )}
                                    {syncItemShortLabel(runItem)}
                                  </span>
                                ) : (
                                  <span
                                    className={`connection ${account.status === "connected" ? "ok" : account.status === "error" ? "bad" : "unknown"}`}
                                  >
                                    <span className="status-dot" />
                                    {account.status === "connected"
                                      ? "正常"
                                      : authBlocked
                                        ? "认证失败"
                                        : account.status === "error"
                                          ? "需要处理"
                                          : "未检查"}
                                  </span>
                                )}
                              </td>
                            );
                          case "domainCount":
                            return (
                              <td key={column.key} className="mono">
                                <Link
                                  className="domain-count-link"
                                  to={`/domains?accountId=${encodeURIComponent(account.id)}&bucket=all`}
                                  aria-label={`查看 ${account.label} 的全部 ${account.domainCount} 个域名`}
                                >
                                  {account.domainCount}
                                  <Icon name="chevronRight" size={13} />
                                </Link>
                              </td>
                            );
                          case "lastSync":
                            return (
                              <td
                                key={column.key}
                                className="expiry-cell truncate"
                                title={`上次同步：${formatDateTime(account.lastListSyncAt)}；上次检查：${formatDateTime(account.lastCheckedAt)}`}
                              >
                                {account.lastListSyncAt ? (
                                  <>
                                    <span>{relativeTime(account.lastListSyncAt)}</span>
                                    <span className="expiry-relative">
                                      {formatDateTime(account.lastListSyncAt)}
                                    </span>
                                  </>
                                ) : (
                                  "从未同步"
                                )}
                              </td>
                            );
                          case "skipSync":
                            return (
                              <td key={column.key}>
                                <label className="sync-skip-toggle" title={skipTitle}>
                                  <input
                                    type="checkbox"
                                    checked={skipChecked}
                                    disabled={togglingSkip || syncBusy}
                                    onChange={(event) =>
                                      void toggleSyncPaused(account, event.target.checked)
                                    }
                                    aria-label={`全量刷新跳过 ${account.label}`}
                                  />
                                  {authBlocked ? (
                                    <span className="sync-skip-flag">认证失败</span>
                                  ) : account.syncPaused ? (
                                    <span className="sync-skip-flag">手动</span>
                                  ) : null}
                                </label>
                              </td>
                            );
                          default:
                            return null;
                        }
                      })}
                      <FillerBodyCell />
                      <td className="col-actions">
                        <span className="account-actions">
                          {account.kind === "live" ? (
                            <button
                              className="btn btn-secondary btn-sm"
                              type="button"
                              disabled={syncBusy}
                              title={activeRun ? "同步任务进行中，请等待完成或先取消" : undefined}
                              onClick={() => {
                                void startSync({ accountIds: [account.id], force: true });
                              }}
                            >
                              {runItem?.status === "running" ? (
                                <>
                                  <Icon name="loader" size={13} className="spin" /> 同步中
                                </>
                              ) : runItem?.status === "queued" ? (
                                "排队中"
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
                                .mutateAsync({ id: account.id })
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
                          {supportsNamesiloBilling(account) ||
                          supportsOpenproviderBilling(account) ? (
                            <button
                              className="btn btn-secondary btn-sm"
                              type="button"
                              onClick={() => setBillingAccount(account)}
                            >
                              账单
                            </button>
                          ) : null}
                          <button
                            className="icon-btn icon-btn-sm"
                            type="button"
                            aria-label={`编辑 ${account.label}`}
                            title="编辑账号"
                            onClick={() => openEdit(account)}
                          >
                            <Icon name="pencil" size={15} />
                          </button>
                          <button
                            className="icon-btn icon-btn-sm icon-btn-danger"
                            type="button"
                            disabled={itemPending}
                            aria-label={`移除 ${account.label}`}
                            title={
                              itemPending
                                ? "账号正在同步中，暂不可移除"
                                : "移除账号（删除本地账号与域名缓存）"
                            }
                            onClick={() => openRemove(account)}
                          >
                            <Icon name="trash" size={15} />
                          </button>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
          <div className="table-footer accounts-table-footer">
            <span>
              第 {total === 0 ? 0 : start + 1}–{Math.min(start + filters.pageSize, total)} 条，共{" "}
              {total.toLocaleString("zh-CN")} 个账号
            </span>
            <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <label className="page-size">
                每页
                <select
                  className="select"
                  value={filters.pageSize}
                  onChange={(event) => updateParams({ pageSize: event.target.value, page: "1" })}
                >
                  {ACCOUNT_PAGE_SIZES.map((size) => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </select>
              </label>
              <nav className="pagination" aria-label="账号分页">
                <button
                  className="page-btn"
                  type="button"
                  aria-label="上一页"
                  disabled={page <= 1}
                  onClick={() => updateParams({ page: String(page - 1) })}
                >
                  <Icon name="chevronLeft" size={13} />
                </button>
                {Array.from({ length: Math.min(5, totalPages) }, (_, index) => {
                  const candidate = Math.max(1, Math.min(totalPages - 4, page - 2)) + index;
                  return candidate <= totalPages ? (
                    <button
                      className="page-btn"
                      type="button"
                      key={candidate}
                      aria-current={candidate === page ? "page" : undefined}
                      onClick={() => updateParams({ page: String(candidate) })}
                    >
                      {candidate}
                    </button>
                  ) : null;
                })}
                <button
                  className="page-btn"
                  type="button"
                  aria-label="下一页"
                  disabled={page >= totalPages}
                  onClick={() => updateParams({ page: String(page + 1) })}
                >
                  <Icon name="chevronRight" size={13} />
                </button>
              </nav>
            </div>
          </div>
        </div>
      )}

      <p className="meta-line" style={{ marginTop: 12 }}>
        <Icon name="shield" size={14} />{" "}
        凭据不会出现在前端响应、日志或导出文件中。新建账号默认可写；需要只读时可在编辑弹窗中切回只读。
      </p>

      {billingAccount?.kind === "live" && billingAccount.provider === "namesilo" ? (
        <NamesiloBillingDialog account={billingAccount} onClose={() => setBillingAccount(null)} />
      ) : null}
      {billingAccount?.kind === "live" && billingAccount.provider === "openprovider" ? (
        <OpenproviderBillingDialog
          account={billingAccount}
          onClose={() => setBillingAccount(null)}
        />
      ) : null}

      <AccountRemoveDialog
        open={removing !== null}
        targets={
          removing
            ? [
                {
                  id: removing.id,
                  label: removing.label,
                  provider: removing.provider,
                  origin: removing.origin,
                  kind: removing.kind,
                  domainCount: removing.domainCount,
                },
              ]
            : []
        }
        allowConfigWriteback={
          removing !== null && removing.kind === "live" && removing.origin === "config"
        }
        busy={removeAccount.isPending}
        error={removeError}
        onClose={closeRemove}
        onConfirm={(options) => void confirmRemove(options)}
      />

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
                    credentialType: "username-password",
                    accountId: "",
                    domainsText: "",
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
          {!editingMode && mockEnabled ? (
            <label className="check-row">
              <input
                type="checkbox"
                checked={form.kind === "mock"}
                onChange={(event) =>
                  setForm({
                    ...form,
                    kind: event.target.checked ? "mock" : "live",
                    credentialType: "username-password",
                    apiKey: "",
                    apiSecret: "",
                    accountId: "",
                    domainsText: "",
                    testStatus: "idle",
                    test: null,
                  })
                }
              />
              <span>
                <strong>创建 Mock 演示账号</strong>
                <br />
                <span className="subtle">不访问真实注册商，导入 60 个演示域名。</span>
              </span>
            </label>
          ) : null}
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
                    onChange={() => setForm({ ...form, mode })}
                  />
                  {mode === "read_only" ? "只读" : "可写"}
                </label>
              ))}
            </fieldset>
            <span className="field-help">可写账号允许执行 NS 变更；需要保护时切回只读。</span>
          </div>
          <div className="form-divider" />
          {openProviderModes ? (
            <div className="field">
              <span className="field-label">凭据方式</span>
              <fieldset className="segmented">
                <legend className="sr-only">凭据方式</legend>
                <label>
                  <input
                    type="radio"
                    name="credential-type"
                    value="username-password"
                    checked={form.credentialType === "username-password"}
                    onChange={() => setCredentialType("username-password")}
                  />
                  用户名/密码
                </label>
                <label>
                  <input
                    type="radio"
                    name="credential-type"
                    value="token"
                    checked={form.credentialType === "token"}
                    onChange={() => setCredentialType("token")}
                  />
                  API Token
                </label>
              </fieldset>
              <span className="field-help">
                {form.credentialType === "token"
                  ? "API Token 48 小时后失效，需要手动更新。"
                  : "服务端自动登录并缓存 token；推荐长期使用。"}
              </span>
            </div>
          ) : null}
          <div className="form-grid">
            {accountIdTokenMode ? (
              <div className="field">
                <label htmlFor="account-tenant-id">Account ID</label>
                <input
                  id="account-tenant-id"
                  value={form.accountId}
                  placeholder={editingMode ? "留空表示不修改" : "Wix Account ID（GUID）"}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      accountId: event.target.value,
                      testStatus: "idle",
                      test: null,
                    })
                  }
                  autoComplete="off"
                />
              </div>
            ) : null}
            <div className="field">
              <label htmlFor="account-key">
                {tokenMode
                  ? tokenFieldLabel
                  : providerNeedsSecret
                    ? openProviderModes
                      ? "用户名"
                      : "API Key"
                    : tokenFieldLabel}
              </label>
              <input
                id="account-key"
                type="password"
                value={form.apiKey}
                placeholder={
                  editingMode
                    ? "留空表示不修改"
                    : providerLive
                      ? tokenMode
                        ? `粘贴 ${PROVIDER_LABELS[form.provider]} ${tokenFieldLabel}`
                        : openProviderModes
                          ? "OpenProvider 用户名"
                          : providerNeedsSecret
                            ? "Spaceship API Key"
                            : `${PROVIDER_LABELS[form.provider]} ${tokenFieldLabel}`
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
                <label htmlFor="account-secret">{openProviderModes ? "密码" : "API Secret"}</label>
                <input
                  id="account-secret"
                  type="password"
                  value={form.apiSecret}
                  placeholder={
                    editingMode
                      ? "留空表示不修改"
                      : providerLive
                        ? openProviderModes
                          ? "OpenProvider 密码"
                          : "Spaceship API Secret"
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
          {accountIdTokenMode ? (
            <div className="field">
              <label htmlFor="account-wix-domains">域名清单</label>
              <textarea
                id="account-wix-domains"
                rows={4}
                value={form.domainsText}
                placeholder={"example.com\nshop.example.com"}
                onChange={(event) =>
                  setForm({
                    ...form,
                    domainsText: event.target.value,
                    testStatus: "idle",
                    test: null,
                  })
                }
                aria-invalid={showWixInventoryError}
                aria-describedby="account-wix-domains-help"
              />
              <span className="field-help" id="account-wix-domains-help">
                Wix 公开 API
                不提供全量域名列表，也不返回到期时间、自动续费、转移锁或生命周期状态。每行一个域名（或用逗号/分号分隔），API
                Key 需具备 Manage Domains 权限。当前识别 {wixInventoryDomains.length} 个域名
                {parsedInventory.invalid.length > 0
                  ? `，${parsedInventory.invalid.length} 个无效：${parsedInventory.invalid.slice(0, 3).join("、")}`
                  : ""}
                。
              </span>
              {showWixInventoryError ? (
                <span className="field-error">{wixInventoryError}</span>
              ) : null}
            </div>
          ) : null}
          {form.provider === "ultahost" && form.kind === "live" ? (
            <div className="callout" id="account-ultahost-help" style={{ marginTop: 2 }}>
              <strong>Ultahost 接入说明</strong>
              <br />
              使用单个 API Key（<code>x-api-key</code>），无需 API Secret。官方 API
              不返回当前名称服务器与转移锁；NS 变更支持 2–5
              个，提交后无法回读确认，结果会标记为“未确认”。直连被 Cloudflare 挑战时，请在仓库根{" "}
              <code>.env</code> 配置 <code>ULTAHOST_PROXY</code>（例如{" "}
              <code>http://127.0.0.1:7897</code>）。
            </div>
          ) : null}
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
                ? "修改凭据或域名清单后需要重新测试才能保存。"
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
      <AccountImportDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={handleImported}
      />
    </>
  );
}
