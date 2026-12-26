import type { AccountSummary, SyncRunItem } from "@domain-dashboard/shared";
import { SPACESHIP_CAPABILITIES } from "@domain-dashboard/shared";
import { describe, expect, it } from "vitest";
import {
  ACCOUNT_ROW_STATUS_RANK,
  resolveAccountRowStatus,
  sortAccountTableRows,
} from "../src/lib/account-table-sort.js";

const BASE_TIME = "2026-12-16T00:00:00.000Z";

function account(id: string, overrides: Partial<AccountSummary> = {}): AccountSummary {
  return {
    id,
    provider: "spaceship",
    kind: "live",
    label: id,
    profile: { loginName: null, email: null, name: null, externalId: null },
    profileSources: { loginName: null, email: null, name: null, externalId: null },
    status: "connected",
    capabilities: SPACESHIP_CAPABILITIES,
    domainCount: 0,
    domainInventory: [],
    syncPaused: false,
    lastErrorCode: null,
    lastErrorMessage: null,
    lastErrorAt: null,
    lastCheckedAt: BASE_TIME,
    lastListSyncAt: BASE_TIME,
    createdAt: BASE_TIME,
    updatedAt: BASE_TIME,
    ...overrides,
  };
}

function runItem(status: SyncRunItem["status"]): Pick<SyncRunItem, "status"> {
  return { status };
}

describe("account table runtime status sorting", () => {
  const error = account("error", { label: "Charlie", status: "error" });
  const blocked = account("blocked", {
    label: "Bravo",
    status: "error",
    lastErrorCode: "PROVIDER_AUTH",
  });
  const normalB = account("normal-b", { label: "Beta" });
  const normalA = account("normal-a", { label: "Alpha" });
  const unknown = account("unknown", { label: "Delta", status: "unknown" });

  it("ranks active runtime states ahead of persistent display statuses", () => {
    expect(ACCOUNT_ROW_STATUS_RANK.testing).toBeLessThan(ACCOUNT_ROW_STATUS_RANK.queued);
    expect(ACCOUNT_ROW_STATUS_RANK.running).toBe(ACCOUNT_ROW_STATUS_RANK.testing);
    expect(ACCOUNT_ROW_STATUS_RANK.queued).toBeLessThan(ACCOUNT_ROW_STATUS_RANK.normal);
    expect(ACCOUNT_ROW_STATUS_RANK.normal).toBeLessThan(ACCOUNT_ROW_STATUS_RANK.auth_failed);
    expect(ACCOUNT_ROW_STATUS_RANK.auth_failed).toBeLessThan(ACCOUNT_ROW_STATUS_RANK.error);
    expect(ACCOUNT_ROW_STATUS_RANK.error).toBeLessThan(ACCOUNT_ROW_STATUS_RANK.unknown);
  });

  it("resolves visible status from testing, active sync items and display status", () => {
    expect(resolveAccountRowStatus(normalA, { testing: true, runItem: runItem("queued") })).toBe(
      "testing",
    );
    expect(resolveAccountRowStatus(normalA, { runItem: runItem("running") })).toBe("running");
    expect(resolveAccountRowStatus(normalA, { runItem: runItem("queued") })).toBe("queued");
    expect(resolveAccountRowStatus(normalA, { runItem: runItem("succeeded") })).toBe("normal");
    expect(resolveAccountRowStatus(blocked)).toBe("auth_failed");
    expect(resolveAccountRowStatus(error)).toBe("error");
    expect(resolveAccountRowStatus(unknown)).toBe("unknown");
  });

  it("sorts status rows with active states on top and persistent display order below", () => {
    const rows = [unknown, error, normalB, blocked, normalA];
    expect(sortAccountTableRows(rows, "status", "asc").map((item) => item.id)).toEqual([
      "normal-a",
      "normal-b",
      "blocked",
      "error",
      "unknown",
    ]);
    expect(sortAccountTableRows(rows, "status", "desc").map((item) => item.id)).toEqual([
      "unknown",
      "error",
      "blocked",
      "normal-a",
      "normal-b",
    ]);

    const runtimeRows = [
      ...rows,
      account("queued", { label: "Queued" }),
      account("running", { label: "Running" }),
      account("testing", { label: "Testing" }),
    ];
    const runItemByAccount = new Map<string, Pick<SyncRunItem, "status">>([
      ["queued", runItem("queued")],
      ["running", runItem("running")],
    ]);
    expect(
      sortAccountTableRows(runtimeRows, "status", "asc", {
        runItemByAccount,
        testingAccountId: "testing",
      }).map((item) => item.id),
    ).toEqual([
      "running",
      "testing",
      "queued",
      "normal-a",
      "normal-b",
      "blocked",
      "error",
      "unknown",
    ]);
    expect(
      sortAccountTableRows(runtimeRows, "status", "desc", {
        runItemByAccount,
        testingAccountId: "testing",
      }).map((item) => item.id),
    ).toEqual([
      "unknown",
      "error",
      "blocked",
      "normal-a",
      "normal-b",
      "queued",
      "running",
      "testing",
    ]);
  });

  it("delegates non-status columns to shared account sorting", () => {
    const rows = [
      account("z", { label: "Zulu", provider: "spaceship" }),
      account("a", { label: "Alpha", provider: "hostinger" }),
    ];
    expect(sortAccountTableRows(rows, "provider", "asc").map((item) => item.id)).toEqual([
      "a",
      "z",
    ]);
    expect(sortAccountTableRows(rows, "provider", "desc").map((item) => item.id)).toEqual([
      "z",
      "a",
    ]);
  });
});
