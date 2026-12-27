import type { AccountSummary, SyncRunItem } from "@domain-dashboard/shared";
import { Icon } from "../lib/icons.js";
import { syncItemPhaseLabel, syncItemShortLabel } from "../lib/sync-runs.js";
import { AccountStatusBadge } from "./AccountStatusBadge.js";

export function AccountStatusCell({
  account,
  runItem = null,
  testing = false,
  showScope = false,
}: {
  account: Pick<AccountSummary, "status" | "lastErrorCode">;
  runItem?: SyncRunItem | null;
  testing?: boolean;
  /** 卡片等缺少列头上下文的场景显示“账号：”范围前缀。 */
  showScope?: boolean;
}) {
  if (testing) {
    return (
      <span className="testing" title="正在测试连接状态">
        <Icon name="loader" size={14} className="spin" /> 测试中…
      </span>
    );
  }
  if (runItem && (runItem.status === "running" || runItem.status === "queued")) {
    return (
      <span className="testing" title={`同步状态：${syncItemPhaseLabel(runItem)}`}>
        {runItem.status === "queued" ? (
          <Icon name="clock" size={14} />
        ) : (
          <Icon name="loader" size={14} className="spin" />
        )}
        {syncItemShortLabel(runItem)}
      </span>
    );
  }
  return (
    <AccountStatusBadge
      status={account.status}
      accountBlocked={account.lastErrorCode === "PROVIDER_AUTH"}
      showScope={showScope}
    />
  );
}
