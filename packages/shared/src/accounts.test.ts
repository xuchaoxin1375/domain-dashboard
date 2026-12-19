import { describe, expect, it } from "vitest";
import {
  accountSummarySchema,
  accountSyncPausedBatchRequestSchema,
  accountSyncPausedBatchResponseSchema,
} from "./schemas.js";
import { SPACESHIP_CAPABILITIES } from "./status.js";

const baseTimestamp = "2026-12-19T00:00:00.000Z";

function accountSummary(overrides: Record<string, unknown> = {}) {
  return {
    id: "account-1",
    provider: "spaceship",
    kind: "live",
    origin: "config",
    label: "Alpha",
    mode: "read_write",
    status: "connected",
    capabilities: SPACESHIP_CAPABILITIES,
    domainCount: 3,
    domainInventory: [],
    syncPaused: false,
    lastErrorCode: null,
    lastErrorMessage: null,
    lastErrorAt: null,
    lastCheckedAt: baseTimestamp,
    lastListSyncAt: baseTimestamp,
    createdAt: baseTimestamp,
    updatedAt: baseTimestamp,
    ...overrides,
  };
}

describe("account sync paused batch contracts", () => {
  it("accepts batch pause and resume requests", () => {
    expect(
      accountSyncPausedBatchRequestSchema.parse({ accountIds: ["a", "b"], paused: true }),
    ).toEqual({ accountIds: ["a", "b"], paused: true });
    expect(accountSyncPausedBatchRequestSchema.parse({ accountIds: ["a"], paused: false })).toEqual(
      { accountIds: ["a"], paused: false },
    );
    expect(
      accountSyncPausedBatchRequestSchema.safeParse({
        accountIds: Array.from({ length: 200 }, (_, index) => `account-${index}`),
        paused: true,
      }).success,
    ).toBe(true);
  });

  it("rejects missing, empty, oversized or non-string account IDs", () => {
    expect(
      accountSyncPausedBatchRequestSchema.safeParse({ accountIds: [], paused: true }).success,
    ).toBe(false);
    expect(
      accountSyncPausedBatchRequestSchema.safeParse({
        accountIds: Array.from({ length: 201 }, (_, index) => `account-${index}`),
        paused: true,
      }).success,
    ).toBe(false);
    expect(
      accountSyncPausedBatchRequestSchema.safeParse({ accountIds: ["ok", ""], paused: true })
        .success,
    ).toBe(false);
    expect(
      accountSyncPausedBatchRequestSchema.safeParse({ accountIds: [42], paused: true }).success,
    ).toBe(false);
    expect(accountSyncPausedBatchRequestSchema.safeParse({ paused: true }).success).toBe(false);
  });

  it("rejects missing or non-boolean paused state", () => {
    expect(accountSyncPausedBatchRequestSchema.safeParse({ accountIds: ["a"] }).success).toBe(
      false,
    );
    expect(
      accountSyncPausedBatchRequestSchema.safeParse({ accountIds: ["a"], paused: "true" }).success,
    ).toBe(false);
    expect(
      accountSyncPausedBatchRequestSchema.safeParse({ accountIds: ["a"], paused: 1 }).success,
    ).toBe(false);
  });

  it("validates updated account summaries in batch responses", () => {
    expect(
      accountSyncPausedBatchResponseSchema.parse({
        updated: [accountSummary({ syncPaused: true })],
      }).updated[0],
    ).toMatchObject({ id: "account-1", syncPaused: true });
    expect(accountSummarySchema.safeParse(accountSummary({ syncPaused: "yes" })).success).toBe(
      false,
    );
    expect(accountSyncPausedBatchResponseSchema.safeParse({ updated: "nope" }).success).toBe(false);
  });
});
