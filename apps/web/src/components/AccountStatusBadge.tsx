import {
  type AccountStatus,
  DOMAIN_ACCOUNT_STATUS_LABELS,
  resolveDomainAccountDisplayStatus,
} from "@domain-dashboard/shared";

export function AccountStatusBadge({
  status,
  accountBlocked = false,
  showScope = false,
}: {
  status: AccountStatus;
  accountBlocked?: boolean;
  showScope?: boolean;
}) {
  const display = resolveDomainAccountDisplayStatus(status, accountBlocked);
  const title =
    display === "auth_failed"
      ? "所属账号认证失败（PROVIDER_AUTH），无法同步最新数据"
      : display === "error"
        ? "所属账号连接或同步异常，等待处理"
        : display === "unknown"
          ? "所属账号尚未检查连接状态"
          : "所属账号连接正常";
  return (
    <span className={`status account-status-${display}`} title={title}>
      <span className="status-dot" />
      <span className="status-text">
        {showScope ? <span className="status-scope">账号：</span> : null}
        {DOMAIN_ACCOUNT_STATUS_LABELS[display]}
      </span>
    </span>
  );
}
