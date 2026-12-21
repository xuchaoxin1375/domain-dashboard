import type { AccountSummary, SyncRunCreateRequest } from "@domain-dashboard/shared";

/** 新建或从未同步过域名的 live 账号；已尝试失败或被跳过的账号不再持续纳入快捷同步。 */
export function accountPendingInitialSync(account: AccountSummary): boolean {
  return (
    account.kind === "live" &&
    account.lastListSyncAt === null &&
    account.status !== "error" &&
    account.lastErrorCode !== "PROVIDER_AUTH" &&
    !account.syncPaused
  );
}

export function selectAccountsPendingInitialSync(
  accounts: readonly AccountSummary[],
): AccountSummary[] {
  return accounts.filter(accountPendingInitialSync);
}

export function pendingInitialSyncSignature(accounts: readonly AccountSummary[]): string {
  return [...new Set(accounts.map((account) => account.id))].sort().join(",");
}

export function buildInitialSyncRequest(
  accounts: readonly AccountSummary[],
): SyncRunCreateRequest | null {
  const pending = selectAccountsPendingInitialSync(accounts);
  if (pending.length === 0) return null;
  return {
    accountIds: pending.map((account) => account.id),
    force: false,
  };
}
