import type { AccountOrigin, ProviderId } from "@domain-dashboard/shared";
import { type ReactNode, useState } from "react";
import { Icon } from "../lib/icons.js";
import { Dialog } from "./Dialog.js";
import { ProviderBadge } from "./ProviderBadge.js";

export interface AccountRemoveTarget {
  id: string;
  label: string;
  provider: ProviderId;
  origin: AccountOrigin;
  kind: "live" | "mock";
  domainCount: number;
}

export function accountRemoveTotalDomains(targets: AccountRemoveTarget[]): number {
  return targets.reduce((sum, target) => sum + target.domainCount, 0);
}

export function accountRemoveConfirmLabel(targets: AccountRemoveTarget[], busy: boolean): string {
  if (busy) return "移除中…";
  const totalDomains = accountRemoveTotalDomains(targets);
  if (totalDomains > 0) {
    return `移除 ${targets.length > 1 ? `${targets.length} 个账号及 ` : "账号及 "}${totalDomains} 个域名缓存`;
  }
  return targets.length > 1 ? `移除 ${targets.length} 个账号` : "移除账号";
}

function originLabel(target: AccountRemoveTarget): string {
  if (target.kind === "mock") return "Mock 账号";
  return target.origin === "config" ? "配置来源" : "手动添加";
}

export function AccountRemoveSummary({
  targets,
  error = null,
  children,
}: {
  targets: AccountRemoveTarget[];
  error?: string | null;
  children?: ReactNode;
}) {
  const totalDomains = accountRemoveTotalDomains(targets);
  return (
    <div className="remove-body">
      <div className={`alert ${totalDomains > 0 ? "alert-warning" : "alert-info"}`}>
        <Icon name={totalDomains > 0 ? "alert" : "info"} size={16} />
        <div>
          {totalDomains > 0 ? (
            <>
              <strong>将删除本地域名缓存</strong>：共 {totalDomains.toLocaleString("zh-CN")}{" "}
              个域名缓存会随账号一并移除；需要时可重新导入 CSV 并同步恢复。
            </>
          ) : (
            <>
              <strong>没有本地域名缓存</strong>：只会删除本地账号与凭据密文。
            </>
          )}
        </div>
      </div>

      <ul className="remove-account-list">
        {targets.map((target) => (
          <li key={target.id} className="remove-account-item">
            <div className="remove-account-main">
              <strong title={target.label}>{target.label}</strong>
              <span className="remove-account-meta">
                <ProviderBadge provider={target.provider} />
                <span>{originLabel(target)}</span>
              </span>
            </div>
            <span className="remove-account-count">
              {target.domainCount.toLocaleString("zh-CN")} 个域名缓存
            </span>
          </li>
        ))}
      </ul>

      <p className="field-help">
        移除后：本地账号与凭据密文会被删除；该账号的本地域名缓存一并删除；已有名称服务器操作审计保留域名名称与结果；注册商后台的域名不受影响。重新导入
        CSV 后会创建新的本地账号。
      </p>

      {children}

      {error ? (
        <div className="inline-error" role="alert">
          <Icon name="alert" size={15} />
          <span>{error}</span>
        </div>
      ) : null}
    </div>
  );
}

interface Props {
  open: boolean;
  targets: AccountRemoveTarget[];
  allowConfigWriteback?: boolean;
  busy?: boolean;
  error?: string | null;
  onClose: () => void;
  onConfirm: (options: { removeConfigRow: boolean }) => void;
}

export function AccountRemoveDialog({
  open,
  targets,
  allowConfigWriteback = false,
  busy = false,
  error = null,
  onClose,
  onConfirm,
}: Props) {
  const targetKey = targets.map((target) => target.id).join(",");
  const [configChoice, setConfigChoice] = useState<{ key: string; value: boolean }>({
    key: "",
    value: true,
  });
  const removeConfigRow = open && configChoice.key === targetKey ? configChoice.value : true;

  if (targets.length === 0) return null;
  const single = targets.length === 1 ? targets[0] : null;

  return (
    <Dialog
      open={open}
      onClose={busy ? () => undefined : onClose}
      title={single ? "移除账号" : `移除 ${targets.length} 个账号`}
      subtitle="仅删除本地数据，不影响注册商后台的域名，也不会执行 NS 变更。"
      width={560}
      footer={
        <>
          <span className="field-help" style={{ marginRight: "auto" }}>
            {error ? "" : "确认后立即删除本地数据。"}
          </span>
          <button className="btn btn-ghost" type="button" disabled={busy} onClick={onClose}>
            取消
          </button>
          <button
            className="btn btn-danger"
            type="button"
            disabled={busy}
            onClick={() => onConfirm({ removeConfigRow: allowConfigWriteback && removeConfigRow })}
          >
            {accountRemoveConfirmLabel(targets, busy)}
          </button>
        </>
      }
    >
      <AccountRemoveSummary targets={targets} error={error}>
        {allowConfigWriteback ? (
          <label className="check-row remove-config-row">
            <input
              type="checkbox"
              checked={removeConfigRow}
              disabled={busy}
              onChange={(event) => setConfigChoice({ key: targetKey, value: event.target.checked })}
            />
            <span>
              <strong>同时从配置文件 CSV 删除对应行</strong>
              <br />
              <span className="subtle">
                只删除该账号所在行，保留表头、其他行、BOM
                与换行格式；凭据列不会回传或重写。删除后无法在面板恢复该行；若 CSV
                中已无对应行则仅删除本地账号。
              </span>
            </span>
          </label>
        ) : null}
      </AccountRemoveSummary>
    </Dialog>
  );
}
