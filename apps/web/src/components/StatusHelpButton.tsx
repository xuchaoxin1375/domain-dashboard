import type { NormalizedStatus } from "@domain-dashboard/shared";
import { useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../lib/icons.js";
import { Dialog } from "./Dialog.js";
import { StatusBadge } from "./StatusBadge.js";

interface StatusRule {
  status: NormalizedStatus;
  rule: string;
}

const STANDARD_STATUS_RULES: StatusRule[] = [
  {
    status: "active",
    rule: "注册商未返回停用、hold、待验证、转移、赎回等异常，且到期时间在 30 天之后。",
  },
  {
    status: "expiring",
    rule: "标准状态正常，且到期时间在 30 天以内（尚未过期）。",
  },
  {
    status: "expired",
    rule: "已超过到期时间，或注册商返回已过期状态。",
  },
  {
    status: "grace",
    rule: "注册商处于到期后宽限期（Spaceship grace1/grace2、Hostinger restoring、OpenProvider soft quarantine 等）。",
  },
  {
    status: "redemption",
    rule: "注册商处于赎回期（Spaceship redemption、OpenProvider RRQ、hard quarantine 或 restorable 窗口等）。",
  },
  {
    status: "pending_delete",
    rule: "注册商返回待删除（pendingDelete、pending_delete、DEL 等）。",
  },
  {
    status: "suspended",
    rule: "注册商返回停用、hold 或 suspensions；对应分类“被停止解析”。",
  },
  {
    status: "pending_verification",
    rule: "等待联系人/邮箱验证或注册处理（verification/failed、pending_verification、pending_setup、PEN/PRE 等）。",
  },
  {
    status: "transferring",
    rule: "转移进行中或已排期（pendingTransfer、transferring、SCH、REQ + TRANSFER 等）。",
  },
  {
    status: "unknown",
    rule: "注册商返回无法识别的状态，或缺少有效到期时间；不会强行归为正常。",
  },
];

export function StatusHelpDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (typeof document === "undefined") return null;
  return createPortal(
    <Dialog
      open={open}
      onClose={onClose}
      title="状态判断标准"
      subtitle="状态来自最近一次成功同步的注册商数据，不实时探测 DNS；账号认证失败时数据可能已过期。"
      width={640}
      footer={
        <button className="btn btn-primary" type="button" onClick={onClose}>
          知道了
        </button>
      }
    >
      <div className="status-help">
        <div className="alert alert-warning">
          <Icon name="alert" size={16} />
          <div>
            <strong>数据过期提示与两个独立维度</strong>
            <br />
            所属账号认证失败（账号状态为 <code>error</code> 且错误码为 <code>PROVIDER_AUTH</code>
            ）时，域名数据停留在上次成功同步：原标准状态为“正常”的域名在「域名状态」列不再显示绿色“正常”，改以中性灰显示“数据过期”；被停止解析、宽限期、赎回期等其他状态照常显示。「账号状态」列独立展示账号连接状态（正常
            / 认证失败 / 需要处理 / 未检查），账号恢复认证并成功同步后自动恢复。
          </div>
        </div>
        <p className="status-help-intro">
          标准状态由同步时注册商返回的字段归一化得到；不同注册商的字段优先级与映射见文档《域名状态判定与显示规则》。
        </p>
        <ul className="status-help-list">
          {STANDARD_STATUS_RULES.map((entry) => (
            <li key={entry.status} className="status-help-item">
              <StatusBadge status={entry.status} />
              <span>{entry.rule}</span>
            </li>
          ))}
        </ul>
        <p className="status-help-note">
          分类“正常”要求域名既不属于认证失败账号，也不是 <code>suspended</code>
          （被停止解析）；分类“账号认证失败”包含认证失败账号的全部域名。筛选与排序按标准状态（“标准状态”筛选中的“正常”仍包含显示为“数据过期”的域名），不按“数据过期”提示或账号状态筛选。
        </p>
      </div>
    </Dialog>,
    document.body,
  );
}

export function StatusHelpButton({ label }: { label?: string } = {}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        className={label ? "btn btn-ghost btn-sm" : "th-info"}
        type="button"
        aria-label="查看状态判断标准"
        aria-haspopup="dialog"
        title={label ? undefined : "查看状态判断标准"}
        onClick={(event) => {
          event.stopPropagation();
          setOpen(true);
        }}
      >
        <Icon name="info" size={label ? 14 : 15} />
        {label}
      </button>
      <StatusHelpDialog open={open} onClose={() => setOpen(false)} />
    </>
  );
}
