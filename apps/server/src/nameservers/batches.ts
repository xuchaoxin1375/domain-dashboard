import { randomUUID } from "node:crypto";
import {
  aggregateOperationSummaries,
  batchPauseCode,
  emptyOperationSummary,
  MAX_NAMESERVER_BATCH,
  MAX_NAMESERVER_SELECTION,
  type NameserverBatchAdvance,
  type NameserverBatchCore,
  type NameserverBatchCreateRequest,
  type NameserverBatchDetail,
  type NameserverBatchListQuery,
  type NameserverBatchListResponse,
  type NameserverBatchOperation,
  type NameserverBatchPauseCodeValue,
  type NameserverBatchStatusValue,
  normalizeOperationSummary,
  type Operation,
  type OperationItem,
  type OperationStatus,
  type OperationSummary,
  operationAttemptedCount,
  summarizeOperationItems,
} from "@domain-dashboard/shared";
import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import type { AppConfig } from "../config.js";
import type { AppDatabase } from "../db/client.js";
import {
  nameserverBatches,
  nameserverBatchOperations,
  operationItems,
  operations,
} from "../db/schema.js";
import { HttpError } from "../http/errors.js";
import {
  applyPreview,
  createPlan,
  createPreview,
  getOperation,
  requiredDnssecRiskCodesForItems,
} from "./service.js";

const EMPTY_SUMMARY = emptyOperationSummary();
const ACTIVE_STATUSES = ["pending", "running"] as const;

type BatchRow = typeof nameserverBatches.$inferSelect;
type BatchPatch = Partial<typeof nameserverBatches.$inferInsert>;

function parseJson<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function batchRow(database: AppDatabase, id: string): BatchRow {
  const row = database.db
    .select()
    .from(nameserverBatches)
    .where(eq(nameserverBatches.id, id))
    .get();
  if (!row) throw new HttpError(404, "NOT_FOUND", "批次不存在。");
  return row;
}

function currentOperationInfo(
  database: AppDatabase,
  row: BatchRow,
): { status: OperationStatus | null; summary: OperationSummary | null } {
  if (!row.currentOperationId) return { status: null, summary: null };
  const operation = database.db
    .select({ status: operations.status })
    .from(operations)
    .where(eq(operations.id, row.currentOperationId))
    .get();
  if (!operation) return { status: null, summary: null };
  const items = database.db
    .select({ status: operationItems.status })
    .from(operationItems)
    .where(eq(operationItems.operationId, row.currentOperationId))
    .all();
  return {
    status: operation.status as OperationStatus,
    summary: summarizeOperationItems(items as Array<Pick<OperationItem, "status">>),
  };
}

function mapBatchRow(database: AppDatabase, row: BatchRow): NameserverBatchCore {
  const summary = normalizeOperationSummary(
    parseJson<Partial<OperationSummary> | null>(row.summaryJson, null),
  );
  const domainIds = parseJson<string[]>(row.domainIdsJson, []);
  const current = currentOperationInfo(database, row);
  return {
    id: row.id,
    status: row.status as NameserverBatchStatusValue,
    targetNameservers: parseJson<string[]>(row.targetNameserversJson, []),
    totalDomains: domainIds.length,
    processedDomains: operationAttemptedCount(summary),
    batchSize: row.batchSize,
    totalBatches: row.totalBatches,
    nextBatchIndex: row.nextBatchIndex,
    currentBatchIndex: row.currentBatchIndex,
    currentOperationId: row.currentOperationId,
    currentOperationStatus: current.status,
    currentSummary: current.summary,
    pauseCode: row.pauseCode as NameserverBatchPauseCodeValue | null,
    pauseMessage: row.pauseMessage,
    stopRequested: row.stopRequested,
    summary,
    createdAt: row.createdAt.toISOString(),
    startedAt: row.startedAt ? row.startedAt.toISOString() : null,
    finishedAt: row.finishedAt ? row.finishedAt.toISOString() : null,
  };
}

function updateBatch(database: AppDatabase, id: string, patch: BatchPatch): BatchRow {
  database.db
    .update(nameserverBatches)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(nameserverBatches.id, id))
    .run();
  return batchRow(database, id);
}

function batchDomains(row: BatchRow): string[] {
  return parseJson<string[]>(row.domainIdsJson, []);
}

function targetNameservers(row: BatchRow): string[] {
  return parseJson<string[]>(row.targetNameserversJson, []);
}

function pauseMessage(code: NameserverBatchPauseCodeValue): string {
  switch (code) {
    case "rate_limited":
      return "注册商触发限流，已提前停止当前批。请等待几分钟后继续剩余批次；本批未成功项可用“重试未成功项”补跑。";
    case "auth":
      return "注册商认证失败，已提前停止当前批。请检查账号凭据后继续剩余批次；本批未成功项可用“重试未成功项”补跑。";
    case "interrupted":
      return "服务重启导致当前批中断，批次已暂停。请先检查注册商中的实际状态。";
    case "apply_failed":
      return "创建或提交下一批失败，批次已暂停。请检查原因后点“继续剩余批次”重试当前批。";
  }
}

function terminalStatus(summary: OperationSummary): NameserverBatchStatusValue {
  if (summary.total > 0 && summary.succeeded === summary.total) return "completed";
  if (summary.succeeded > 0) return "partial";
  return "failed";
}

function archiveOperation(
  database: AppDatabase,
  batchId: string,
  batchIndex: number,
  operation: Operation,
  now: Date,
): OperationSummary {
  const summary = normalizeOperationSummary(operation.summary, operation.items.length);
  database.db
    .insert(nameserverBatchOperations)
    .values({
      batchId,
      batchIndex,
      operationId: operation.id,
      status: operation.status,
      summaryJson: JSON.stringify(summary),
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [nameserverBatchOperations.batchId, nameserverBatchOperations.batchIndex],
      set: {
        operationId: operation.id,
        status: operation.status,
        summaryJson: JSON.stringify(summary),
        updatedAt: now,
      },
    })
    .run();
  const rows = database.db
    .select()
    .from(nameserverBatchOperations)
    .where(eq(nameserverBatchOperations.batchId, batchId))
    .all();
  return aggregateOperationSummaries(
    rows.map((row) => ({
      summary: normalizeOperationSummary(
        parseJson<Partial<OperationSummary> | null>(row.summaryJson, null),
      ),
    })),
  );
}

function advanceResult(
  database: AppDatabase,
  row: BatchRow,
  operationStatus: OperationStatus | null,
): NameserverBatchAdvance {
  return { ...mapBatchRow(database, row), operationStatus };
}

function failNextBatch(database: AppDatabase, row: BatchRow, message: string): never {
  const detail = message.trim() ? `创建或提交下一批失败：${message}` : "创建或提交下一批失败。";
  updateBatch(database, row.id, {
    status: "paused",
    pauseCode: "apply_failed",
    pauseMessage: detail,
    finishedAt: null,
  });
  throw new HttpError(409, "BATCH_APPLY_FAILED", detail);
}

function startNextBatch(
  database: AppDatabase,
  config: AppConfig,
  row: BatchRow,
): NameserverBatchAdvance {
  const ids = batchDomains(row);
  const start = row.nextBatchIndex * row.batchSize;
  const batchIds = ids.slice(start, start + row.batchSize);
  if (batchIds.length === 0) {
    const summary = normalizeOperationSummary(
      parseJson<Partial<OperationSummary> | null>(row.summaryJson, null),
    );
    const updated = updateBatch(database, row.id, {
      status: terminalStatus(summary),
      nextBatchIndex: row.totalBatches,
      currentOperationId: null,
      currentBatchIndex: null,
      finishedAt: new Date(),
    });
    return advanceResult(database, updated, null);
  }

  let applied: { operationId: string; status: OperationStatus };
  try {
    const preview = createPreview(database, {
      domainIds: batchIds,
      targetNameservers: targetNameservers(row),
    });
    applied = applyPreview(database, config, {
      previewId: preview.id,
      idempotencyKey: `ns-batch:${row.id}:${row.nextBatchIndex}`,
      acknowledgedRiskCodes: requiredDnssecRiskCodesForItems(preview.items),
    });
  } catch (error) {
    const message =
      error instanceof HttpError
        ? error.message
        : error instanceof Error
          ? error.message
          : "创建下一批失败。";
    failNextBatch(database, row, message);
  }

  const updated = updateBatch(database, row.id, {
    status: "running",
    currentOperationId: applied.operationId,
    currentBatchIndex: row.nextBatchIndex,
    startedAt: row.startedAt ?? new Date(),
    pauseCode: null,
    pauseMessage: null,
    finishedAt: null,
  });
  return advanceResult(database, updated, applied.status);
}

export function createBatchRun(
  database: AppDatabase,
  input: NameserverBatchCreateRequest,
  idempotencyKey: string,
): NameserverBatchCore {
  const existing = database.db
    .select()
    .from(nameserverBatches)
    .where(eq(nameserverBatches.idempotencyKey, idempotencyKey))
    .get();
  if (existing) return mapBatchRow(database, existing);

  if (input.domainIds.length > MAX_NAMESERVER_SELECTION) {
    throw new HttpError(
      409,
      "BATCH_TOO_LARGE",
      `单次最多选择 ${MAX_NAMESERVER_SELECTION} 个域名。`,
    );
  }

  const active = database.db
    .select()
    .from(nameserverBatches)
    .where(inArray(nameserverBatches.status, ACTIVE_STATUSES))
    .get();
  if (active) {
    throw new HttpError(
      409,
      "BATCH_RUN_ACTIVE",
      "已有其他名称服务器批次正在执行，请先完成或停止当前批次。",
    );
  }

  const plan = createPlan(database, {
    domainIds: input.domainIds,
    targetNameservers: input.targetNameservers,
  });
  const eligibleIds = plan.items.filter((item) => item.eligible).map((item) => item.domainId);
  if (eligibleIds.length === 0) {
    throw new HttpError(409, "NO_ELIGIBLE_DOMAINS", "没有可执行本次变更的域名。");
  }
  const requiredRiskCodes = requiredDnssecRiskCodesForItems(plan.items);
  if (requiredRiskCodes.length > 0) {
    const acknowledged = new Set(input.acknowledgedRiskCodes ?? []);
    const missing = requiredRiskCodes.filter((code) => !acknowledged.has(code));
    if (missing.length > 0) {
      throw new HttpError(
        409,
        "DNSSEC_ACK_REQUIRED",
        "域名存在 DNSSEC 风险，需要先确认已知晓风险。",
        { riskCodes: missing },
      );
    }
  }

  const now = new Date();
  const id = randomUUID();
  const totalBatches = Math.ceil(eligibleIds.length / MAX_NAMESERVER_BATCH);
  database.db
    .insert(nameserverBatches)
    .values({
      id,
      status: "pending",
      targetNameserversJson: JSON.stringify(plan.targetNameservers),
      domainIdsJson: JSON.stringify(eligibleIds),
      batchSize: MAX_NAMESERVER_BATCH,
      totalBatches,
      nextBatchIndex: 0,
      summaryJson: JSON.stringify(EMPTY_SUMMARY),
      idempotencyKey,
      createdAt: now,
      updatedAt: now,
    })
    .run();
  return mapBatchRow(database, batchRow(database, id));
}

export function advanceBatchRun(
  database: AppDatabase,
  config: AppConfig,
  id: string,
): NameserverBatchAdvance {
  const row = batchRow(database, id);
  if (row.status !== "pending" && row.status !== "running") {
    throw new HttpError(
      409,
      "BATCH_NOT_ADVANCEABLE",
      "当前批次已暂停或已结束，请先继续批次或新建批次。",
    );
  }

  if (row.currentOperationId) {
    let current: Operation;
    try {
      current = getOperation(database, row.currentOperationId);
    } catch {
      const paused = updateBatch(database, row.id, {
        status: "paused",
        pauseCode: "interrupted",
        pauseMessage: "当前批的 operation 已不存在，请检查注册商状态后继续。",
        currentOperationId: null,
        currentBatchIndex: null,
      });
      return advanceResult(database, paused, null);
    }

    if (current.status === "queued" || current.status === "running") {
      return advanceResult(database, row, current.status);
    }

    const batchIndex = row.currentBatchIndex ?? row.nextBatchIndex;
    const now = new Date();
    const pause = batchPauseCode(current);
    const result = database.sqlite.transaction(() => {
      const summary = archiveOperation(database, row.id, batchIndex, current, now);
      const nextIndex = batchIndex + 1;
      if (pause) {
        return updateBatch(database, row.id, {
          status: "paused",
          summaryJson: JSON.stringify(summary),
          nextBatchIndex: nextIndex,
          currentOperationId: null,
          currentBatchIndex: batchIndex,
          pauseCode: pause,
          pauseMessage: pauseMessage(pause),
        });
      }
      if (row.stopRequested) {
        return updateBatch(database, row.id, {
          status: "stopped",
          summaryJson: JSON.stringify(summary),
          nextBatchIndex: nextIndex,
          currentOperationId: null,
          currentBatchIndex: batchIndex,
          finishedAt: now,
        });
      }
      if (nextIndex >= row.totalBatches) {
        return updateBatch(database, row.id, {
          status: terminalStatus(summary),
          summaryJson: JSON.stringify(summary),
          nextBatchIndex: row.totalBatches,
          currentOperationId: null,
          currentBatchIndex: batchIndex,
          finishedAt: now,
        });
      }
      return updateBatch(database, row.id, {
        status: "running",
        summaryJson: JSON.stringify(summary),
        nextBatchIndex: nextIndex,
        currentOperationId: null,
        currentBatchIndex: null,
        pauseCode: null,
        pauseMessage: null,
      });
    })();

    if (result.status !== "running") return advanceResult(database, result, current.status);
    return startNextBatch(database, config, result);
  }

  if (row.stopRequested) {
    const stopped = updateBatch(database, row.id, {
      status: "stopped",
      currentOperationId: null,
      currentBatchIndex: null,
      finishedAt: new Date(),
    });
    return advanceResult(database, stopped, null);
  }

  if (row.nextBatchIndex >= row.totalBatches) {
    const summary = normalizeOperationSummary(
      parseJson<Partial<OperationSummary> | null>(row.summaryJson, null),
    );
    const finished = updateBatch(database, row.id, {
      status: terminalStatus(summary),
      currentOperationId: null,
      currentBatchIndex: null,
      finishedAt: new Date(),
    });
    return advanceResult(database, finished, null);
  }

  return startNextBatch(database, config, row);
}

export function resumeBatchRun(database: AppDatabase, id: string): NameserverBatchCore {
  const row = batchRow(database, id);
  if (row.status !== "paused" && row.status !== "stopped") {
    throw new HttpError(409, "BATCH_NOT_RESUMABLE", "当前批次状态不允许继续。");
  }
  const active = database.db
    .select()
    .from(nameserverBatches)
    .where(and(inArray(nameserverBatches.status, ACTIVE_STATUSES), ne(nameserverBatches.id, id)))
    .get();
  if (active) {
    throw new HttpError(
      409,
      "BATCH_RUN_ACTIVE",
      "已有其他名称服务器批次正在执行，请先完成或停止当前批次。",
    );
  }
  return mapBatchRow(
    database,
    updateBatch(database, id, {
      status: "running",
      pauseCode: null,
      pauseMessage: null,
      stopRequested: false,
      finishedAt: null,
    }),
  );
}

export function stopBatchRun(database: AppDatabase, id: string): NameserverBatchCore {
  const row = batchRow(database, id);
  if (row.status === "completed" || row.status === "partial" || row.status === "failed") {
    return mapBatchRow(database, row);
  }
  if (!row.currentOperationId) {
    return mapBatchRow(
      database,
      updateBatch(database, id, {
        status: "stopped",
        stopRequested: true,
        currentBatchIndex: null,
        finishedAt: new Date(),
      }),
    );
  }
  return mapBatchRow(
    database,
    updateBatch(database, id, {
      stopRequested: true,
    }),
  );
}

export function listBatchRuns(
  database: AppDatabase,
  query: NameserverBatchListQuery,
): NameserverBatchListResponse {
  const where = query.status ? eq(nameserverBatches.status, query.status) : undefined;
  const totalRow = database.db
    .select({ count: sql<number>`count(*)` })
    .from(nameserverBatches)
    .where(where)
    .get();
  const total = Number(totalRow?.count ?? 0);
  const rows = database.db
    .select()
    .from(nameserverBatches)
    .where(where)
    .orderBy(desc(nameserverBatches.createdAt))
    .limit(query.pageSize)
    .offset((query.page - 1) * query.pageSize)
    .all();
  return {
    items: rows.map((row) => mapBatchRow(database, row)),
    page: query.page,
    pageSize: query.pageSize,
    total,
  };
}

export function getBatchRunDetail(database: AppDatabase, id: string): NameserverBatchDetail {
  const row = batchRow(database, id);
  const children = database.db
    .select()
    .from(nameserverBatchOperations)
    .where(eq(nameserverBatchOperations.batchId, id))
    .orderBy(nameserverBatchOperations.batchIndex)
    .all();
  const batches: NameserverBatchOperation[] = children.map((child) => {
    let operation: Operation | null = null;
    try {
      operation = getOperation(database, child.operationId);
    } catch {
      operation = null;
    }
    return {
      index: child.batchIndex,
      operationId: child.operationId,
      status: child.status as OperationStatus,
      summary: normalizeOperationSummary(
        parseJson<Partial<OperationSummary> | null>(child.summaryJson, null),
      ),
      operation,
    };
  });

  let currentOperation: Operation | null = null;
  if (row.currentOperationId) {
    try {
      currentOperation = getOperation(database, row.currentOperationId);
    } catch {
      currentOperation = null;
    }
  }

  return {
    ...mapBatchRow(database, row),
    batches,
    currentOperation,
  };
}

/**
 * Called after recoverInterruptedOperations so any archived child operations
 * are marked interrupted and the batch waits for a user decision.
 */
export function recoverInterruptedBatchRuns(database: AppDatabase): void {
  const rows = database.db
    .select()
    .from(nameserverBatches)
    .where(inArray(nameserverBatches.status, ["running", "pending"]))
    .all();
  for (const row of rows) {
    if (row.status === "pending") continue;
    const now = new Date();
    if (row.currentOperationId) {
      let current: Operation | null = null;
      try {
        current = getOperation(database, row.currentOperationId);
      } catch {
        current = null;
      }
      if (current && (current.status === "queued" || current.status === "running")) {
        updateBatch(database, row.id, {
          status: "paused",
          pauseCode: "interrupted",
          pauseMessage: pauseMessage("interrupted"),
        });
        continue;
      }
      if (current) {
        const batchIndex = row.currentBatchIndex ?? row.nextBatchIndex;
        database.sqlite.transaction(() => {
          const summary = archiveOperation(database, row.id, batchIndex, current, now);
          updateBatch(database, row.id, {
            status: "paused",
            summaryJson: JSON.stringify(summary),
            nextBatchIndex: batchIndex + 1,
            currentOperationId: null,
            currentBatchIndex: batchIndex,
            pauseCode: "interrupted",
            pauseMessage: pauseMessage("interrupted"),
          });
        })();
      } else {
        updateBatch(database, row.id, {
          status: "paused",
          currentOperationId: null,
          currentBatchIndex: null,
          pauseCode: "interrupted",
          pauseMessage: pauseMessage("interrupted"),
        });
      }
    } else {
      updateBatch(database, row.id, {
        status: "paused",
        pauseCode: "interrupted",
        pauseMessage: "服务重启时批次尚未开始下一批，请在确认后继续。",
      });
    }
  }
}
