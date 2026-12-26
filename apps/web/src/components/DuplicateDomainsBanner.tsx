import type { AccountSummary } from "@domain-dashboard/shared";
import { PROVIDER_LABELS } from "@domain-dashboard/shared";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAccounts, useStats } from "../api/queries.js";
import { Icon } from "../lib/icons.js";
import { isSyncRunActive } from "../lib/sync-runs.js";
import { useSyncRunContext } from "./SyncRunProvider.js";
import { SyncScopeDialog } from "./SyncScopeDialog.js";

function isAuthBlocked(account: AccountSummary): boolean {
  return account.status === "error" && account.lastErrorCode === "PROVIDER_AUTH";
}

export function DuplicateDomainsBanner() {
  const statsQuery = useStats({});
  const accountsQuery = useAccounts();
  const { run, starting } = useSyncRunContext();
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);
  const [scopeOpen, setScopeOpen] = useState(false);
  const scopeButtonRef = useRef<HTMLButtonElement>(null);
  const wasScopeOpenRef = useRef(false);

  useEffect(() => {
    if (!wasScopeOpenRef.current || scopeOpen) {
      wasScopeOpenRef.current = scopeOpen;
      return;
    }
    wasScopeOpenRef.current = false;
    const frame = window.requestAnimationFrame(() => {
      scopeButtonRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [scopeOpen]);

  const stats = statsQuery.data;
  const accounts = useMemo(() => accountsQuery.data?.items ?? [], [accountsQuery.data]);
  const accountById = useMemo(
    () => new Map(accounts.map((account) => [account.id, account])),
    [accounts],
  );
  const duplicateIds = useMemo(() => stats?.duplicateAccountIds ?? [], [stats]);
  const duplicateKey = `${stats?.duplicateDomains ?? 0}:${duplicateIds.join(",")}`;
  const involvedAccounts = useMemo(
    () =>
      duplicateIds
        .map((id) => accountById.get(id))
        .filter((account): account is AccountSummary => Boolean(account)),
    [duplicateIds, accountById],
  );
  const involvedLiveIds = useMemo(
    () =>
      involvedAccounts.filter((account) => account.kind === "live").map((account) => account.id),
    [involvedAccounts],
  );

  if (statsQuery.isPending || statsQuery.isError) return null;
  if (accountsQuery.isPending || accountsQuery.isError) return null;
  if (!stats || stats.duplicateDomains <= 0) return null;
  if (dismissedKey === duplicateKey) return null;

  const labels = duplicateIds
    .map((id) => {
      const account = accountById.get(id);
      return account ? `${account.label}（${PROVIDER_LABELS[account.provider]}）` : id;
    })
    .sort((left, right) =>
      left.localeCompare(right, "zh-CN", { numeric: true, sensitivity: "base" }),
    );
  const authBlockedCount = involvedAccounts.filter(isAuthBlocked).length;
  const nonLiveCount = involvedAccounts.filter((account) => account.kind !== "live").length;
  const activeRun = isSyncRunActive(run) ? run : null;
  const blockedReason = activeRun
    ? "同步任务进行中，可在同步面板查看进度或取消"
    : starting
      ? "正在启动同步任务，请稍候"
      : involvedLiveIds.length === 0
        ? "涉及的账号中没有可同步的真实账号"
        : null;
  const disabled = Boolean(blockedReason);
  const hintParts = [
    blockedReason,
    blockedReason
      ? null
      : "通常来自域名迁移后旧账号尚未同步；更新相关账号会重新拉取列表并清理已转出的旧记录。",
    !blockedReason && authBlockedCount > 0
      ? `其中 ${authBlockedCount} 个认证失败账号需先检查凭据或配置。`
      : null,
    !blockedReason && nonLiveCount > 0 ? `另有 ${nonLiveCount} 个非 live 账号不可同步。` : null,
  ].filter((part): part is string => Boolean(part));
  const buttonTitle = blockedReason ?? "打开同步范围弹层并预选涉及的相关账号；不会自动开始同步";

  return (
    <>
      <div className="pending-sync">
        <div className="alert alert-warning pending-sync-notice" role="status">
          <Icon name="alert" size={16} />
          <div className="pending-sync-copy">
            <strong>发现 {stats.duplicateDomains.toLocaleString("zh-CN")} 个重复域名</strong>
            <span className="pending-sync-accounts truncate" title={labels.join("、")}>
              涉及 {duplicateIds.length} 个账号：{labels.join("、")}
            </span>
            <span className="pending-sync-hint">{hintParts.join(" ")}</span>
          </div>
          <div className="pending-sync-actions">
            <button
              ref={scopeButtonRef}
              className="btn btn-secondary btn-sm"
              type="button"
              disabled={disabled}
              title={buttonTitle}
              onClick={() => {
                if (disabled) return;
                setScopeOpen(true);
              }}
            >
              <Icon name="refresh" size={13} /> 更新相关账号（{involvedLiveIds.length}）
            </button>
            <button
              className="icon-btn pending-sync-close"
              type="button"
              aria-label="关闭重复域名提示"
              title="关闭提示"
              onClick={() => {
                setScopeOpen(false);
                setDismissedKey(duplicateKey);
              }}
            >
              <Icon name="x" size={15} />
            </button>
          </div>
        </div>
      </div>
      <SyncScopeDialog
        open={scopeOpen}
        onClose={() => setScopeOpen(false)}
        initialAccountIds={involvedLiveIds}
      />
    </>
  );
}
