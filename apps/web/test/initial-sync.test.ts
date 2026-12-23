import type { AccountSummary } from "@domain-dashboard/shared";
import { describe, expect, it } from "vitest";
import {
  accountPendingInitialSync,
  buildInitialSyncRequest,
  pendingInitialSyncSignature,
  selectAccountsPendingInitialSync,
} from "../src/lib/initial-sync.js";

const BASE_TIME = "2026-12-21T08:00:00.000Z";

function account(
  overrides: Partial<AccountSummary> & Pick<AccountSummary, "id" | "provider" | "label">,
): AccountSummary {
  const { id, provider, label, ...rest } = overrides;
  return {
    id,
    provider,
    label,
    kind: "live",
    profile: { loginName: null, email: null, name: null, externalId: null },
    profileSources: { loginName: null, email: null, name: null, externalId: null },
    status: "unknown",
    capabilities: {
      listDomains: true,
      getDomain: true,
      readNameservers: true,
      updateNameservers: true,
      dnsRecords: false,
      renew: false,
    },
    domainCount: 0,
    domainInventory: [],
    syncPaused: false,
    lastErrorCode: null,
    lastErrorMessage: null,
    lastErrorAt: null,
    lastCheckedAt: null,
    lastListSyncAt: null,
    createdAt: BASE_TIME,
    updatedAt: BASE_TIME,
    ...rest,
  };
}

describe("initial sync helpers", () => {
  it("selects live accounts that never synced domains, including connection-tested accounts", () => {
    const fresh = account({ id: "fresh", provider: "spaceship", label: "Fresh" });
    const tested = account({
      id: "tested",
      provider: "hostinger",
      label: "Tested",
      status: "connected",
      lastCheckedAt: BASE_TIME,
    });
    const unsynced = account({
      id: "unsynced",
      provider: "namesilo",
      label: "Legacy",
    });
    const synced = account({
      id: "synced",
      provider: "openprovider",
      label: "Synced",
      status: "connected",
      lastListSyncAt: BASE_TIME,
      domainCount: 3,
    });
    const failed = account({
      id: "failed",
      provider: "spaceship",
      label: "Failed",
      status: "error",
      lastErrorCode: "PROVIDER_ERROR",
      lastErrorMessage: "boom",
      lastErrorAt: BASE_TIME,
    });
    const paused = account({
      id: "paused",
      provider: "wix",
      label: "Paused",
      syncPaused: true,
    });
    const auth = account({
      id: "auth",
      provider: "ultahost",
      label: "Auth",
      status: "connected",
      lastErrorCode: "PROVIDER_AUTH",
    });
    const mock = account({
      id: "mock",
      provider: "spaceship",
      label: "Mock",
      kind: "mock",
    });
    const accounts = [fresh, tested, unsynced, synced, failed, paused, auth, mock];

    expect(selectAccountsPendingInitialSync(accounts).map((item) => item.id)).toEqual([
      "fresh",
      "tested",
      "unsynced",
    ]);
    expect(accountPendingInitialSync(failed)).toBe(false);
    expect(accountPendingInitialSync(synced)).toBe(false);
    expect(accountPendingInitialSync(paused)).toBe(false);
    expect(accountPendingInitialSync(auth)).toBe(false);
    expect(accountPendingInitialSync(mock)).toBe(false);
  });

  it("builds a non-forced sync run request only from eligible accounts", () => {
    const accounts = [
      account({ id: "b", provider: "spaceship", label: "Beta" }),
      account({
        id: "done",
        provider: "spaceship",
        label: "Done",
        status: "connected",
        lastListSyncAt: BASE_TIME,
      }),
      account({ id: "a", provider: "namesilo", label: "Alpha", status: "connected" }),
    ];

    expect(buildInitialSyncRequest(accounts)).toEqual({
      accountIds: ["b", "a"],
      force: false,
    });
    expect(buildInitialSyncRequest([accounts[1] as AccountSummary])).toBeNull();
    expect(buildInitialSyncRequest([])).toBeNull();
  });

  it("produces an order-independent signature that changes with the account set", () => {
    const first = account({ id: "b", provider: "spaceship", label: "Beta" });
    const second = account({ id: "a", provider: "spaceship", label: "Alpha" });

    expect(pendingInitialSyncSignature([first, second])).toBe("a,b");
    expect(pendingInitialSyncSignature([second, first, first])).toBe("a,b");
    expect(pendingInitialSyncSignature([first])).toBe("b");
    expect(pendingInitialSyncSignature([])).toBe("");
  });
});
