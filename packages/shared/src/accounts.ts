import type { AccountSummary } from "./schemas.js";
import {
  ACCOUNT_KIND_FILTER_VALUES,
  ACCOUNT_SORTS,
  ACCOUNT_STATUS_FILTER_VALUES,
  ACCOUNT_STATUSES,
  ACCOUNT_SYNC_FILTER_VALUES,
  type AccountKindFilter,
  type AccountSort,
  type AccountStatusFilter,
  type AccountSyncFilter,
  DOMAIN_ACCOUNT_STATUS_LABELS,
  type DomainAccountDisplayStatus,
  PROVIDER_LABELS,
  PROVIDERS,
  type ProviderId,
  resolveDomainAccountDisplayStatus,
  type SortOrder,
} from "./status.js";
import type { SyncRunSkipReason } from "./sync-runs.js";

export const ACCOUNT_STATUS_FILTER_LABELS: Record<AccountStatusFilter, string> = {
  ...DOMAIN_ACCOUNT_STATUS_LABELS,
  attention: "异常（认证失败/需要处理）",
};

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

export interface AccountQueryParams {
  get(name: string): string | null;
}

export function parseAccountFilters(params: AccountQueryParams): AccountFilterState {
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

export function accountDisplayStatus(account: AccountSummary): DomainAccountDisplayStatus {
  return resolveDomainAccountDisplayStatus(
    account.status,
    account.lastErrorCode === "PROVIDER_AUTH",
  );
}

export function accountSkipPreview(
  account: AccountSummary,
  skipFreshMinutes: number,
  nowMs = Date.now(),
): SyncRunSkipReason | null {
  if (account.syncPaused) return "paused";
  if (account.lastErrorCode === "PROVIDER_AUTH") return "auth_blocked";
  if (skipFreshMinutes > 0 && account.status !== "error" && account.lastListSyncAt) {
    const last = Date.parse(account.lastListSyncAt);
    if (Number.isFinite(last) && nowMs - last < skipFreshMinutes * 60_000) return "fresh";
  }
  return null;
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
    return [
      account.label,
      account.id,
      account.provider,
      PROVIDER_LABELS[account.provider],
      account.profile.loginName ?? "",
      account.profile.email ?? "",
      account.profile.name ?? "",
      account.profile.externalId ?? "",
    ]
      .join(" ")
      .toLowerCase()
      .includes(needle);
  });
}

function accountSkipRank(account: AccountSummary): number {
  if (account.lastErrorCode === "PROVIDER_AUTH") return 2;
  if (account.syncPaused) return 1;
  return 0;
}

function compareProfileField(
  a: AccountSummary,
  b: AccountSummary,
  field: "loginName" | "email" | "name" | "externalId",
): number {
  return (a.profile[field] ?? "").localeCompare(b.profile[field] ?? "", "zh-CN", {
    numeric: true,
    sensitivity: "base",
  });
}

export function compareAccountIdentity(a: AccountSummary, b: AccountSummary): number {
  return (
    a.label.localeCompare(b.label, "zh-CN", { numeric: true, sensitivity: "base" }) ||
    a.id.localeCompare(b.id)
  );
}

export function compareAccountField(
  a: AccountSummary,
  b: AccountSummary,
  sort: AccountSort,
): number {
  switch (sort) {
    case "account":
      return a.label.localeCompare(b.label, "zh-CN", {
        numeric: true,
        sensitivity: "base",
      });
    case "loginName":
    case "email":
    case "name":
    case "externalId":
      return compareProfileField(a, b, sort);
    case "provider":
      return a.provider.localeCompare(b.provider);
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

export function sortAccounts(
  accounts: readonly AccountSummary[],
  sort: AccountSort,
  order: SortOrder,
): AccountSummary[] {
  const direction = order === "desc" ? -1 : 1;
  return [...accounts].sort((a, b) => {
    const primary = compareAccountField(a, b, sort);
    if (primary !== 0) return primary * direction;
    return compareAccountIdentity(a, b);
  });
}

export {
  ACCOUNT_KIND_FILTER_VALUES,
  ACCOUNT_SORTS,
  ACCOUNT_STATUS_FILTER_VALUES,
  ACCOUNT_SYNC_FILTER_VALUES,
};
