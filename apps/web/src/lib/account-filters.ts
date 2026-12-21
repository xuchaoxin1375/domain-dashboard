import {
  type AccountSummary,
  DOMAIN_ACCOUNT_DISPLAY_STATUSES,
  DOMAIN_ACCOUNT_STATUS_LABELS,
  PROVIDER_LABELS,
  PROVIDERS,
  type ProviderId,
} from "@domain-dashboard/shared";
import { accountDisplayStatus, accountSkipPreview } from "./sync-scope.js";

export const ACCOUNT_STATUS_FILTER_VALUES = [
  ...DOMAIN_ACCOUNT_DISPLAY_STATUSES,
  "attention",
] as const;
export type AccountStatusFilter = (typeof ACCOUNT_STATUS_FILTER_VALUES)[number];
export const ACCOUNT_STATUS_FILTER_LABELS: Record<AccountStatusFilter, string> = {
  ...DOMAIN_ACCOUNT_STATUS_LABELS,
  attention: "异常（认证失败/需要处理）",
};
export const ACCOUNT_KIND_FILTER_VALUES = ["live", "mock"] as const;
export type AccountKindFilter = (typeof ACCOUNT_KIND_FILTER_VALUES)[number];
export const ACCOUNT_SYNC_FILTER_VALUES = [
  "participating",
  "paused",
  "auth_blocked",
  "fresh",
] as const;
export type AccountSyncFilter = (typeof ACCOUNT_SYNC_FILTER_VALUES)[number];

export const ACCOUNT_KIND_FILTER_LABELS: Record<AccountKindFilter, string> = {
  live: "真实",
  mock: "Mock",
};

export const ACCOUNT_SYNC_FILTER_LABELS: Record<AccountSyncFilter, string> = {
  participating: "将参与",
  paused: "手动跳过",
  auth_blocked: "认证失败阻断",
  fresh: "近期已同步",
};

export interface AccountFilterState {
  q: string;
  provider: "" | ProviderId;
  kind: "" | AccountKindFilter;
  status: "" | AccountStatusFilter;
  sync: "" | AccountSyncFilter;
}

export const EMPTY_ACCOUNT_FILTERS: AccountFilterState = {
  q: "",
  provider: "",
  kind: "",
  status: "",
  sync: "",
};

export function parseAccountFilters(params: URLSearchParams): AccountFilterState {
  const provider = params.get("provider") ?? "";
  const kind = params.get("kind") ?? "";
  const status = params.get("status") ?? "";
  const sync = params.get("sync") ?? "";
  return {
    q: params.get("q") ?? "",
    provider: PROVIDERS.includes(provider as ProviderId) ? (provider as ProviderId) : "",
    kind: ACCOUNT_KIND_FILTER_VALUES.includes(kind as AccountKindFilter)
      ? (kind as AccountKindFilter)
      : "",
    status: ACCOUNT_STATUS_FILTER_VALUES.includes(status as AccountStatusFilter)
      ? (status as AccountStatusFilter)
      : "",
    sync: ACCOUNT_SYNC_FILTER_VALUES.includes(sync as AccountSyncFilter)
      ? (sync as AccountSyncFilter)
      : "",
  };
}

export function hasAccountFilters(filters: AccountFilterState): boolean {
  return Boolean(
    filters.q.trim() || filters.provider || filters.kind || filters.status || filters.sync,
  );
}

export function accountMatchesStatusFilter(
  account: AccountSummary,
  status: AccountFilterState["status"],
): boolean {
  if (!status) return true;
  const displayStatus = accountDisplayStatus(account);
  if (status === "attention") {
    return displayStatus === "auth_failed" || displayStatus === "error";
  }
  return displayStatus === status;
}

export function filterAccounts(
  accounts: readonly AccountSummary[],
  filters: AccountFilterState,
  skipFreshMinutes: number,
  nowMs = Date.now(),
): AccountSummary[] {
  const needle = filters.q.trim().toLowerCase();
  return accounts.filter((account) => {
    if (filters.provider && account.provider !== filters.provider) return false;
    if (filters.kind && account.kind !== filters.kind) return false;
    if (!accountMatchesStatusFilter(account, filters.status)) return false;
    if (filters.sync) {
      const reason = accountSkipPreview(account, skipFreshMinutes, nowMs);
      if (filters.sync === "participating" ? reason !== null : reason !== filters.sync)
        return false;
    }
    if (!needle) return true;
    return [account.label, account.id, account.provider, PROVIDER_LABELS[account.provider]]
      .join(" ")
      .toLowerCase()
      .includes(needle);
  });
}
