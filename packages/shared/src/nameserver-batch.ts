import type { NameserverBatchPauseCodeValue, Operation, OperationSummary } from "./schemas.js";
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

/** Sum the summaries of completed child operations. */
export function aggregateOperationSummaries(
  operations: ReadonlyArray<{ summary: OperationSummary }>,
): OperationSummary {
  return operations.reduce<OperationSummary>(
    (total, operation) => ({
      total: total.total + operation.summary.total,
      succeeded: total.succeeded + operation.summary.succeeded,
      failed: total.failed + operation.summary.failed,
      unknown: total.unknown + operation.summary.unknown,
    }),
    { total: 0, succeeded: 0, failed: 0, unknown: 0 },
  );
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
