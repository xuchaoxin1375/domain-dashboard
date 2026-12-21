import type { AccountSummary } from "@domain-dashboard/shared";
import { Icon } from "../lib/icons.js";

interface Props {
  accounts: readonly AccountSummary[];
  starting: boolean;
  blockedReason?: string | null;
  error?: string | null;
  primary?: boolean;
  onSync: () => void;
  onDismiss?: () => void;
}

export function PendingInitialSyncNotice({
  accounts,
  starting,
  blockedReason = null,
  error = null,
  primary = false,
  onSync,
  onDismiss,
}: Props) {
  if (accounts.length === 0) return null;
  const count = accounts.length;
  const labels = accounts
    .map((account) => account.label)
    .sort((a, b) => a.localeCompare(b, "zh-CN", { numeric: true, sensitivity: "base" }))
    .join("、");
  const disabled = starting || Boolean(blockedReason);
  const buttonTitle = blockedReason ?? "立即拉取这些账号的域名并更新本地缓存";

  return (
    <div className="pending-sync">
      <div className="alert alert-info pending-sync-notice" role="status">
        <Icon name="info" size={16} />
        <div className="pending-sync-copy">
          <strong>有 {count} 个账号尚未同步域名</strong>
          <span className="pending-sync-accounts truncate" title={labels}>
            {labels}
          </span>
          <span className="pending-sync-hint">
            {blockedReason ?? "点击后立即拉取这些账号的域名并更新本地缓存；不会修改名称服务器。"}
          </span>
        </div>
        <div className="pending-sync-actions">
          <button
            className={`btn ${primary ? "btn-primary" : "btn-secondary"} btn-sm`}
            type="button"
            disabled={disabled}
            title={buttonTitle}
            onClick={onSync}
          >
            {starting ? (
              <>
                <Icon name="loader" size={13} className="spin" /> 启动中…
              </>
            ) : (
              <>
                <Icon name="refresh" size={13} /> 同步新增账号域名（{count}）
              </>
            )}
          </button>
          {onDismiss ? (
            <button
              className="icon-btn pending-sync-close"
              type="button"
              aria-label="关闭待同步提示"
              title="关闭提示"
              onClick={onDismiss}
            >
              <Icon name="x" size={15} />
            </button>
          ) : null}
        </div>
      </div>
      {error ? (
        <div className="inline-error pending-sync-error" role="alert">
          <Icon name="alert" size={15} />
          <span>{error}</span>
        </div>
      ) : null}
    </div>
  );
}
