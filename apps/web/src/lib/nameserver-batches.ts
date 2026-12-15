import type {
  NameserverBatchCore,
  NameserverBatchPauseCodeValue,
  NameserverBatchStatusValue,
  OperationItem,
  OperationStatus,
  OperationSummary,
} from "@domain-dashboard/shared";

export const BATCH_STATUS_LABELS: Record<NameserverBatchStatusValue, string> = {
  pending: "等待开始",
  running: "执行中",
  paused: "已暂停",
  stopped: "已停止",
  completed: "已完成",
  partial: "部分成功",
  failed: "失败",
};

export const BATCH_STATUS_CLASS: Record<NameserverBatchStatusValue, string> = {
  pending: "status-pending_verification",
  running: "status-transferring",
  paused: "status-expiring",
  stopped: "status-unknown",
  completed: "status-active",
  partial: "status-expiring",
  failed: "status-suspended",
};

export const BATCH_PAUSE_LABELS: Record<NameserverBatchPauseCodeValue, string> = {
  rate_limited: "注册商限流",
  auth: "注册商认证失败",
  interrupted: "服务重启中断",
  apply_failed: "下一批提交失败",
};

export const OPERATION_STATUS_LABELS: Record<OperationStatus, string> = {
  queued: "排队中",
  running: "执行中",
  succeeded: "成功",
  partial: "部分成功",
  failed: "失败",
  interrupted: "已中断",
};

export function isBatchActive(status: NameserverBatchStatusValue): boolean {
  return status === "pending" || status === "running";
}

/** Map a child operation status onto the closest batch status for badges. */
export function childBatchStatus(status: OperationStatus): NameserverBatchStatusValue {
  switch (status) {
    case "queued":
      return "pending";
    case "running":
      return "running";
    case "succeeded":
      return "completed";
    case "partial":
      return "partial";
    case "interrupted":
      return "paused";
    case "failed":
      return "failed";
  }
}

export function isBatchResumable(status: NameserverBatchStatusValue): boolean {
  return status === "paused" || status === "stopped";
}

export function isBatchTerminal(status: NameserverBatchStatusValue): boolean {
  return status === "completed" || status === "partial" || status === "failed";
}

/** Count terminal items of a running child operation for live progress. */
export function summarizeOperationItems(items: readonly OperationItem[]): OperationSummary {
  const summary: OperationSummary = { total: items.length, succeeded: 0, failed: 0, unknown: 0 };
  for (const item of items) {
    if (item.status === "succeeded") summary.succeeded += 1;
    else if (item.status === "failed") summary.failed += 1;
    else if (item.status === "unknown") summary.unknown += 1;
  }
  return summary;
}

export function addOperationSummaries(
  left: OperationSummary,
  right: OperationSummary,
): OperationSummary {
  return {
    total: left.total + right.total,
    succeeded: left.succeeded + right.succeeded,
    failed: left.failed + right.failed,
    unknown: left.unknown + right.unknown,
  };
}

export function batchProgressPercent(
  batch: Pick<NameserverBatchCore, "processedDomains" | "totalDomains">,
): number {
  if (batch.totalDomains === 0) return 0;
  return Math.min(100, Math.round((batch.processedDomains / batch.totalDomains) * 100));
}

/** Human-readable position such as "第 2 / 3 批". */
export function batchPosition(
  batch: Pick<NameserverBatchCore, "currentBatchIndex" | "nextBatchIndex" | "totalBatches">,
): string {
  const index = batch.currentBatchIndex ?? batch.nextBatchIndex;
  if (batch.totalBatches === 0) return "0 / 0 批";
  return `第 ${Math.min(index + 1, batch.totalBatches)} / ${batch.totalBatches} 批`;
}
