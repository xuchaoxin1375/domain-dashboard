import {
  ACCOUNT_DISPLAY_STATUS_RANK,
  type AccountSort,
  type AccountSummary,
  accountDisplayStatus,
  compareAccountIdentity,
  type DomainAccountDisplayStatus,
  type SortOrder,
  type SyncRunItem,
  sortAccounts,
} from "@domain-dashboard/shared";

export type AccountRowStatus = "testing" | "running" | "queued" | DomainAccountDisplayStatus;

/**
 * 账号表“连接状态”列的排序名次：进行中置顶，其余保持展示状态原序。
 * 降序由排序方向整体反转。测试中与同步中同属进行中状态，同组内按账号身份稳定排序。
 */
export const ACCOUNT_ROW_STATUS_RANK: Record<AccountRowStatus, number> = {
  testing: 0,
  running: 0,
  queued: 1,
  normal: ACCOUNT_DISPLAY_STATUS_RANK.normal + 2,
  auth_failed: ACCOUNT_DISPLAY_STATUS_RANK.auth_failed + 2,
  error: ACCOUNT_DISPLAY_STATUS_RANK.error + 2,
  unknown: ACCOUNT_DISPLAY_STATUS_RANK.unknown + 2,
};

export interface AccountRowStatusOptions {
  runItem?: Pick<SyncRunItem, "status"> | null;
  testing?: boolean;
}

export interface AccountTableRuntimeSortInput {
  runItemByAccount?: ReadonlyMap<string, Pick<SyncRunItem, "status">>;
  testingAccountId?: string | null;
}

export function resolveAccountRowStatus(
  account: AccountSummary,
  options: AccountRowStatusOptions = {},
): AccountRowStatus {
  if (options.testing) return "testing";
  if (options.runItem?.status === "running") return "running";
  if (options.runItem?.status === "queued") return "queued";
  return accountDisplayStatus(account);
}

/**
 * 账号表排序入口：非状态列沿用共享排序；状态列纳入界面当前可见的进行中状态
 * （测试中/同步中 → 排队中），随后保持 正常 → 认证失败 → 需要处理 → 未检查。
 */
export function sortAccountTableRows(
  accounts: readonly AccountSummary[],
  sort: AccountSort,
  order: SortOrder,
  runtime: AccountTableRuntimeSortInput = {},
): AccountSummary[] {
  if (sort !== "status") return sortAccounts(accounts, sort, order);
  const direction = order === "desc" ? -1 : 1;
  const rankById = new Map<string, number>();
  for (const account of accounts) {
    const status = resolveAccountRowStatus(account, {
      runItem: runtime.runItemByAccount?.get(account.id),
      testing: runtime.testingAccountId === account.id,
    });
    rankById.set(account.id, ACCOUNT_ROW_STATUS_RANK[status]);
  }
  return [...accounts].sort((a, b) => {
    const primary = (rankById.get(a.id) ?? 0) - (rankById.get(b.id) ?? 0);
    if (primary !== 0) return primary * direction;
    return compareAccountIdentity(a, b);
  });
}
