import {
  DOMAIN_DISPLAY_STATUS_LABELS,
  type NormalizedStatus,
  resolveDomainDisplayStatus,
} from "@domain-dashboard/shared";

export function StatusBadge({
  status,
  accountBlocked = false,
}: {
  status: NormalizedStatus;
  accountBlocked?: boolean;
}) {
  const display = resolveDomainDisplayStatus(status, accountBlocked);
  return (
    <span
      className={`status status-${display}`}
      title={
        display === "account_blocked"
          ? "所属账号认证失败，无法确认域名当前状态；依据为该账号最近一次成功同步的数据"
          : undefined
      }
    >
      <span className="status-dot" />
      {DOMAIN_DISPLAY_STATUS_LABELS[display] ?? display}
    </span>
  );
}
