import type { AccountSummary } from "@domain-dashboard/shared";
import { accountDisplayStatus } from "./sync-scope.js";

export const RECENT_ACCOUNT_WINDOW_DAYS = 7;
export const ACCOUNT_HEALTH_DEFAULT_LIMIT = 6;
const DAY_MS = 24 * 60 * 60 * 1000;

export type AccountHealthStatusFilter = "normal" | "problem" | "unknown";
export const ACCOUNT_HEALTH_STATUS_LABELS: Record<AccountHealthStatusFilter, string> = {
  normal: "正常",
  problem: "需要处理",
  unknown: "未检查",
};

export interface AccountHealthView {
  problemCount: number;
  healthyCount: number;
  uncheckedCount: number;
  focusCount: number;
  visibleAccounts: AccountSummary[];
  remainingAccounts: AccountSummary[];
}

export function accountHasProblem(account: AccountSummary): boolean {
  const status = accountDisplayStatus(account);
  return status === "auth_failed" || status === "error";
}

export function accountMatchesHealthStatus(
  account: AccountSummary,
  filter: AccountHealthStatusFilter,
): boolean {
  if (filter === "problem") return accountHasProblem(account);
  return accountDisplayStatus(account) === filter;
}

export function accountAddedWithinWindow(
  account: AccountSummary,
  nowMs: number,
  days = RECENT_ACCOUNT_WINDOW_DAYS,
): boolean {
  const createdMs = Date.parse(account.createdAt);
  if (Number.isNaN(createdMs)) return false;
  return nowMs - createdMs <= days * DAY_MS;
}

export function isAccountHealthFocus(account: AccountSummary, nowMs: number): boolean {
  return accountHasProblem(account) || accountAddedWithinWindow(account, nowMs);
}

function healthSortRank(account: AccountSummary, nowMs: number): number {
  if (accountHasProblem(account)) return 0;
  if (accountAddedWithinWindow(account, nowMs)) return 1;
  return 2;
}

function safeTime(value: string): number {
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function sortAccountsForHealth(
  accounts: readonly AccountSummary[],
  nowMs = Date.now(),
): AccountSummary[] {
  return [...accounts].sort((left, right) => {
    const leftRank = healthSortRank(left, nowMs);
    const rightRank = healthSortRank(right, nowMs);
    if (leftRank !== rightRank) return leftRank - rightRank;
    if (leftRank === 1) {
      const createdDiff = safeTime(right.createdAt) - safeTime(left.createdAt);
      if (createdDiff !== 0) return createdDiff;
    }
    return (
      right.domainCount - left.domainCount ||
      left.label.localeCompare(right.label, "zh-CN", { numeric: true, sensitivity: "base" })
    );
  });
}

export function buildAccountHealthView(
  accounts: readonly AccountSummary[],
  options: {
    nowMs?: number;
    limit?: number;
    statusFilter?: AccountHealthStatusFilter | null;
  } = {},
): AccountHealthView {
  const nowMs = options.nowMs ?? Date.now();
  const limit = options.limit ?? ACCOUNT_HEALTH_DEFAULT_LIMIT;
  const sorted = sortAccountsForHealth(accounts, nowMs);
  const focusAccounts = sorted.filter((account) => isAccountHealthFocus(account, nowMs));
  const statusFilter = options.statusFilter ?? null;
  let healthyCount = 0;
  let problemCount = 0;
  let uncheckedCount = 0;
  for (const account of accounts) {
    const status = accountDisplayStatus(account);
    if (status === "normal") healthyCount += 1;
    else if (status === "unknown") uncheckedCount += 1;
    else problemCount += 1;
  }
  const previewAccounts = focusAccounts.slice(0, limit);
  const previewIds = new Set(previewAccounts.map((account) => account.id));
  const remainingAccounts = sorted.filter((account) => !previewIds.has(account.id));
  const visibleAccounts = statusFilter
    ? sorted.filter((account) => accountMatchesHealthStatus(account, statusFilter))
    : previewAccounts;
  return {
    problemCount,
    healthyCount,
    uncheckedCount,
    focusCount: focusAccounts.length,
    visibleAccounts,
    remainingAccounts,
  };
}
