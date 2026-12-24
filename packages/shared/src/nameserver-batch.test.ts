import { describe, expect, it } from "vitest";
import {
  aggregateOperationSummaries,
  batchCount,
  batchPauseCode,
  chunkDomainIds,
  emptyOperationSummary,
  normalizeOperationSummary,
  operationAbortReason,
  operationAttemptedCount,
  summarizeOperationItems,
} from "./nameserver-batch.js";
import type { Operation, OperationItem } from "./schemas.js";

function item(overrides: Partial<OperationItem> = {}): OperationItem {
  return {
    id: "item-1",
    domainId: "domain-1",
    domainName: "example.com",
    status: "succeeded",
    before: { nameservers: ["old.example.net"] },
    after: { nameservers: ["ns1.example.com"] },
    readback: { verified: true, nameservers: ["ns1.example.com"] },
    errorCode: null,
    errorMessage: null,
    attempts: 1,
    ...overrides,
  };
}

function operation(overrides: Partial<Operation> = {}): Operation {
  return {
    id: "operation-1",
    action: "nameservers.update",
    status: "succeeded",
    createdAt: "2026-12-15T00:00:00.000Z",
    startedAt: "2026-12-15T00:00:00.000Z",
    finishedAt: "2026-12-15T00:00:01.000Z",
    summary: { total: 1, succeeded: 1, failed: 0, unknown: 0, skipped: 0 },
    items: [item()],
    ...overrides,
  };
}

describe("chunkDomainIds", () => {
  it("splits at the batch boundary", () => {
    expect(chunkDomainIds([], 50)).toEqual([]);
    expect(chunkDomainIds(["a"], 50)).toEqual([["a"]]);
    expect(
      chunkDomainIds(
        Array.from({ length: 50 }, (_, index) => String(index)),
        50,
      ),
    ).toHaveLength(1);
    expect(
      chunkDomainIds(
        Array.from({ length: 51 }, (_, index) => String(index)),
        50,
      ),
    ).toEqual([Array.from({ length: 50 }, (_, index) => String(index)), ["50"]]);
  });

  it("rejects invalid sizes", () => {
    expect(() => chunkDomainIds(["a"], 0)).toThrow();
    expect(() => chunkDomainIds(["a"], 1.5)).toThrow();
  });
});

describe("batchCount", () => {
  it("rounds up and handles empty input", () => {
    expect(batchCount(0)).toBe(0);
    expect(batchCount(1)).toBe(1);
    expect(batchCount(50)).toBe(1);
    expect(batchCount(51)).toBe(2);
    expect(batchCount(500)).toBe(10);
  });
});

describe("aggregateOperationSummaries", () => {
  it("sums completed child operations including skipped items", () => {
    expect(
      aggregateOperationSummaries([
        {
          summary: { total: 50, succeeded: 48, failed: 1, unknown: 1, skipped: 0 },
        },
        {
          summary: { total: 20, succeeded: 10, failed: 1, unknown: 0, skipped: 9 },
        },
      ]),
    ).toEqual({ total: 70, succeeded: 58, failed: 2, unknown: 1, skipped: 9 });
  });

  it("treats missing skipped counters in historical summaries as zero", () => {
    expect(
      aggregateOperationSummaries([
        { summary: { total: 2, succeeded: 2, failed: 0, unknown: 0 } as never },
      ]),
    ).toEqual({ total: 2, succeeded: 2, failed: 0, unknown: 0, skipped: 0 });
    expect(normalizeOperationSummary({ total: 3, succeeded: 1 }, 3)).toEqual({
      total: 3,
      succeeded: 1,
      failed: 0,
      unknown: 0,
      skipped: 0,
    });
  });
});

describe("operation item summaries", () => {
  it("counts presumed_success under succeeded in summaries", () => {
    const summary = summarizeOperationItems([
      { status: "succeeded" },
      { status: "presumed_success" },
      { status: "unknown" },
    ]);
    expect(summary).toEqual({
      total: 3,
      succeeded: 2,
      failed: 0,
      unknown: 1,
      skipped: 0,
    });
    expect(operationAttemptedCount(summary)).toBe(3);
  });

  it("counts succeeded, failed, unknown and skipped terminal items", () => {
    const summary = summarizeOperationItems([
      { status: "succeeded" },
      { status: "failed" },
      { status: "unknown" },
      { status: "skipped" },
      { status: "skipped" },
      { status: "queued" },
      { status: "running" },
    ]);
    expect(summary).toEqual({
      total: 7,
      succeeded: 1,
      failed: 1,
      unknown: 1,
      skipped: 2,
    });
    expect(operationAttemptedCount(summary)).toBe(3);
    expect(emptyOperationSummary(4)).toEqual({
      total: 4,
      succeeded: 0,
      failed: 0,
      unknown: 0,
      skipped: 0,
    });
  });

  it("maps rate limit and auth failures to early abort reasons", () => {
    expect(operationAbortReason("PROVIDER_RATE_LIMITED")).toBe("rate_limited");
    expect(operationAbortReason("PROVIDER_AUTH")).toBe("auth");
    expect(operationAbortReason("PROVIDER_ERROR")).toBeNull();
    expect(operationAbortReason(null)).toBeNull();
  });
});

describe("batchPauseCode", () => {
  it("pauses on interrupted, auth and rate limit", () => {
    expect(batchPauseCode(operation({ status: "interrupted" }))).toBe("interrupted");
    expect(
      batchPauseCode(
        operation({ items: [item({ status: "failed", errorCode: "PROVIDER_AUTH" })] }),
      ),
    ).toBe("auth");
    expect(
      batchPauseCode(
        operation({ items: [item({ status: "failed", errorCode: "PROVIDER_RATE_LIMITED" })] }),
      ),
    ).toBe("rate_limited");
  });

  it("continues on ordinary failures", () => {
    expect(
      batchPauseCode(
        operation({ items: [item({ status: "failed", errorCode: "PROVIDER_REJECTED" })] }),
      ),
    ).toBeNull();
    expect(batchPauseCode(operation())).toBeNull();
  });
});
