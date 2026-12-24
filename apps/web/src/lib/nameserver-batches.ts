import type {
  NameserverBatchCore,
  NameserverBatchPauseCodeValue,
  NameserverBatchStatusValue,
  Operation,
  OperationItem,
  OperationStatus,
  OperationSummary,
} from "@domain-dashboard/shared";
import {
  MAX_NAMESERVER_SELECTION,
  normalizeOperationSummary,
  summarizeOperationItems as summarizeSharedOperationItems,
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
  presumed_success: "推测成功",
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
    case "presumed_success":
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
  return summarizeSharedOperationItems(items);
}

export function addOperationSummaries(
  left: OperationSummary,
  right: OperationSummary,
): OperationSummary {
  const a = normalizeOperationSummary(left);
  const b = normalizeOperationSummary(right);
  return {
    total: a.total + b.total,
    succeeded: a.succeeded + b.succeeded,
    failed: a.failed + b.failed,
    unknown: a.unknown + b.unknown,
    skipped: a.skipped + b.skipped,
  };
}

/** Whether the current child operation is still being processed by the server. */
export function isOperationDriverActive(status: OperationStatus | null): boolean {
  return status === "queued" || status === "running";
}

/**
 * A running batch whose current operation has finished (or was never created)
 * has no server-side work in flight; it waits for the detail page to call advance.
 */
export function isBatchWaitingForAdvance(
  batch: Pick<NameserverBatchCore, "status" | "currentOperationStatus">,
): boolean {
  return batch.status === "running" && !isOperationDriverActive(batch.currentOperationStatus);
}

export interface BatchLiveProgress {
  processed: number;
  summary: OperationSummary;
  currentAttempted: number;
}

/** Merge archived child results with the live current operation for one batch row. */
export function batchLiveProgress(
  batch: Pick<
    NameserverBatchCore,
    | "totalDomains"
    | "processedDomains"
    | "summary"
    | "currentOperationId"
    | "currentOperationStatus"
    | "currentSummary"
  >,
): BatchLiveProgress {
  const current = normalizeOperationSummary(batch.currentSummary);
  const currentAttempted = batch.currentOperationId
    ? current.succeeded + current.failed + current.unknown
    : 0;
  return {
    processed: Math.min(batch.totalDomains, batch.processedDomains + currentAttempted),
    summary: addOperationSummaries(
      batch.summary,
      batch.currentOperationId ? current : normalizeOperationSummary(null),
    ),
    currentAttempted,
  };
}

/**
 * Estimate remaining time from the current child operation's observed pace.
 * Requires at least two attempted domains to avoid noisy first-item estimates.
 */
export function estimateBatchRemainingMs(input: {
  totalDomains: number;
  processedDomains: number;
  operation: Pick<Operation, "startedAt" | "finishedAt" | "items"> | null;
  now: number;
}): number | null {
  const remaining = Math.max(0, input.totalDomains - input.processedDomains);
  if (remaining === 0) return 0;
  const operation = input.operation;
  if (!operation?.startedAt) return null;
  const attempted = operation.items.filter(
    (item) => item.status === "succeeded" || item.status === "failed" || item.status === "unknown",
  ).length;
  if (attempted < 2) return null;
  const startedAt = new Date(operation.startedAt).getTime();
  const endedAt = operation.finishedAt ? new Date(operation.finishedAt).getTime() : input.now;
  if (!Number.isFinite(startedAt) || !Number.isFinite(endedAt)) return null;
  const elapsed = Math.max(0, endedAt - startedAt);
  if (elapsed <= 0) return null;
  return Math.round((elapsed / attempted) * remaining);
}

export const BATCH_OPERATION_STALE_MS = 15 * 60_000;

/** Flag a child operation that has been active for unusually long. */
export function isBatchOperationStale(
  startedAt: string | null | undefined,
  now: number,
  thresholdMs = BATCH_OPERATION_STALE_MS,
): boolean {
  if (!startedAt) return false;
  const started = new Date(startedAt).getTime();
  if (!Number.isFinite(started)) return false;
  return now - started > thresholdMs;
}

export const BATCH_ERROR_MESSAGES: Record<string, string> = {
  BATCH_RUN_ACTIVE: "已有其他名称服务器批次正在执行，请先完成或停止当前批次。",
  NO_ELIGIBLE_DOMAINS: "没有可执行本次变更的域名。",
  BATCH_NOT_RESUMABLE: "当前批次状态不允许继续。",
  BATCH_NOT_ADVANCEABLE: "当前批次已暂停或已结束，请先继续批次或新建批次。",
  BATCH_APPLY_FAILED: "创建或提交下一批失败，批次已暂停。请检查原因后点“继续剩余批次”重试当前批。",
  BATCH_TOO_LARGE: `单次最多选择 ${MAX_NAMESERVER_SELECTION} 个域名。`,
  INELIGIBLE_DOMAIN: "部分域名已不再符合变更条件，请重新生成执行计划。",
  DNSSEC_ACK_REQUIRED:
    "域名存在 DNSSEC 风险，确认状态已变化或尚未确认；请返回重新生成执行计划并勾选 DNSSEC 风险确认后再提交。",
};

/** Map known batch API error codes to actionable Chinese copy. */
export function batchErrorMessage(error: unknown, fallback: string): string {
  if (error && typeof error === "object") {
    const record = error as { code?: unknown; message?: unknown };
    const code = typeof record.code === "string" ? record.code : "";
    if (code && BATCH_ERROR_MESSAGES[code]) return BATCH_ERROR_MESSAGES[code];
    const message = typeof record.message === "string" ? record.message.trim() : "";
    if (!code && !message) return fallback;
    if (message && /[\u4e00-\u9fff]/.test(message)) return message;
  }
  return fallback;
}

const ITEM_ERROR_MESSAGES: Record<string, string> = {
  SKIPPED_AFTER_RATE_LIMITED: "前一个域名触发注册商限流，本域名未执行。",
  SKIPPED_AFTER_AUTH: "前一个域名注册商认证失败，本域名未执行。",
  PROVIDER_RATE_LIMITED: "注册商 API 限流，请稍后重试。",
  PROVIDER_AUTH: "注册商认证失败，请检查账号凭据。",
  READBACK_UNVERIFIED: "回读未确认，请人工核对。",
  READBACK_MISMATCH: "注册商回读与目标不一致，请人工核对。",
  INTERRUPTED: "操作被服务重启中断，请先检查注册商中的实际状态。",
  NOT_FOUND: "域名已不存在。",
};

/** Prefer a readable Chinese explanation; keep provider-specific Chinese details. */
export function formatOperationItemError(
  item: Pick<OperationItem, "errorCode" | "errorMessage">,
): string {
  const message = item.errorMessage?.trim();
  if (message && /[\u4e00-\u9fff]/.test(message)) return message;
  const mapped = item.errorCode ? ITEM_ERROR_MESSAGES[item.errorCode] : undefined;
  if (mapped) return mapped;
  if (message) return message;
  if (item.errorCode) return `错误码：${item.errorCode}`;
  return "—";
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
