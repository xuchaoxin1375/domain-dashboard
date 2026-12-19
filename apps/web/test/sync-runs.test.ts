import type { SyncRunItem } from "@domain-dashboard/shared";
import { describe, expect, it } from "vitest";
import {
  countSyncRunDetailItems,
  filterSyncRunDetailItems,
  SYNC_RUN_DETAIL_FILTER_LABELS,
} from "../src/lib/sync-runs.js";

function item(
  overrides: Partial<SyncRunItem> & Pick<SyncRunItem, "accountId" | "accountLabel">,
): SyncRunItem {
  const { accountId, accountLabel, ...rest } = overrides;
  return {
    accountId,
    accountLabel,
    provider: "spaceship",
    status: "succeeded",
    skipReason: null,
    progress: null,
    stats: {
      pages: 0,
      listRequests: 0,
      detailRequests: 0,
      detailTargets: 0,
      detailFailures: 0,
      listOnly: 0,
    },
    events: [],
    domainCount: null,
    removed: null,
    error: null,
    lastListSyncAt: null,
    startedAt: null,
    finishedAt: null,
    ...rest,
  };
}

const items = [
  item({ accountId: "a1", accountLabel: "Alpha", provider: "spaceship", status: "succeeded" }),
  item({ accountId: "b1", accountLabel: "Beta", provider: "hostinger", status: "failed" }),
  item({
    accountId: "c1",
    accountLabel: "Gamma",
    provider: "openprovider",
    status: "skipped",
    skipReason: "paused",
  }),
  item({ accountId: "d1", accountLabel: "Delta", provider: "namesilo", status: "cancelled" }),
  item({ accountId: "e1", accountLabel: "Echo", provider: "wix", status: "queued" }),
  item({ accountId: "f1", accountLabel: "Foxtrot", provider: "ultahost", status: "running" }),
];

describe("sync run detail helpers", () => {
  it("groups statuses into all, failed, skipped, succeeded, cancelled and active", () => {
    expect(SYNC_RUN_DETAIL_FILTER_LABELS.active).toBe("等待或进行中");
    expect(countSyncRunDetailItems(items)).toEqual({
      all: 6,
      failed: 1,
      skipped: 1,
      succeeded: 1,
      cancelled: 1,
      active: 2,
    });
  });

  it("filters by status, search query and their intersection", () => {
    expect(filterSyncRunDetailItems(items, "all", "").map((row) => row.accountId)).toEqual([
      "a1",
      "b1",
      "c1",
      "d1",
      "e1",
      "f1",
    ]);
    expect(filterSyncRunDetailItems(items, "failed", "").map((row) => row.accountId)).toEqual([
      "b1",
    ]);
    expect(filterSyncRunDetailItems(items, "active", "").map((row) => row.accountId)).toEqual([
      "e1",
      "f1",
    ]);
    expect(filterSyncRunDetailItems(items, "all", "GAMMA").map((row) => row.accountId)).toEqual([
      "c1",
    ]);
    expect(filterSyncRunDetailItems(items, "all", "b1").map((row) => row.accountId)).toEqual([
      "b1",
    ]);
    expect(
      filterSyncRunDetailItems(items, "all", "openprovider").map((row) => row.accountId),
    ).toEqual(["c1"]);
    expect(filterSyncRunDetailItems(items, "all", "西部数码").map((row) => row.accountId)).toEqual(
      [],
    );
    expect(filterSyncRunDetailItems(items, "skipped", "hostinger")).toEqual([]);
    expect(
      filterSyncRunDetailItems(items, "failed", "  beta  ").map((row) => row.accountId),
    ).toEqual(["b1"]);
  });
});
