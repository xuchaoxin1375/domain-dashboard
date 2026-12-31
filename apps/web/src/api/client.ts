import type {
  AccountDirectoryValidation,
  AccountExportQuery,
  AccountImportApplyResult,
  AccountImportList,
  AccountImportResetResult,
  AccountImportRowCreateRequest,
  AccountImportRowRequest,
  AccountImportRowSaveResult,
  AccountImportRowUpdateRequest,
  AccountImportUploadApplyRequest,
  AccountImportUploadApplyResult,
  AccountImportUploadValidateRequest,
  AccountImportUploadValidation,
  AccountPasteApplyRequest,
  AccountPasteApplyResult,
  AccountPasteValidateRequest,
  AccountPasteValidation,
  AccountRemoveRequest,
  AccountRemoveResult,
  AccountSummary,
  AccountSyncPausedBatchRequest,
  AccountSyncPausedBatchResponse,
  AccountTestRequest,
  AccountTestResult,
  AuthSession,
  AuthStatus,
  DnssecDisableResult,
  DomainDetail,
  DomainFacetsResponse,
  DomainFilterQuery,
  DomainListQuery,
  DomainListResponse,
  DomainMatchRequest,
  DomainMatchResponse,
  DomainSelectionResponse,
  DomainWhoisLookupRequest,
  HealthStatus,
  LifecycleAccepted,
  LifecycleAction,
  Meta,
  NameserverApplyRequest,
  NameserverBatchAdvance,
  NameserverBatchCore,
  NameserverBatchCreateRequest,
  NameserverBatchDetail,
  NameserverBatchListResponse,
  NameserverBatchStatusValue,
  NameserverPlan,
  NameserverPlanRequest,
  NameserverPreview,
  NameserverPreviewRequest,
  NamesiloBillingOverview,
  NamesiloOrderDetail,
  OpenproviderBillingSummary,
  OpenproviderInvoiceList,
  OpenproviderPaymentList,
  OpenproviderTransactionList,
  Operation,
  RegistryDomainResolveRequest,
  RegistryDomainResolveResponse,
  Settings,
  SettingsUpdate,
  StatsSummary,
  SyncRun,
  SyncRunCreateRequest,
  SyncRunResponse,
  WhoisHistoryDeleteResponse,
  WhoisHistoryListQuery,
  WhoisHistoryListResponse,
  WhoisHistorySelectionQuery,
  WhoisHistorySelectionResponse,
  WhoisJob,
  WhoisJobCreateRequest,
  WhoisJobResponse,
  WhoisLookupRequest,
  WhoisLookupResult,
} from "@domain-dashboard/shared";

let csrfToken = "";

export class ApiError extends Error {
  readonly code: string;
  readonly details: unknown;

  constructor(code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.details = details;
  }
}

export function setCsrfToken(token: string): void {
  csrfToken = token;
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("content-type")) headers.set("content-type", "application/json");
  if (init.method && init.method !== "GET" && csrfToken) {
    headers.set("x-csrf-token", csrfToken);
  }
  const response = await fetch(`/api/v1${path}`, {
    ...init,
    headers,
    credentials: "same-origin",
  });
  if (!response.ok) {
    let payload: { error?: { code?: string; message?: string; details?: unknown } } = {};
    try {
      payload = (await response.json()) as typeof payload;
    } catch {
      /* non-JSON error */
    }
    throw new ApiError(
      payload.error?.code ?? "HTTP_ERROR",
      payload.error?.message ?? `Request failed with ${response.status}`,
      payload.error?.details,
    );
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

function queryString(filters: object): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value === undefined || value === null || value === "") continue;
    if (Array.isArray(value)) {
      for (const entry of value) {
        if (entry === undefined || entry === null || entry === "") continue;
        params.append(key, String(entry));
      }
      continue;
    }
    params.set(key, String(value));
  }
  return params.toString();
}

export async function getAuthStatus(): Promise<AuthStatus> {
  const status = await apiFetch<AuthStatus>("/auth/status");
  if (status.csrfToken) setCsrfToken(status.csrfToken);
  return status;
}

export async function getHealthStatus(): Promise<HealthStatus> {
  return apiFetch<HealthStatus>("/health", { cache: "no-store" });
}

export async function setup(password: string): Promise<AuthSession> {
  const session = await apiFetch<AuthSession>("/auth/setup", {
    method: "POST",
    body: JSON.stringify({ password }),
  });
  setCsrfToken(session.csrfToken);
  return session;
}

export async function login(password: string): Promise<AuthSession> {
  const session = await apiFetch<AuthSession>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ password }),
  });
  setCsrfToken(session.csrfToken);
  return session;
}

export async function logout(): Promise<void> {
  await apiFetch<void>("/auth/logout", { method: "POST" });
  setCsrfToken("");
}

export function requestLifecycle(
  action: LifecycleAction,
  options: { force?: boolean } = {},
): Promise<LifecycleAccepted> {
  return apiFetch("/system/lifecycle", {
    method: "POST",
    body: JSON.stringify({ action, ...(options.force ? { force: true } : {}) }),
  });
}

export function getNamesiloBilling(accountId: string): Promise<NamesiloBillingOverview> {
  return apiFetch(`/accounts/${encodeURIComponent(accountId)}/billing`, { cache: "no-store" });
}

export function getNamesiloOrderDetail(
  accountId: string,
  orderNumber: string,
): Promise<NamesiloOrderDetail> {
  return apiFetch(
    `/accounts/${encodeURIComponent(accountId)}/billing/orders/${encodeURIComponent(orderNumber)}`,
    { cache: "no-store" },
  );
}

export function getOpenproviderBilling(accountId: string): Promise<OpenproviderBillingSummary> {
  return apiFetch(`/accounts/${encodeURIComponent(accountId)}/billing/openprovider`, {
    cache: "no-store",
  });
}

function openproviderBillingListUrl(
  accountId: string,
  resource: "transactions" | "payments" | "invoices",
  limit: number,
  offset: number,
): string {
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  return `/accounts/${encodeURIComponent(accountId)}/billing/openprovider/${resource}?${params}`;
}

export function getOpenproviderBillingTransactions(
  accountId: string,
  limit: number,
  offset: number,
): Promise<OpenproviderTransactionList> {
  return apiFetch(openproviderBillingListUrl(accountId, "transactions", limit, offset), {
    cache: "no-store",
  });
}

export function getOpenproviderBillingPayments(
  accountId: string,
  limit: number,
  offset: number,
): Promise<OpenproviderPaymentList> {
  return apiFetch(openproviderBillingListUrl(accountId, "payments", limit, offset), {
    cache: "no-store",
  });
}

export function getOpenproviderBillingInvoices(
  accountId: string,
  limit: number,
  offset: number,
): Promise<OpenproviderInvoiceList> {
  return apiFetch(openproviderBillingListUrl(accountId, "invoices", limit, offset), {
    cache: "no-store",
  });
}

export function getMeta(): Promise<Meta> {
  return apiFetch("/meta");
}

export function getAccounts(): Promise<{ items: AccountSummary[] }> {
  return apiFetch("/accounts");
}

export function setAccountsSyncPaused(
  input: AccountSyncPausedBatchRequest,
): Promise<AccountSyncPausedBatchResponse> {
  return apiFetch("/accounts/sync-paused", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function testAccount(
  id: string,
  input: AccountTestRequest = {},
): Promise<AccountTestResult> {
  return apiFetch(`/accounts/${encodeURIComponent(id)}/test`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function syncAccount(id: string): Promise<AccountSummary> {
  return apiFetch(`/accounts/${encodeURIComponent(id)}/sync`, { method: "POST" });
}

export function removeAccount(
  id: string,
  input: AccountRemoveRequest = {},
): Promise<AccountRemoveResult> {
  return apiFetch(`/accounts/${encodeURIComponent(id)}/remove`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function getSettings(): Promise<Settings> {
  return apiFetch("/settings");
}

export function updateSettings(input: SettingsUpdate): Promise<Settings> {
  return apiFetch("/settings", {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function validateAccountDirectory(directory: string): Promise<AccountDirectoryValidation> {
  return apiFetch("/settings/accounts-directory/validate", {
    method: "POST",
    body: JSON.stringify({ directory }),
    cache: "no-store",
  });
}

export function createSyncRun(input: SyncRunCreateRequest = {}): Promise<SyncRun> {
  return apiFetch("/sync-runs", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function getCurrentSyncRun(): Promise<SyncRunResponse> {
  return apiFetch("/sync-runs/current");
}

export function cancelSyncRun(id: string): Promise<SyncRun> {
  return apiFetch(`/sync-runs/${encodeURIComponent(id)}/cancel`, { method: "POST" });
}

export function getAccountImportList(): Promise<AccountImportList> {
  return apiFetch("/import/accounts", { cache: "no-store" });
}

export function updateAccountImportDirectory(directory: string): Promise<AccountImportList> {
  return apiFetch("/import/accounts/directory", {
    method: "PATCH",
    body: JSON.stringify({ directory }),
    cache: "no-store",
  });
}

export function applyAccountImportRow(
  input: AccountImportRowRequest,
): Promise<AccountImportApplyResult> {
  return apiFetch("/import/accounts/apply", {
    method: "POST",
    body: JSON.stringify(input),
    cache: "no-store",
  });
}

export function resetAccountImport(fingerprint: string): Promise<AccountImportResetResult> {
  return apiFetch("/import/accounts/reset", {
    method: "POST",
    body: JSON.stringify({ fingerprint }),
    cache: "no-store",
  });
}

export function createAccountImportRow(
  input: AccountImportRowCreateRequest,
): Promise<AccountImportRowSaveResult> {
  return apiFetch("/import/accounts/rows", {
    method: "POST",
    body: JSON.stringify(input),
    cache: "no-store",
  });
}

export function updateAccountImportRow(
  input: AccountImportRowUpdateRequest,
): Promise<AccountImportRowSaveResult> {
  return apiFetch("/import/accounts/rows", {
    method: "PATCH",
    body: JSON.stringify(input),
    cache: "no-store",
  });
}

export function validateAccountImportUpload(
  input: AccountImportUploadValidateRequest,
): Promise<AccountImportUploadValidation> {
  return apiFetch("/import/accounts/upload/validate", {
    method: "POST",
    body: JSON.stringify(input),
    cache: "no-store",
  });
}

export function applyAccountImportUpload(
  input: AccountImportUploadApplyRequest,
): Promise<AccountImportUploadApplyResult> {
  return apiFetch("/import/accounts/upload/apply", {
    method: "POST",
    body: JSON.stringify(input),
    cache: "no-store",
  });
}

export function validateAccountPaste(
  input: AccountPasteValidateRequest,
): Promise<AccountPasteValidation> {
  return apiFetch("/import/accounts/paste/validate", {
    method: "POST",
    body: JSON.stringify(input),
    cache: "no-store",
  });
}

export function applyAccountPaste(
  input: AccountPasteApplyRequest,
): Promise<AccountPasteApplyResult> {
  return apiFetch("/import/accounts/paste/apply", {
    method: "POST",
    body: JSON.stringify(input),
    cache: "no-store",
  });
}

export function getDomains(filters: DomainListQuery): Promise<DomainListResponse> {
  return apiFetch(`/domains?${queryString(filters)}`);
}

export function getStats(filters: Partial<DomainListQuery>): Promise<StatsSummary> {
  return apiFetch(`/stats/summary?${queryString(filters)}`);
}

export function getDomainFacets(
  filters: Partial<DomainFilterQuery>,
): Promise<DomainFacetsResponse> {
  return apiFetch(`/domains/facets?${queryString(filters)}`);
}

export function getDomainSelection(
  filters: DomainFilterQuery,
  signal?: AbortSignal,
): Promise<DomainSelectionResponse> {
  return apiFetch(`/domains/selection?${queryString(filters)}`, {
    cache: "no-store",
    signal,
  });
}

export function resolveDomainSelection(
  ids: readonly string[],
  signal?: AbortSignal,
): Promise<DomainSelectionResponse> {
  return apiFetch("/domains/selection/resolve", {
    method: "POST",
    body: JSON.stringify({ ids }),
    cache: "no-store",
    signal,
  });
}

export function getDomain(id: string): Promise<DomainDetail> {
  return apiFetch(`/domains/${encodeURIComponent(id)}`);
}

export function resolveRegistrySnapshots(
  input: RegistryDomainResolveRequest,
): Promise<RegistryDomainResolveResponse> {
  return apiFetch("/domains/registry-snapshots", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function disableDomainDnssec(
  id: string,
  idempotencyKey: string,
): Promise<DnssecDisableResult> {
  return apiFetch(`/domains/${encodeURIComponent(id)}/dnssec/disable`, {
    method: "POST",
    headers: { "idempotency-key": idempotencyKey },
    body: JSON.stringify({ confirmed: true }),
  });
}

export function matchDomains(input: DomainMatchRequest): Promise<DomainMatchResponse> {
  return apiFetch("/domains/match", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function previewNameservers(input: NameserverPreviewRequest): Promise<NameserverPreview> {
  return apiFetch("/nameservers/preview", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function planNameservers(input: NameserverPlanRequest): Promise<NameserverPlan> {
  return apiFetch("/nameservers/plan", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export interface NameserverBatchFilters {
  status?: NameserverBatchStatusValue;
  page?: number;
  pageSize?: number;
}

export function getNameserverBatches(
  filters: NameserverBatchFilters = {},
): Promise<NameserverBatchListResponse> {
  return apiFetch(`/nameservers/batches?${queryString({ ...filters })}`);
}

export function getNameserverBatch(id: string): Promise<NameserverBatchDetail> {
  return apiFetch(`/nameservers/batches/${encodeURIComponent(id)}`);
}

export function createNameserverBatch(
  input: NameserverBatchCreateRequest,
  idempotencyKey: string,
): Promise<NameserverBatchCore> {
  return apiFetch("/nameservers/batches", {
    method: "POST",
    headers: { "idempotency-key": idempotencyKey },
    body: JSON.stringify(input),
  });
}

export function advanceNameserverBatch(id: string): Promise<NameserverBatchAdvance> {
  return apiFetch(`/nameservers/batches/${encodeURIComponent(id)}/advance`, {
    method: "POST",
  });
}

export function resumeNameserverBatch(id: string): Promise<NameserverBatchCore> {
  return apiFetch(`/nameservers/batches/${encodeURIComponent(id)}/resume`, {
    method: "POST",
  });
}

export function stopNameserverBatch(id: string): Promise<NameserverBatchCore> {
  return apiFetch(`/nameservers/batches/${encodeURIComponent(id)}/stop`, {
    method: "POST",
  });
}

export function applyNameservers(
  input: NameserverApplyRequest,
  idempotencyKey: string,
): Promise<{ operationId: string; status: string }> {
  return apiFetch("/nameservers/apply", {
    method: "POST",
    headers: { "idempotency-key": idempotencyKey },
    body: JSON.stringify(input),
  });
}

export function getOperation(id: string): Promise<Operation> {
  return apiFetch(`/operations/${encodeURIComponent(id)}`);
}

export type DomainExportFormat = "xlsx" | "csv";

export async function exportDomains(
  input: Partial<DomainListQuery> & {
    scope?: "filtered" | "selected";
    ids?: string;
    format?: DomainExportFormat;
  },
): Promise<{ filename: string }> {
  const { scope, ids, format = "xlsx", ...filters } = input;
  const selectedIds = (ids ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  let response: Response;
  if (scope === "selected") {
    if (selectedIds.length === 0) {
      throw new ApiError("VALIDATION_ERROR", "请先选择要导出的域名。");
    }
    const headers = new Headers({ "content-type": "application/json" });
    if (csrfToken) headers.set("x-csrf-token", csrfToken);
    response = await fetch(`/api/v1/export/domains.${format}`, {
      method: "POST",
      headers,
      credentials: "same-origin",
      body: JSON.stringify({ ids: selectedIds }),
    });
  } else {
    response = await fetch(`/api/v1/export/domains.${format}?${queryString(filters)}`, {
      credentials: "same-origin",
    });
  }
  if (!response.ok) {
    let payload: { error?: { code?: string; message?: string } } = {};
    try {
      payload = (await response.json()) as typeof payload;
    } catch {
      /* ignore */
    }
    throw new ApiError(
      payload.error?.code ?? "HTTP_ERROR",
      payload.error?.message ?? "Export failed.",
    );
  }
  const disposition = response.headers.get("content-disposition") ?? "";
  const match = /filename="([^"]+)"/.exec(disposition);
  const filename = match?.[1] ?? `domain-dashboard_domains_${Date.now()}.${format}`;
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { filename };
}

export type AccountExportFormat = "xlsx" | "csv";

export async function exportAccounts(
  input: Partial<AccountExportQuery> & { format?: AccountExportFormat },
): Promise<{ filename: string }> {
  const { format = "xlsx", ...filters } = input;
  const response = await fetch(`/api/v1/export/accounts.${format}?${queryString(filters)}`, {
    credentials: "same-origin",
  });
  if (!response.ok) {
    let payload: { error?: { code?: string; message?: string } } = {};
    try {
      payload = (await response.json()) as typeof payload;
    } catch {
      /* ignore */
    }
    throw new ApiError(
      payload.error?.code ?? "HTTP_ERROR",
      payload.error?.message ?? "Export failed.",
    );
  }
  const disposition = response.headers.get("content-disposition") ?? "";
  const match = /filename="([^"]+)"/.exec(disposition);
  const filename = match?.[1] ?? `domain-dashboard_accounts_${Date.now()}.${format}`;
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { filename };
}

export function lookupDomainWhois(
  id: string,
  input: DomainWhoisLookupRequest = {},
): Promise<WhoisLookupResult> {
  return apiFetch(`/domains/${encodeURIComponent(id)}/whois`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function lookupWhois(input: WhoisLookupRequest): Promise<WhoisLookupResult> {
  return apiFetch("/whois/lookup", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function getCurrentWhoisJob(): Promise<WhoisJobResponse> {
  return apiFetch("/whois/jobs/current", { cache: "no-store" });
}

export function getWhoisJob(id: string): Promise<WhoisJob> {
  return apiFetch(`/whois/jobs/${encodeURIComponent(id)}`, { cache: "no-store" });
}

export function createWhoisJob(input: WhoisJobCreateRequest): Promise<WhoisJob> {
  return apiFetch("/whois/jobs", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function retryWhoisJob(id: string, domains?: readonly string[]): Promise<WhoisJob> {
  return apiFetch(`/whois/jobs/${encodeURIComponent(id)}/retry`, {
    method: "POST",
    body: domains && domains.length > 0 ? JSON.stringify({ domains }) : undefined,
  });
}

async function downloadWhoisCsv(path: string): Promise<{ filename: string }> {
  const response = await fetch(`/api/v1${path}`, {
    credentials: "same-origin",
  });
  if (!response.ok) {
    let payload: { error?: { code?: string; message?: string } } = {};
    try {
      payload = (await response.json()) as typeof payload;
    } catch {
      /* non-JSON error */
    }
    throw new ApiError(
      payload.error?.code ?? "HTTP_ERROR",
      payload.error?.message ?? "导出失败，请稍后重试。",
    );
  }
  const disposition = response.headers.get("content-disposition") ?? "";
  const match = /filename="([^"]+)"/.exec(disposition);
  const filename = match?.[1] ?? `domain-dashboard_whois_${Date.now()}.csv`;
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { filename };
}

function whoisExportPath(path: string, domains?: readonly string[]): string {
  if (!domains || domains.length === 0) return path;
  const params = new URLSearchParams();
  for (const domain of domains) params.append("domain", domain);
  return `${path}?${params.toString()}`;
}

export function exportWhoisJobCsv(
  id: string,
  domains?: readonly string[],
): Promise<{ filename: string }> {
  return downloadWhoisCsv(
    whoisExportPath(`/whois/jobs/${encodeURIComponent(id)}/export.csv`, domains),
  );
}

export function exportWhoisHistoryCsv(
  id: string,
  domains?: readonly string[],
): Promise<{ filename: string }> {
  return downloadWhoisCsv(
    whoisExportPath(`/whois/history/${encodeURIComponent(id)}/export.csv`, domains),
  );
}

export function getWhoisHistory(query: WhoisHistoryListQuery): Promise<WhoisHistoryListResponse> {
  const search = queryString(query);
  return apiFetch(`/whois/history${search ? `?${search}` : ""}`, { cache: "no-store" });
}

export function getWhoisHistorySelection(
  query: WhoisHistorySelectionQuery,
  signal?: AbortSignal,
): Promise<WhoisHistorySelectionResponse> {
  const search = queryString(query);
  return apiFetch(`/whois/history/selection${search ? `?${search}` : ""}`, {
    cache: "no-store",
    signal,
  });
}

export function resolveWhoisHistorySelection(
  ids: readonly string[],
  signal?: AbortSignal,
): Promise<WhoisHistorySelectionResponse> {
  return apiFetch("/whois/history/selection/resolve", {
    method: "POST",
    body: JSON.stringify({ ids }),
    cache: "no-store",
    signal,
  });
}

export function getWhoisHistoryJob(id: string): Promise<WhoisJob> {
  return apiFetch(`/whois/history/${encodeURIComponent(id)}`, { cache: "no-store" });
}

export function deleteWhoisHistory(id: string): Promise<WhoisHistoryDeleteResponse> {
  return apiFetch(`/whois/history/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export function deleteWhoisHistoryBatch(ids: string[]): Promise<WhoisHistoryDeleteResponse> {
  return apiFetch("/whois/history/delete-batch", {
    method: "POST",
    body: JSON.stringify({ ids }),
  });
}

export function clearWhoisHistory(): Promise<WhoisHistoryDeleteResponse> {
  return apiFetch("/whois/history/clear-all", {
    method: "POST",
    body: JSON.stringify({}),
  });
}
