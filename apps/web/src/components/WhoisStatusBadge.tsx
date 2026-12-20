import type { WhoisBatchItem, WhoisJobStatus } from "@domain-dashboard/shared";

export type WhoisDisplayStatus = WhoisBatchItem["status"];

export const WHOIS_JOB_STATUS_LABELS: Record<WhoisJobStatus, string> = {
  running: "进行中",
  completed: "已完成",
  interrupted: "已中断",
};

const JOB_STATUS_CLASS: Record<WhoisJobStatus, string> = {
  running: "status-pending_verification",
  completed: "status-active",
  interrupted: "status-expiring",
};

export function WhoisJobStatusBadge({ status, title }: { status: WhoisJobStatus; title?: string }) {
  return (
    <span className={`status ${JOB_STATUS_CLASS[status]}`} title={title}>
      <span className="status-dot" />
      {WHOIS_JOB_STATUS_LABELS[status]}
    </span>
  );
}

export const WHOIS_STATUS_LABELS: Record<WhoisDisplayStatus, string> = {
  queued: "排队中",
  running: "查询中",
  registered: "已注册",
  not_registered: "未注册",
  invalid: "无效域名",
  timeout: "查询超时",
  failed: "查询失败",
};

const STATUS_CLASS: Record<WhoisDisplayStatus, string> = {
  queued: "status-unknown",
  running: "status-pending_verification",
  registered: "status-active",
  not_registered: "status-transferring",
  invalid: "status-unknown",
  timeout: "status-expiring",
  failed: "status-suspended",
};

export function WhoisStatusBadge({
  status,
  title,
}: {
  status: WhoisDisplayStatus;
  title?: string;
}) {
  return (
    <span className={`status ${STATUS_CLASS[status]}`} title={title}>
      <span className="status-dot" />
      {WHOIS_STATUS_LABELS[status]}
    </span>
  );
}
