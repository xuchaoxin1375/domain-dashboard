import type {
  NameserverBatchPauseCodeValue,
  Operation,
  OperationItem,
  OperationSummary,
} from "./schemas.js";
import { MAX_NAMESERVER_BATCH } from "./status.js";

/** Split an ordered id list into fixed-size batches. */
export function chunkDomainIds(ids: readonly string[], size = MAX_NAMESERVER_BATCH): string[][] {
  if (!Number.isInteger(size) || size < 1) {
    throw new Error("Batch size must be a positive integer.");
  }
  const batches: string[][] = [];
  for (let index = 0; index < ids.length; index += size) {
    batches.push(ids.slice(index, index + size));
  }
  return batches;
}

/** Number of batches for a domain count. */
export function batchCount(totalDomains: number, size = MAX_NAMESERVER_BATCH): number {
  if (totalDomains <= 0) return 0;
  return Math.ceil(totalDomains / size);
}

/** Empty summary with a known total number of items. */
export function emptyOperationSummary(total = 0): OperationSummary {
  return { total, succeeded: 0, failed: 0, unknown: 0, skipped: 0 };
}

/** Fill missing counters from historical stored summaries. */
export function normalizeOperationSummary(
  value: Partial<OperationSummary> | null | undefined,
  fallbackTotal = 0,
): OperationSummary {
  const total = typeof value?.total === "number" ? value.total : fallbackTotal;
  return {
    total,
    succeeded: typeof value?.succeeded === "number" ? value.succeeded : 0,
    failed: typeof value?.failed === "number" ? value.failed : 0,
    unknown: typeof value?.unknown === "number" ? value.unknown : 0,
    skipped: typeof value?.skipped === "number" ? value.skipped : 0,
  };
}

/** Count operation items by terminal state; queued and running items are not counted. `presumed_success` is counted under `succeeded`. */
export function summarizeOperationItems(
  items: ReadonlyArray<Pick<OperationItem, "status">>,
): OperationSummary {
  const summary = emptyOperationSummary(items.length);
  for (const item of items) {
    if (item.status === "succeeded" || item.status === "presumed_success") summary.succeeded += 1;
    else if (item.status === "failed") summary.failed += 1;
    else if (item.status === "unknown") summary.unknown += 1;
    else if (item.status === "skipped") summary.skipped += 1;
  }
  return summary;
}

/** Domains actually attempted (succeeded, failed or unverified). */
export function operationAttemptedCount(summary: OperationSummary): number {
  return summary.succeeded + summary.failed + summary.unknown;
}

/** Sum the summaries of completed child operations. */
export function aggregateOperationSummaries(
  operations: ReadonlyArray<{ summary: OperationSummary }>,
): OperationSummary {
  return operations.reduce<OperationSummary>(
    (total, operation) => {
      const summary = normalizeOperationSummary(operation.summary);
      return {
        total: total.total + summary.total,
        succeeded: total.succeeded + summary.succeeded,
        failed: total.failed + summary.failed,
        unknown: total.unknown + summary.unknown,
        skipped: total.skipped + summary.skipped,
      };
    },
    { total: 0, succeeded: 0, failed: 0, unknown: 0, skipped: 0 },
  );
}

/** Pause reason for a write failure that should stop the remaining batch immediately. */
export function operationAbortReason(
  errorCode: string | null | undefined,
): NameserverBatchPauseCodeValue | null {
  if (errorCode === "PROVIDER_AUTH") return "auth";
  if (errorCode === "PROVIDER_RATE_LIMITED") return "rate_limited";
  return null;
}

/**
 * Decide whether a finished child operation should pause the whole batch run.
 * Auth is checked before rate limit because it is more actionable.
 */
export function batchPauseCode(operation: Operation): NameserverBatchPauseCodeValue | null {
  if (operation.status === "interrupted") return "interrupted";
  if (operation.items.some((item) => item.errorCode === "PROVIDER_AUTH")) return "auth";
  if (operation.items.some((item) => item.errorCode === "PROVIDER_RATE_LIMITED"))
    return "rate_limited";
  return null;
}
