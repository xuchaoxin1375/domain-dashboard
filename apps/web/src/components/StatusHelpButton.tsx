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
    rule: "注册商返回停用、hold 或 suspensions，对应分类中的“被停止解析”。",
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
      {createPortal(
        <Dialog
          open={open}
          onClose={() => setOpen(false)}
          title="状态判断标准"
          subtitle="状态来自最近一次成功同步的注册商数据，不实时探测 DNS；账号认证失败时数据可能已过期。"
          width={640}
          footer={
            <button className="btn btn-primary" type="button" onClick={() => setOpen(false)}>
              知道了
            </button>
          }
        >
          <div className="status-help">
            <div className="alert alert-warning">
              <Icon name="alert" size={16} />
              <div>
                <strong>所属账号被封优先提示</strong>
                <br />
                所属账号认证失败（账号状态为 <code>error</code> 且错误码为{" "}
                <code>PROVIDER_AUTH</code>
                ）时，原标准状态为“正常”的域名不再显示“正常”，改显红色“所属账号被封”；停用、宽限、赎回等其他状态照常显示。账号恢复认证并成功同步后自动恢复为原状态。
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
              账号分类“正常域名”要求域名既不属于认证失败账号，也不是 <code>suspended</code>
              （被停止解析）。筛选与排序仍基于域名的标准状态。
            </p>
          </div>
        </Dialog>,
        document.body,
      )}
    </>
  );
}
