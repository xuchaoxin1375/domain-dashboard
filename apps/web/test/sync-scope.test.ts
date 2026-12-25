import type { AccountSummary } from "@domain-dashboard/shared";
import { describe, expect, it } from "vitest";
import {
  accountDisplayStatus,
  accountSkipPreview,
  availableScopeProviders,
  buildSyncScopeRequest,
  DEFAULT_SYNC_SCOPE_SORT,
  EMPTY_SYNC_SCOPE_FILTERS,
  filterSyncScopeAccounts,
  groupLiveAccountsByProvider,
  providerSelectionState,
  sortSyncScopeAccounts,
  summarizeSyncScope,
  summarizeSyncScopeFilteredSelection,
  toggleSyncScopeSelection,
} from "../src/lib/sync-scope.js";

const BASE_TIME = "2026-12-16T00:00:00.000Z";
const RECENT_TIME = "2026-12-16T11:30:00.000Z";
const OLD_TIME = "2026-12-16T09:00:00.000Z";
const NOW = Date.parse("2026-12-16T12:00:00.000Z");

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
    status: "connected",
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
    lastCheckedAt: BASE_TIME,
    lastListSyncAt: BASE_TIME,
    createdAt: BASE_TIME,
    updatedAt: BASE_TIME,
    ...rest,
  };
}

describe("sync scope helpers", () => {
  const hostOne = account({
    id: "h1",
    provider: "hostinger",
    label: "Host One",
    domainCount: 5,
  });
  const spaceOne = account({
    id: "s1",
    provider: "spaceship",
    label: "Space One",
    domainCount: 10,
  });
  const accounts = [
    hostOne,
    spaceOne,
    account({ id: "mock", provider: "spaceship", label: "Mock", kind: "mock", domainCount: 60 }),
    account({ id: "o1", provider: "openprovider", label: "Open One", domainCount: 7 }),
  ];

  it("groups live accounts by provider order and excludes mock accounts", () => {
    const groups = groupLiveAccountsByProvider(accounts);
    expect(groups.map((group) => group.provider)).toEqual([
      "spaceship",
      "hostinger",
      "openprovider",
    ]);
    expect(groups[0]?.accounts.map((item) => item.id)).toEqual(["s1"]);
    expect(groups.flatMap((group) => group.accounts).some((item) => item.kind === "mock")).toBe(
      false,
    );
  });

  it("reports provider selection state as all, partial or none", () => {
    const spaceship = [spaceOne, account({ id: "s2", provider: "spaceship", label: "Space Two" })];
    expect(providerSelectionState(spaceship, new Set())).toBe("none");
    expect(providerSelectionState(spaceship, new Set(["s1"]))).toBe("partial");
    expect(providerSelectionState(spaceship, new Set(["s1", "s2"]))).toBe("all");
  });

  it("builds providerIds for full provider groups and accountIds for partial groups", () => {
    const withSecondSpaceship = [
      ...accounts,
      account({ id: "s2", provider: "spaceship", label: "Space Two", domainCount: 1 }),
    ];
    expect(
      buildSyncScopeRequest(withSecondSpaceship, new Set(["s1", "s2", "h1", "o1"]), false),
    ).toEqual({
      providerIds: ["spaceship", "hostinger", "openprovider"],
      force: false,
    });
    expect(buildSyncScopeRequest(withSecondSpaceship, new Set(["s1", "h1"]), true)).toEqual({
      providerIds: ["hostinger"],
      accountIds: ["s1"],
      force: true,
    });
    expect(buildSyncScopeRequest(accounts, new Set(["mock"]), false)).toBeNull();
    expect(buildSyncScopeRequest(accounts, new Set(), false)).toBeNull();
  });

  it("previews skip reasons in the same order as the server", () => {
    const paused = account({
      id: "paused",
      provider: "spaceship",
      label: "Paused",
      syncPaused: true,
      lastErrorCode: "PROVIDER_AUTH",
      lastListSyncAt: RECENT_TIME,
    });
    const authBlocked = account({
      id: "auth",
      provider: "spaceship",
      label: "Auth",
      lastErrorCode: "PROVIDER_AUTH",
      lastListSyncAt: RECENT_TIME,
    });
    const fresh = account({
      id: "fresh",
      provider: "spaceship",
      label: "Fresh",
      lastListSyncAt: RECENT_TIME,
    });
    const old = account({
      id: "old",
      provider: "spaceship",
      label: "Old",
      lastListSyncAt: OLD_TIME,
    });
    const errorRecent = account({
      id: "error",
      provider: "spaceship",
      label: "Error",
      status: "error",
      lastListSyncAt: RECENT_TIME,
    });
    expect(accountSkipPreview(paused, 60, NOW)).toBe("paused");
    expect(accountSkipPreview(authBlocked, 60, NOW)).toBe("auth_blocked");
    expect(accountSkipPreview(fresh, 60, NOW)).toBe("fresh");
    expect(accountSkipPreview(old, 60, NOW)).toBeNull();
    expect(accountSkipPreview(fresh, 0, NOW)).toBeNull();
    expect(accountSkipPreview(errorRecent, 60, NOW)).toBeNull();
  });

  it("filters live accounts by search, provider, display status and skip preview with AND", () => {
    const paused = account({
      id: "h-paused",
      provider: "hostinger",
      label: "Host Paused",
      syncPaused: true,
      lastListSyncAt: RECENT_TIME,
    });
    const authFailed = account({
      id: "h-auth",
      provider: "hostinger",
      label: "Host Auth",
      status: "error",
      lastErrorCode: "PROVIDER_AUTH",
      lastListSyncAt: RECENT_TIME,
    });
    const errored = account({
      id: "s-error",
      provider: "spaceship",
      label: "Space Error",
      status: "error",
      lastErrorCode: "PROVIDER_DOWN",
      lastListSyncAt: RECENT_TIME,
    });
    const unknown = account({
      id: "s-unknown",
      provider: "spaceship",
      label: "Space Unknown",
      status: "unknown",
      lastListSyncAt: OLD_TIME,
    });
    const fresh = account({
      id: "o-fresh",
      provider: "openprovider",
      label: "Open Fresh",
      lastListSyncAt: RECENT_TIME,
    });
    const rows = [
      paused,
      authFailed,
      errored,
      unknown,
      fresh,
      account({ id: "mock", provider: "spaceship", label: "Mock", kind: "mock" }),
    ];

    expect(
      filterSyncScopeAccounts(rows, { ...EMPTY_SYNC_SCOPE_FILTERS, query: "SPACE" }, 60).map(
        (item) => item.id,
      ),
    ).toEqual(["s-error", "s-unknown"]);
    expect(
      filterSyncScopeAccounts(rows, { ...EMPTY_SYNC_SCOPE_FILTERS, query: "h-auth" }, 60).map(
        (item) => item.id,
      ),
    ).toEqual(["h-auth"]);
    expect(
      filterSyncScopeAccounts(rows, { ...EMPTY_SYNC_SCOPE_FILTERS, provider: "hostinger" }, 60).map(
        (item) => item.id,
      ),
    ).toEqual(["h-paused", "h-auth"]);
    expect(
      filterSyncScopeAccounts(rows, { ...EMPTY_SYNC_SCOPE_FILTERS, status: "auth_failed" }, 60).map(
        (item) => item.id,
      ),
    ).toEqual(["h-auth"]);
    expect(
      filterSyncScopeAccounts(rows, { ...EMPTY_SYNC_SCOPE_FILTERS, status: "error" }, 60).map(
        (item) => item.id,
      ),
    ).toEqual(["s-error"]);
    expect(
      filterSyncScopeAccounts(rows, { ...EMPTY_SYNC_SCOPE_FILTERS, status: "unknown" }, 60).map(
        (item) => item.id,
      ),
    ).toEqual(["s-unknown"]);
    expect(
      filterSyncScopeAccounts(rows, { ...EMPTY_SYNC_SCOPE_FILTERS, skip: "none" }, 60, NOW).map(
        (item) => item.id,
      ),
    ).toEqual(["s-error", "s-unknown"]);
    expect(
      filterSyncScopeAccounts(rows, { ...EMPTY_SYNC_SCOPE_FILTERS, skip: "paused" }, 60, NOW).map(
        (item) => item.id,
      ),
    ).toEqual(["h-paused"]);
    expect(
      filterSyncScopeAccounts(
        rows,
        { ...EMPTY_SYNC_SCOPE_FILTERS, skip: "auth_blocked" },
        60,
        NOW,
      ).map((item) => item.id),
    ).toEqual(["h-auth"]);
    expect(
      filterSyncScopeAccounts(rows, { ...EMPTY_SYNC_SCOPE_FILTERS, skip: "fresh" }, 60, NOW).map(
        (item) => item.id,
      ),
    ).toEqual(["o-fresh"]);
    expect(
      filterSyncScopeAccounts(rows, { ...EMPTY_SYNC_SCOPE_FILTERS, skip: "fresh" }, 0, NOW).map(
        (item) => item.id,
      ),
    ).toEqual([]);
    expect(
      filterSyncScopeAccounts(
        rows,
        { query: "o-f", provider: "openprovider", status: "normal", skip: "fresh" },
        60,
        NOW,
      ).map((item) => item.id),
    ).toEqual(["o-fresh"]);
    expect(
      filterSyncScopeAccounts(
        rows,
        { ...EMPTY_SYNC_SCOPE_FILTERS, provider: "hostinger", skip: "none" },
        60,
        NOW,
      ),
    ).toEqual([]);
    expect(accountDisplayStatus(authFailed)).toBe("auth_failed");
    expect(accountDisplayStatus(errored)).toBe("error");
    expect(accountDisplayStatus(unknown)).toBe("unknown");
    expect(accountDisplayStatus(fresh)).toBe("normal");
    expect(availableScopeProviders(rows)).toEqual(["spaceship", "hostinger", "openprovider"]);
  });

  it("toggles only visible accounts while preserving hidden selections", () => {
    const selected = new Set(["s1", "h1"]);
    const added = toggleSyncScopeSelection(selected, ["s1", "s2"]);
    expect([...added].sort()).toEqual(["h1", "s1", "s2"]);
    const removed = toggleSyncScopeSelection(added, ["s1", "s2"]);
    expect([...removed]).toEqual(["h1"]);
    const unchanged = toggleSyncScopeSelection(selected, []);
    expect([...unchanged].sort()).toEqual(["h1", "s1"]);
  });

  it("reports filtered selection scope so only-filtered accounts can be narrowed in one step", () => {
    const liveAccounts = accounts.filter((item) => item.kind === "live");
    const allSelected = new Set(liveAccounts.map((item) => item.id));
    const hostFilteredIds = ["h1"];
    const hostAllSelected = summarizeSyncScopeFilteredSelection(
      hostFilteredIds,
      liveAccounts,
      allSelected,
    );
    expect(hostAllSelected).toEqual({
      filteredCount: 1,
      selectedInFilter: 1,
      selectedOutsideFilter: 2,
      allFilteredSelected: true,
      selectionMatchesFilter: false,
    });

    const narrowed = new Set(hostFilteredIds);
    expect(summarizeSyncScopeFilteredSelection(hostFilteredIds, liveAccounts, narrowed)).toEqual({
      filteredCount: 1,
      selectedInFilter: 1,
      selectedOutsideFilter: 0,
      allFilteredSelected: true,
      selectionMatchesFilter: true,
    });
    expect(buildSyncScopeRequest(accounts, narrowed, false)).toEqual({
      providerIds: ["hostinger"],
      force: false,
    });

    expect(summarizeSyncScopeFilteredSelection([], liveAccounts, allSelected)).toEqual({
      filteredCount: 0,
      selectedInFilter: 0,
      selectedOutsideFilter: 3,
      allFilteredSelected: false,
      selectionMatchesFilter: false,
    });
    expect(
      summarizeSyncScopeFilteredSelection(["h1", "s1"], liveAccounts, new Set(["h1", "o1"])),
    ).toEqual({
      filteredCount: 2,
      selectedInFilter: 1,
      selectedOutsideFilter: 1,
      allFilteredSelected: false,
      selectionMatchesFilter: false,
    });
  });

  it("keeps skip rule counts when forced so the risk confirmation can explain them", () => {
    const selection = new Set(["s1", "h1"]);
    const scoped = accounts.map((item) => {
      if (item.id === "h1") return { ...item, syncPaused: true };
      if (item.id === "s1") return { ...item, lastListSyncAt: RECENT_TIME };
      return item;
    });
    expect(summarizeSyncScope(scoped, selection, 60, NOW)).toEqual({
      selectedCount: 2,
      domainCount: 15,
      skipCounts: { paused: 1, auth_blocked: 0, fresh: 1 },
      skipTotal: 2,
    });
  });

  it("sorts scope accounts with stable identity tie-breakers and skip rule ranking", () => {
    const paused = account({
      id: "s-paused",
      provider: "spaceship",
      label: "Space Paused",
      syncPaused: true,
      domainCount: 4,
    });
    const auth = account({
      id: "s-auth",
      provider: "spaceship",
      label: "Space Auth",
      lastErrorCode: "PROVIDER_AUTH",
      domainCount: 4,
    });
    const fresh = account({
      id: "h-fresh",
      provider: "hostinger",
      label: "Host Fresh",
      lastListSyncAt: RECENT_TIME,
      domainCount: 9,
    });
    const plain = account({
      id: "s-plain",
      provider: "spaceship",
      label: "Space Plain",
      lastListSyncAt: OLD_TIME,
      domainCount: 4,
    });
    const rows = [fresh, paused, plain, auth];

    expect(DEFAULT_SYNC_SCOPE_SORT).toEqual({ key: "provider", order: "asc" });
    expect(sortSyncScopeAccounts(rows, "provider", "asc", 60, NOW).map((item) => item.id)).toEqual([
      "h-fresh",
      "s-auth",
      "s-paused",
      "s-plain",
    ]);
    expect(sortSyncScopeAccounts(rows, "provider", "desc", 60, NOW).map((item) => item.id)).toEqual(
      ["s-auth", "s-paused", "s-plain", "h-fresh"],
    );
    expect(sortSyncScopeAccounts(rows, "account", "asc", 60, NOW).map((item) => item.id)).toEqual([
      "h-fresh",
      "s-auth",
      "s-paused",
      "s-plain",
    ]);
    expect(
      sortSyncScopeAccounts(rows, "domainCount", "desc", 60, NOW).map((item) => item.id),
    ).toEqual(["h-fresh", "s-auth", "s-paused", "s-plain"]);
    expect(sortSyncScopeAccounts(rows, "lastSync", "asc", 60, NOW).map((item) => item.id)).toEqual([
      "s-auth",
      "s-paused",
      "s-plain",
      "h-fresh",
    ]);
    expect(
      sortSyncScopeAccounts(rows, "skipPreview", "asc", 60, NOW).map((item) => item.id),
    ).toEqual(["s-plain", "s-paused", "s-auth", "h-fresh"]);
    expect(rows.map((item) => item.id)).toEqual(["h-fresh", "s-paused", "s-plain", "s-auth"]);
  });
});
