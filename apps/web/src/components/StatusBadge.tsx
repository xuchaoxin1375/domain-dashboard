import {
  DATA_STALE_STATUS,
  DOMAIN_DISPLAY_STATUS_LABELS,
  type NormalizedStatus,
  resolveDomainDisplayStatus,
} from "@domain-dashboard/shared";

export function StatusBadge({
  status,
  accountBlocked = false,
  showScope = false,
}: {
  status: NormalizedStatus;
  accountBlocked?: boolean;
  showScope?: boolean;
}) {
  const display = resolveDomainDisplayStatus(status, accountBlocked);
  return (
    <span
      className={`status status-${display}`}
      title={
        display === DATA_STALE_STATUS
          ? "所属账号认证失败，域名状态停留在上次成功同步的数据，可能已过期"
          : undefined
      }
    >
      <span className="status-dot" />
      <span className="status-text">
        {showScope ? <span className="status-scope">域名：</span> : null}
        {DOMAIN_DISPLAY_STATUS_LABELS[display] ?? display}
      </span>
    </span>
  );
}
