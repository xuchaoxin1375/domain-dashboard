import type {
  AccountExportQuery,
  AccountSummary,
  AccountSyncPausedBatchRequest,
  AccountTestRequest,
  DomainFilterQuery,
  DomainListQuery,
  DomainMatchRequest,
  NameserverApplyRequest,
  NameserverBatchCreateRequest,
  NameserverPreviewRequest,
  OpenproviderBillingSummary,
  OpenproviderInvoiceList,
  OpenproviderPaymentList,
  OpenproviderTransactionList,
  SettingsUpdate,
  WhoisHistoryListQuery,
} from "@domain-dashboard/shared";
import { type QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  type AccountExportFormat,
  advanceNameserverBatch,
  applyNameservers,
  clearWhoisHistory,
  createNameserverBatch,
  createWhoisJob,
  type DomainExportFormat,
  deleteWhoisHistory,
  deleteWhoisHistoryBatch,
  disableDomainDnssec,
  exportAccounts,
  exportDomains,
  exportWhoisHistoryCsv,
  exportWhoisJobCsv,
  getAccountImportList,
  getAccounts,
  getAuthStatus,
  getCurrentSyncRun,
  getCurrentWhoisJob,
  getDomain,
  getDomainFacets,
  getDomains,
  getHealthStatus,
  getMeta,
  getNameserverBatch,
  getNameserverBatches,
  getNamesiloBilling,
  getNamesiloOrderDetail,
  getOpenproviderBilling,
  getOpenproviderBillingInvoices,
  getOpenproviderBillingPayments,
  getOpenproviderBillingTransactions,
  getOperation,
  getSettings,
  getStats,
  getWhoisHistory,
  getWhoisHistoryJob,
  getWhoisJob,
  lookupDomainWhois,
  lookupWhois,
  matchDomains,
  type NameserverBatchFilters,
  planNameservers,
  previewNameservers,
  removeAccount,
  resolveRegistrySnapshots,
  resumeNameserverBatch,
  retryWhoisJob,
  setAccountsSyncPaused,
  stopNameserverBatch,
  syncAccount,
  testAccount,
  updateSettings,
} from "./client.js";

const ACCOUNT_CONFIG_QUERY_KEYS = [
  ["accounts"],
  ["domains"],
  ["domain-facets"],
  ["stats"],
  ["domain"],
  ["account-import-list"],
] as const;

/** 账号配置变更后刷新域名页与账号页依赖的查询，保持两个入口的数据口径一致。 */
export function invalidateAccountConfigQueries(queryClient: QueryClient): void {
  for (const queryKey of ACCOUNT_CONFIG_QUERY_KEYS) {
    void queryClient.invalidateQueries({ queryKey });
  }
}

export function useAuthStatus() {
  return useQuery({
    queryKey: ["auth"],
    queryFn: getAuthStatus,
    retry: false,
    staleTime: 30_000,
  });
}

export function useHealthStatus() {
  return useQuery({
    queryKey: ["health"],
    queryFn: getHealthStatus,
    retry: false,
    staleTime: 15_000,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });
}

export function useMeta() {
  return useQuery({
    queryKey: ["meta"],
    queryFn: getMeta,
    staleTime: 30_000,
  });
}

export function useAccounts() {
  return useQuery({ queryKey: ["accounts"], queryFn: getAccounts });
}

export function useNamesiloBilling(accountId: string | null) {
  return useQuery({
    queryKey: ["namesilo-billing", accountId],
    queryFn: () => getNamesiloBilling(accountId as string),
    enabled: Boolean(accountId),
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

export function useNamesiloOrderDetail(
  accountId: string | null,
  orderNumber: string | null,
  revision = 0,
) {
  return useQuery({
    queryKey: ["namesilo-billing-order", accountId, revision, orderNumber],
    queryFn: () => getNamesiloOrderDetail(accountId as string, orderNumber as string),
    enabled: Boolean(accountId && orderNumber),
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

export type OpenproviderBillingResource = "transactions" | "payments" | "invoices";

export type OpenproviderBillingListFor<R extends OpenproviderBillingResource> =
  R extends "transactions"
    ? OpenproviderTransactionList
    : R extends "payments"
      ? OpenproviderPaymentList
      : OpenproviderInvoiceList;

export function openproviderBillingSummaryQueryKey(accountId: string | null, revision = 0) {
  return ["openprovider-billing", accountId, "summary", revision] as const;
}

export function openproviderBillingListQueryKey(
  accountId: string | null,
  resource: OpenproviderBillingResource,
  limit: number,
  offset: number,
  revision = 0,
) {
  return ["openprovider-billing", accountId, resource, limit, offset, revision] as const;
}

export function fetchOpenproviderBillingList<R extends OpenproviderBillingResource>(
  accountId: string,
  resource: R,
  limit: number,
  offset: number,
): Promise<OpenproviderBillingListFor<R>> {
  if (resource === "transactions") {
    return getOpenproviderBillingTransactions(accountId, limit, offset) as Promise<
      OpenproviderBillingListFor<R>
    >;
  }
  if (resource === "payments") {
    return getOpenproviderBillingPayments(accountId, limit, offset) as Promise<
      OpenproviderBillingListFor<R>
    >;
  }
  return getOpenproviderBillingInvoices(accountId, limit, offset) as Promise<
    OpenproviderBillingListFor<R>
  >;
}

export function useOpenproviderBillingSummary(accountId: string | null, revision = 0) {
  return useQuery<OpenproviderBillingSummary>({
    queryKey: openproviderBillingSummaryQueryKey(accountId, revision),
    queryFn: () => getOpenproviderBilling(accountId as string),
    enabled: Boolean(accountId),
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 5 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

export function useOpenproviderBillingList<R extends OpenproviderBillingResource>(
  accountId: string | null,
  resource: R,
  limit: number,
  offset: number,
  revision = 0,
  enabled = true,
) {
  return useQuery<OpenproviderBillingListFor<R>>({
    queryKey: openproviderBillingListQueryKey(accountId, resource, limit, offset, revision),
    queryFn: () => fetchOpenproviderBillingList(accountId as string, resource, limit, offset),
    enabled: Boolean(accountId) && enabled,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 5 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

export function useDomains(filters: DomainListQuery, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: ["domains", filters],
    queryFn: () => getDomains(filters),
    placeholderData: (previous) => previous,
    enabled: options.enabled ?? true,
  });
}

export function useStats(filters: Partial<DomainListQuery>) {
  return useQuery({
    queryKey: ["stats", filters],
    queryFn: () => getStats(filters),
  });
}

export function useDomainFacets(
  filters: Partial<DomainFilterQuery>,
  options: { enabled?: boolean } = {},
) {
  return useQuery({
    queryKey: ["domain-facets", filters],
    queryFn: () => getDomainFacets(filters),
    enabled: options.enabled ?? true,
    // 勾选即时生效会改变查询键；刷新期间保留上一份出现次数，避免清单临时回退为全量选项或插入加载行。
    placeholderData: (previous) => previous,
    retry: false,
  });
}

export function useDomain(id: string | null) {
  return useQuery({
    queryKey: ["domain", id],
    queryFn: () => getDomain(id as string),
    enabled: Boolean(id),
  });
}

export function useSetAccountsSyncPaused() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: AccountSyncPausedBatchRequest) => setAccountsSyncPaused(input),
    onSuccess: (data) => {
      const updatedById = new Map(data.updated.map((account) => [account.id, account]));
      const current = queryClient.getQueryData<{ items: AccountSummary[] }>(["accounts"]);
      if (!current) {
        void queryClient.invalidateQueries({ queryKey: ["accounts"] });
        return;
      }
      queryClient.setQueryData<{ items: AccountSummary[] }>(["accounts"], {
        ...current,
        items: current.items.map((account) => updatedById.get(account.id) ?? account),
      });
    },
  });
}

export function useTestAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input?: AccountTestRequest }) =>
      testAccount(id, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["accounts"] });
    },
  });
}

export function useRemoveAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      input,
    }: {
      id: string;
      input?: { removeConfigRow?: boolean; verifyConfigAbsent?: boolean };
    }) => removeAccount(id, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["accounts"] });
      void queryClient.invalidateQueries({ queryKey: ["domains"] });
      void queryClient.invalidateQueries({ queryKey: ["stats"] });
      void queryClient.invalidateQueries({ queryKey: ["account-import-list"] });
    },
  });
}

export function useSyncAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => syncAccount(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["accounts"] });
      void queryClient.invalidateQueries({ queryKey: ["domains"] });
      void queryClient.invalidateQueries({ queryKey: ["stats"] });
    },
  });
}

export function useSettings() {
  return useQuery({
    queryKey: ["settings"],
    queryFn: getSettings,
    staleTime: 0,
  });
}

export function useUpdateSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SettingsUpdate) => updateSettings(input),
    onSuccess: (data, variables) => {
      queryClient.setQueryData(["settings"], data);
      if (variables.domains?.ignoreAuthFailedAccounts !== undefined) {
        void queryClient.invalidateQueries({ queryKey: ["domains"] });
        void queryClient.invalidateQueries({ queryKey: ["stats"] });
      }
      if (variables.accounts?.directory !== undefined) {
        void queryClient.invalidateQueries({ queryKey: ["account-import-list"] });
      }
      if (variables.accounts?.prefillMissingProfileFromConfig !== undefined) {
        void queryClient.invalidateQueries({ queryKey: ["accounts"] });
      }
    },
  });
}

export function useAccountImportList(enabled = true) {
  return useQuery({
    queryKey: ["account-import-list"],
    queryFn: getAccountImportList,
    enabled,
    staleTime: 0,
  });
}

export function useCurrentSyncRun() {
  return useQuery({
    queryKey: ["sync-run", "current"],
    queryFn: getCurrentSyncRun,
    staleTime: 0,
    refetchInterval: (query) => (query.state.data?.run?.status === "running" ? 1000 : false),
  });
}

export function usePreviewNameservers() {
  return useMutation({
    mutationFn: (input: NameserverPreviewRequest) => previewNameservers(input),
  });
}

export function usePlanNameservers() {
  return useMutation({
    mutationFn: planNameservers,
  });
}

export function useNameserverBatches(
  filters: NameserverBatchFilters,
  options: { enabled?: boolean } = {},
) {
  return useQuery({
    queryKey: ["nameserver-batches", filters],
    queryFn: () => getNameserverBatches(filters),
    enabled: options.enabled ?? true,
    refetchInterval: (query) => {
      const active = query.state.data?.items.some(
        (batch) => batch.status === "pending" || batch.status === "running",
      );
      return active ? 5000 : false;
    },
  });
}

export function useNameserverBatch(id: string | null) {
  return useQuery({
    queryKey: ["nameserver-batch", id],
    queryFn: () => getNameserverBatch(id as string),
    enabled: Boolean(id),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status === "pending" || status === "running" ? 2000 : false;
    },
  });
}

export function useCreateNameserverBatch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ input, key }: { input: NameserverBatchCreateRequest; key: string }) =>
      createNameserverBatch(input, key),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["nameserver-batches"] });
    },
  });
}

export function useAdvanceNameserverBatch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => advanceNameserverBatch(id),
    onSuccess: (result) => {
      queryClient.setQueryData(["nameserver-batch", result.id], (current: unknown) => {
        if (!current || typeof current !== "object") return current;
        return { ...current, ...result };
      });
      void queryClient.invalidateQueries({ queryKey: ["nameserver-batch", result.id] });
      void queryClient.invalidateQueries({ queryKey: ["nameserver-batches"] });
    },
  });
}

export function useResumeNameserverBatch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => resumeNameserverBatch(id),
    onSuccess: (result) => {
      queryClient.setQueryData(["nameserver-batch", result.id], (current: unknown) => {
        if (!current || typeof current !== "object") return current;
        return { ...current, ...result };
      });
      void queryClient.invalidateQueries({ queryKey: ["nameserver-batch", result.id] });
      void queryClient.invalidateQueries({ queryKey: ["nameserver-batches"] });
    },
  });
}

export function useStopNameserverBatch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => stopNameserverBatch(id),
    onSuccess: (result) => {
      queryClient.setQueryData(["nameserver-batch", result.id], (current: unknown) => {
        if (!current || typeof current !== "object") return current;
        return { ...current, ...result };
      });
      void queryClient.invalidateQueries({ queryKey: ["nameserver-batch", result.id] });
      void queryClient.invalidateQueries({ queryKey: ["nameserver-batches"] });
    },
  });
}

export function useMatchDomains() {
  return useMutation({
    mutationFn: (input: DomainMatchRequest) => matchDomains(input),
  });
}

export function useApplyNameservers() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ input, key }: { input: NameserverApplyRequest; key: string }) =>
      applyNameservers(input, key),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["domain"] });
      void queryClient.invalidateQueries({ queryKey: ["domains"] });
      void queryClient.invalidateQueries({ queryKey: ["stats"] });
    },
  });
}

export function useDisableDomainDnssec() {
  return useMutation({
    mutationFn: ({ id, key }: { id: string; key: string }) => disableDomainDnssec(id, key),
  });
}

export function useOperation(id: string | null) {
  return useQuery({
    queryKey: ["operation", id],
    queryFn: () => getOperation(id as string),
    enabled: Boolean(id),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status &&
        ["succeeded", "presumed_success", "partial", "failed", "interrupted"].includes(status)
        ? false
        : 1000;
    },
  });
}

export function useExportAccounts() {
  return useMutation({
    mutationFn: (
      input: Partial<AccountExportQuery> & {
        format?: AccountExportFormat;
      },
    ) => exportAccounts(input),
  });
}

export function useExportDomains() {
  return useMutation({
    mutationFn: (
      filters: Partial<DomainListQuery> & {
        scope?: "filtered" | "selected";
        ids?: string;
        format?: DomainExportFormat;
      },
    ) => exportDomains(filters),
  });
}

export function useDomainWhoisLookup() {
  return useMutation({
    mutationFn: ({ id, refresh }: { id: string; refresh?: boolean }) =>
      lookupDomainWhois(id, refresh === undefined ? {} : { refresh }),
  });
}

export function useResolveRegistrySnapshots() {
  return useMutation({
    mutationFn: (domainIds: string[]) => resolveRegistrySnapshots({ domainIds }),
  });
}

export function useDomainMatch(domain: string | null, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: ["domain-match", domain],
    queryFn: () => matchDomains({ names: [domain as string], normalize: true }),
    enabled: Boolean(domain) && (options.enabled ?? true),
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

export function useWhoisLookup() {
  return useMutation({
    mutationFn: ({ domain, refresh }: { domain: string; refresh?: boolean }) =>
      lookupWhois(refresh === undefined ? { domain } : { domain, refresh }),
  });
}

export function useCurrentWhoisJob(enabled = true) {
  return useQuery({
    queryKey: ["whois-job-current"],
    queryFn: getCurrentWhoisJob,
    enabled,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
}

export function useWhoisJob(id: string | null, enabled = true) {
  return useQuery({
    queryKey: ["whois-job", id],
    queryFn: () => getWhoisJob(id as string),
    enabled: enabled && Boolean(id),
    staleTime: 0,
    refetchOnWindowFocus: false,
    retry: false,
    refetchInterval: (query) => (query.state.data?.status === "running" ? 1000 : false),
  });
}

export function useCreateWhoisJob() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (domains: string[]) => createWhoisJob({ domains }),
    onSuccess: (job) => {
      queryClient.setQueryData(["whois-job", job.id], job);
      queryClient.setQueryData(["whois-job-current"], { job });
    },
  });
}

export function useRetryWhoisJob() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, domains }: { id: string; domains?: string[] }) => retryWhoisJob(id, domains),
    onSuccess: (job) => {
      queryClient.setQueryData(["whois-job", job.id], job);
      queryClient.setQueryData(["whois-job-current"], { job });
    },
  });
}

export function useExportWhoisJob() {
  return useMutation({
    mutationFn: ({ id, domains }: { id: string; domains?: string[] }) =>
      exportWhoisJobCsv(id, domains),
  });
}

export function useWhoisHistory(query: WhoisHistoryListQuery, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: ["whois-history", query],
    queryFn: () => getWhoisHistory(query),
    enabled: options.enabled ?? true,
    staleTime: 0,
    refetchOnWindowFocus: false,
    placeholderData: (previousData) => previousData,
    refetchInterval: (current) =>
      current.state.data?.items.some((item) => item.status === "running") ? 2000 : false,
  });
}

export function useWhoisHistoryJob(id: string | null, enabled = true) {
  return useQuery({
    queryKey: ["whois-history-job", id],
    queryFn: () => getWhoisHistoryJob(id as string),
    enabled: enabled && Boolean(id),
    staleTime: 0,
    refetchOnWindowFocus: false,
    retry: false,
    refetchInterval: (query) => (query.state.data?.status === "running" ? 1000 : false),
  });
}

export function useDeleteWhoisHistory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteWhoisHistory(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["whois-history"] });
    },
  });
}

export function useDeleteWhoisHistoryBatch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[]) => deleteWhoisHistoryBatch(ids),
    onSuccess: (_data, ids) => {
      for (const id of ids) queryClient.removeQueries({ queryKey: ["whois-history-job", id] });
      void queryClient.invalidateQueries({ queryKey: ["whois-history"] });
    },
  });
}

export function useClearWhoisHistory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => clearWhoisHistory(),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: ["whois-history-job"] });
      void queryClient.invalidateQueries({ queryKey: ["whois-history"] });
    },
  });
}

export function useExportWhoisHistory() {
  return useMutation({
    mutationFn: ({ id, domains }: { id: string; domains?: string[] }) =>
      exportWhoisHistoryCsv(id, domains),
  });
}
