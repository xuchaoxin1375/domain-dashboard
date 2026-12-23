import type { AccountSummary } from "@domain-dashboard/shared";
import { describe, expect, it } from "vitest";
import {
  accountAddedWithinWindow,
  accountHasProblem,
  buildAccountHealthView,
  isAccountHealthFocus,
  RECENT_ACCOUNT_WINDOW_DAYS,
} from "../src/lib/account-health.js";

const NOW = Date.parse("2026-12-21T12:00:00.000Z");
const DAY_MS = 24 * 60 * 60 * 1000;
const OLD_TIME = "2026-12-01T12:00:00.000Z";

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
    lastCheckedAt: OLD_TIME,
    lastListSyncAt: OLD_TIME,
    createdAt: OLD_TIME,
    updatedAt: OLD_TIME,
    ...rest,
  };
}

function atDaysAgo(days: number): string {
  return new Date(NOW - days * DAY_MS).toISOString();
}

describe("account health helpers", () => {
  it("treats auth-failed and errored accounts as problems, excluding unknown accounts", () => {
    const authFailed = account({
      id: "auth",
      provider: "spaceship",
      label: "Auth",
      status: "error",
      lastErrorCode: "PROVIDER_AUTH",
    });
    const errored = account({
      id: "error",
      provider: "hostinger",
      label: "Error",
      status: "error",
      lastErrorCode: "PROVIDER_DOWN",
    });
    const unknown = account({
      id: "unknown",
      provider: "wix",
      label: "Unknown",
      status: "unknown",
    });
    const connected = account({
      id: "connected",
      provider: "namesilo",
      label: "Connected",
    });

    expect(accountHasProblem(authFailed)).toBe(true);
    expect(accountHasProblem(errored)).toBe(true);
    expect(accountHasProblem(unknown)).toBe(false);
    expect(accountHasProblem(connected)).toBe(false);
  });

  it("checks the 7-day creation window including the boundary", () => {
    const boundary = account({
      id: "boundary",
      provider: "spaceship",
      label: "Boundary",
      createdAt: atDaysAgo(RECENT_ACCOUNT_WINDOW_DAYS),
    });
    const expired = account({
      id: "expired",
      provider: "spaceship",
      label: "Expired",
      createdAt: new Date(NOW - RECENT_ACCOUNT_WINDOW_DAYS * DAY_MS - 1).toISOString(),
    });
    const invalid = account({
      id: "invalid",
      provider: "spaceship",
      label: "Invalid",
      createdAt: "not-a-date",
    });

    expect(accountAddedWithinWindow(boundary, NOW)).toBe(true);
    expect(accountAddedWithinWindow(expired, NOW)).toBe(false);
    expect(accountAddedWithinWindow(invalid, NOW)).toBe(false);
    expect(isAccountHealthFocus(boundary, NOW)).toBe(true);
    expect(isAccountHealthFocus(expired, NOW)).toBe(false);
  });

  it("builds focus preview, remaining dropdown accounts and status-filtered views", () => {
    const rows = [
      account({
        id: "old-normal-1",
        provider: "spaceship",
        label: "Old Normal 1",
        domainCount: 100,
      }),
      account({
        id: "old-normal-2",
        provider: "spaceship",
        label: "Old Normal 2",
        domainCount: 50,
      }),
      account({
        id: "recent-older",
        provider: "hostinger",
        label: "Recent Older",
        domainCount: 10,
        createdAt: atDaysAgo(5),
      }),
      account({
        id: "recent-newer",
        provider: "hostinger",
        label: "Recent Newer",
        domainCount: 1,
        createdAt: atDaysAgo(1),
      }),
      account({
        id: "recent-exact",
        provider: "hostinger",
        label: "Recent Exact",
        domainCount: 5,
        createdAt: atDaysAgo(RECENT_ACCOUNT_WINDOW_DAYS),
      }),
      account({
        id: "recent-extra",
        provider: "hostinger",
        label: "Recent Extra",
        domainCount: 3,
        createdAt: atDaysAgo(3),
      }),
      account({
        id: "problem-low",
        provider: "openprovider",
        label: "Problem Low",
        status: "error",
        lastErrorCode: "PROVIDER_DOWN",
        domainCount: 2,
      }),
      account({
        id: "problem-high",
        provider: "openprovider",
        label: "Problem High",
        status: "error",
        lastErrorCode: "PROVIDER_AUTH",
        domainCount: 30,
      }),
      account({
        id: "unknown-old",
        provider: "wix",
        label: "Unknown Old",
        status: "unknown",
        domainCount: 80,
      }),
      account({
        id: "unknown-recent",
        provider: "wix",
        label: "Unknown Recent",
        status: "unknown",
        domainCount: 1,
        createdAt: atDaysAgo(2),
      }),
    ];

    const defaultView = buildAccountHealthView(rows, { nowMs: NOW });
    expect(defaultView.problemCount).toBe(2);
    expect(defaultView.healthyCount).toBe(6);
    expect(defaultView.uncheckedCount).toBe(2);
    expect(defaultView.focusCount).toBe(7);
    expect(defaultView.visibleAccounts.map((item) => item.id)).toEqual([
      "problem-high",
      "problem-low",
      "recent-newer",
      "unknown-recent",
      "recent-extra",
      "recent-older",
    ]);

    expect(defaultView.remainingAccounts.map((item) => item.id)).toEqual([
      "recent-exact",
      "old-normal-1",
      "unknown-old",
      "old-normal-2",
    ]);
    expect(
      [...defaultView.visibleAccounts, ...defaultView.remainingAccounts].map((item) => item.id),
    ).toEqual([
      "problem-high",
      "problem-low",
      "recent-newer",
      "unknown-recent",
      "recent-extra",
      "recent-older",
      "recent-exact",
      "old-normal-1",
      "unknown-old",
      "old-normal-2",
    ]);

    const problemOnly = buildAccountHealthView(rows, { nowMs: NOW, statusFilter: "problem" });
    expect(problemOnly.visibleAccounts.map((item) => item.id)).toEqual([
      "problem-high",
      "problem-low",
    ]);

    const normalOnly = buildAccountHealthView(rows, {
      nowMs: NOW,
      statusFilter: "normal",
      limit: 2,
    });
    expect(normalOnly.visibleAccounts.map((item) => item.id)).toEqual([
      "recent-newer",
      "recent-extra",
      "recent-older",
      "recent-exact",
      "old-normal-1",
      "old-normal-2",
    ]);

    const unknownOnly = buildAccountHealthView(rows, { nowMs: NOW, statusFilter: "unknown" });
    expect(unknownOnly.visibleAccounts.map((item) => item.id)).toEqual([
      "unknown-recent",
      "unknown-old",
    ]);
  });
});
