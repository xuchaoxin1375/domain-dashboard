import type { AccountSummary } from "./schemas.js";
import {
  type AccountSort,
  type DomainAccountDisplayStatus,
  resolveDomainAccountDisplayStatus,
  type SortOrder,
} from "./status.js";
import type { SyncRunSkipReason } from "./sync-runs.js";

/** 账号身份键的规范化规则：去首尾空白并忽略大小写；label 只作显示名，不参与身份。 */
export function normalizeAccountIdentifier(value: string): string {
  return value.trim().toLowerCase();
}

export function accountIdentityKey(provider: string, account: string): string {
  return `${provider}:${normalizeAccountIdentifier(account)}`;
}

export function accountDisplayStatus(account: AccountSummary): DomainAccountDisplayStatus {
  return resolveDomainAccountDisplayStatus(
    account.status,
    account.lastErrorCode === "PROVIDER_AUTH",
  );
}

/** 账号展示状态排序名次：与表格/筛选中的 正常、认证失败、需要处理、未检查 一致。 */
export const ACCOUNT_DISPLAY_STATUS_RANK: Record<DomainAccountDisplayStatus, number> = {
  normal: 0,
  auth_failed: 1,
  error: 2,
  unknown: 3,
};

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
      return (
        ACCOUNT_DISPLAY_STATUS_RANK[accountDisplayStatus(a)] -
        ACCOUNT_DISPLAY_STATUS_RANK[accountDisplayStatus(b)]
      );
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
