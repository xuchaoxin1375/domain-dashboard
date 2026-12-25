import { useMemo, useState } from "react";
import { useAccounts } from "../api/queries.js";
import {
  buildInitialSyncRequest,
  pendingInitialSyncSignature,
  selectAccountsPendingInitialSync,
} from "../lib/initial-sync.js";
import { PendingInitialSyncNotice } from "./PendingInitialSyncNotice.js";
import { useSyncRunContext } from "./SyncRunProvider.js";

/** 账号页与概览页共用的“从未同步账号”提示条：直接以 accountIds + force:false 启动同步。 */
export function PendingInitialSyncBanner() {
  const accountsQuery = useAccounts();
  const { run, starting, start } = useSyncRunContext();
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const accounts = accountsQuery.data?.items ?? [];
  const pendingAccounts = useMemo(() => selectAccountsPendingInitialSync(accounts), [accounts]);
  const pendingKey = useMemo(() => pendingInitialSyncSignature(pendingAccounts), [pendingAccounts]);
  if (accountsQuery.isPending || accountsQuery.isError) return null;
  if (pendingAccounts.length === 0 || dismissedKey === pendingKey) return null;
  const activeRun = run?.status === "running" ? run : null;
  const blockedReason = activeRun
    ? "同步任务进行中，可在同步面板查看进度或取消"
    : starting
      ? "正在启动同步任务，请稍候"
      : null;

  async function syncPendingAccounts() {
    if (blockedReason) return;
    const request = buildInitialSyncRequest(pendingAccounts);
    if (!request) return;
    setError(null);
    const started = await start(request, {
      onError: (message) => setError(message),
    });
    if (started) setError(null);
  }

  function dismiss() {
    setDismissedKey(pendingKey);
    setError(null);
  }

  return (
    <PendingInitialSyncNotice
      accounts={pendingAccounts}
      starting={starting}
      blockedReason={blockedReason}
      error={error}
      onSync={() => void syncPendingAccounts()}
      onDismiss={dismiss}
    />
  );
}
