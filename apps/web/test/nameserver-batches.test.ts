import type {
  NameserverBatchCore,
  OperationItem,
  OperationSummary,
} from "@domain-dashboard/shared";
import { describe, expect, it } from "vitest";
import {
  batchErrorMessage,
  batchLiveProgress,
  estimateBatchRemainingMs,
  formatOperationItemError,
  isBatchOperationStale,
  isBatchWaitingForAdvance,
  summarizeOperationItems,
} from "../src/lib/nameserver-batches.js";
import { headerFitWidth } from "../src/lib/table-geometry.js";
import { NAMESERVER_BATCH_RESULT_COLUMNS } from "../src/lib/table-prefs.js";

function summary(overrides: Partial<OperationSummary> = {}): OperationSummary {
  return { total: 0, succeeded: 0, failed: 0, unknown: 0, skipped: 0, ...overrides };
}

function batch(overrides: Partial<NameserverBatchCore> = {}): NameserverBatchCore {
  return {
    id: "batch-1",
    status: "running",
    targetNameservers: ["ns1.example.com", "ns2.example.com"],
    totalDomains: 120,
    processedDomains: 50,
    batchSize: 50,
    totalBatches: 3,
    nextBatchIndex: 1,
    currentBatchIndex: 1,
    currentOperationId: "op-1",
    currentOperationStatus: "running",
    currentSummary: summary({ total: 50, succeeded: 2, failed: 1, skipped: 1 }),
    pauseCode: null,
    pauseMessage: null,
    stopRequested: false,
    summary: summary({ total: 50, succeeded: 48, failed: 1, unknown: 1 }),
    createdAt: "2026-12-20T08:00:00.000Z",
    startedAt: "2026-12-20T08:00:01.000Z",
    finishedAt: null,
    ...overrides,
  };
}

function operationItem(overrides: Partial<OperationItem>): OperationItem {
  return {
    id: "item-1",
    domainId: "domain-1",
    domainName: "example.com",
    status: "succeeded",
    before: null,
    after: null,
    readback: null,
    errorCode: null,
    errorMessage: null,
    attempts: 1,
    ...overrides,
  };
}

describe("nameserver batch live progress", () => {
  it("merges archived summary with the current operation and excludes skipped from processed", () => {
    const live = batchLiveProgress(batch());
    expect(live.processed).toBe(53);
    expect(live.currentAttempted).toBe(3);
    expect(live.summary).toEqual({
      total: 100,
      succeeded: 50,
      failed: 2,
      unknown: 1,
      skipped: 1,
    });
  });

  it("does not apply stale currentSummary once currentOperationId is cleared", () => {
    const live = batchLiveProgress(
      batch({
        currentOperationId: null,
        currentOperationStatus: null,
        currentSummary: summary({ total: 50, failed: 50 }),
      }),
    );
    expect(live.processed).toBe(50);
    expect(live.summary.failed).toBe(1);
  });

  it("detects running batches waiting for the detail page to advance", () => {
    expect(isBatchWaitingForAdvance(batch())).toBe(false);
    expect(
      isBatchWaitingForAdvance(
        batch({ currentOperationStatus: "failed", currentSummary: summary({ total: 50 }) }),
      ),
    ).toBe(true);
    expect(
      isBatchWaitingForAdvance(batch({ currentOperationStatus: null, currentOperationId: null })),
    ).toBe(true);
    expect(isBatchWaitingForAdvance(batch({ status: "paused" }))).toBe(false);
    expect(isBatchWaitingForAdvance(batch({ status: "completed" }))).toBe(false);
  });

  it("summarizes skipped operation items", () => {
    expect(
      summarizeOperationItems([
        operationItem({ status: "succeeded" }),
        operationItem({ id: "item-2", status: "skipped" }),
      ]),
    ).toEqual({ total: 2, succeeded: 1, failed: 0, unknown: 0, skipped: 1 });
  });
});

describe("nameserver batch timing helpers", () => {
  it("estimates remaining time from the current operation pace after two attempts", () => {
    const startedAt = "2026-12-20T08:00:00.000Z";
    const op = {
      startedAt,
      finishedAt: null,
      items: [
        operationItem({ status: "succeeded" }),
        operationItem({ id: "item-2", status: "failed" }),
        operationItem({ id: "item-3", status: "running" }),
      ],
    };
    expect(
      estimateBatchRemainingMs({
        totalDomains: 100,
        processedDomains: 12,
        operation: op,
        now: new Date(startedAt).getTime() + 4_000,
      }),
    ).toBe(176_000);
    expect(
      estimateBatchRemainingMs({
        totalDomains: 100,
        processedDomains: 12,
        operation: {
          ...op,
          items: [
            operationItem({ status: "succeeded" }),
            operationItem({ id: "b", status: "queued" }),
          ],
        },
        now: new Date(startedAt).getTime() + 4_000,
      }),
    ).toBeNull();
    expect(
      estimateBatchRemainingMs({
        totalDomains: 100,
        processedDomains: 12,
        operation: { ...op, startedAt: null },
        now: 10,
      }),
    ).toBeNull();
  });

  it("flags operations running longer than the threshold", () => {
    const startedAt = "2026-12-20T08:00:00.000Z";
    const start = new Date(startedAt).getTime();
    expect(isBatchOperationStale(startedAt, start + 14 * 60_000)).toBe(false);
    expect(isBatchOperationStale(startedAt, start + 16 * 60_000)).toBe(true);
    expect(isBatchOperationStale(null, start + 60 * 60_000)).toBe(false);
  });
});

describe("nameserver batch result table columns", () => {
  it("declares resizable columns whose minimums fit their headers", () => {
    const keys = NAMESERVER_BATCH_RESULT_COLUMNS.map((column) => column.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toEqual(["serial", "domain", "batch", "status", "readback", "error"]);
    for (const column of NAMESERVER_BATCH_RESULT_COLUMNS) {
      expect(column.required).toBe(true);
      expect(column.min).toBeGreaterThanOrEqual(headerFitWidth(column.label));
      expect(column.width).toBeGreaterThanOrEqual(column.min);
      expect(column.width).toBeLessThanOrEqual(column.max);
    }
  });
});

describe("nameserver batch error helpers", () => {
  it("maps known batch error codes to Chinese copy", () => {
    expect(batchErrorMessage({ code: "BATCH_RUN_ACTIVE", message: "English" }, "fallback")).toBe(
      "已有其他名称服务器批次正在执行，请先完成或停止当前批次。",
    );
    expect(
      batchErrorMessage({ code: "DNSSEC_ACK_REQUIRED", message: "English" }, "兜底提示"),
    ).toContain("DNSSEC 风险");
    expect(batchErrorMessage({ code: "UNKNOWN", message: "raw English" }, "兜底提示")).toBe(
      "兜底提示",
    );
    expect(batchErrorMessage({ message: "已有中文原因" }, "兜底提示")).toBe("已有中文原因");
    expect(batchErrorMessage(new Error("Failed to fetch"), "网络异常")).toBe("网络异常");
  });

  it("formats known operation item errors in Chinese", () => {
    expect(
      formatOperationItemError({
        errorCode: "SKIPPED_AFTER_RATE_LIMITED",
        errorMessage: "English detail",
      }),
    ).toBe("前一个域名触发注册商限流，本域名未执行。");
    expect(
      formatOperationItemError({
        errorCode: "READBACK_UNVERIFIED",
        errorMessage: "注册商未返回回读结果，无法确认名称服务器是否生效。",
      }),
    ).toBe("注册商未返回回读结果，无法确认名称服务器是否生效。");
    expect(
      formatOperationItemError({
        errorCode: "READBACK_UNVERIFIED",
        errorMessage: "Readback did not match.",
      }),
    ).toBe("回读未确认，请人工核对。");
    expect(
      formatOperationItemError({ errorCode: "PROVIDER_ERROR", errorMessage: "注册商拒绝修改" }),
    ).toBe("注册商拒绝修改");
    expect(formatOperationItemError({ errorCode: "SOMETHING", errorMessage: null })).toBe(
      "错误码：SOMETHING",
    );
  });
});
