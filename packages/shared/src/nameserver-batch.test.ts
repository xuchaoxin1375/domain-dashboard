import { describe, expect, it } from "vitest";
import {
  aggregateOperationSummaries,
  batchCount,
  batchPauseCode,
  chunkDomainIds,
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
    summary: { total: 1, succeeded: 1, failed: 0, unknown: 0 },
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
  it("sums completed child operations", () => {
    expect(
      aggregateOperationSummaries([
        { summary: { total: 50, succeeded: 48, failed: 1, unknown: 1 } },
        { summary: { total: 20, succeeded: 20, failed: 0, unknown: 0 } },
      ]),
    ).toEqual({ total: 70, succeeded: 68, failed: 1, unknown: 1 });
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
