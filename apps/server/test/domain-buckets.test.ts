import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { DomainListQuery } from "@domain-dashboard/shared";
import { domainListQuerySchema, statsSummarySchema } from "@domain-dashboard/shared";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type AppDatabase, closeDatabase, openDatabase } from "../src/db/client.js";
import { runMigrations } from "../src/db/migrations.js";
import { domains, providerAccounts } from "../src/db/schema.js";
import { countDomainBuckets, getStats, listAllDomains, listDomains } from "../src/domains/query.js";
import { updateSettings } from "../src/settings/service.js";

const dir = mkdtempSync(path.join(tmpdir(), "domain-dashboard-buckets-"));
let database: AppDatabase;
const NOW = new Date("2026-12-15T08:00:00.000Z");

function insertAccount(input: {
  id: string;
  label: string;
  status: string;
  lastErrorCode: string | null;
}) {
  database.db
    .insert(providerAccounts)
    .values({
      id: input.id,
      providerId: "spaceship",
      kind: "live",
      label: input.label,
      mode: "read_write",
      credentialsCiphertext: "test",
      capabilitiesJson: "{}",
      status: input.status,
      syncPaused: false,
      lastErrorCode: input.lastErrorCode,
      lastErrorMessage: input.lastErrorCode ? "request not authorized" : null,
      lastErrorAt: input.lastErrorCode ? NOW : null,
      lastCheckedAt: NOW,
      lastListSyncAt: NOW,
      createdAt: NOW,
      updatedAt: NOW,
    })
    .run();
}

function insertDomain(input: { id: string; accountId: string; name: string; statusNorm: string }) {
  database.db
    .insert(domains)
    .values({
      id: input.id,
      accountId: input.accountId,
      providerId: "spaceship",
      name: input.name,
      tld: "com",
      statusRaw: input.statusNorm,
      statusNorm: input.statusNorm,
      expiresAt: new Date("2027-12-15T00:00:00.000Z"),
      autoRenew: true,
      locked: true,
      privacy: true,
      nameserversJson: "[]",
      flagsJson: "{}",
      rawJson: "{}",
      lastSyncedAt: NOW,
      detailSyncedAt: NOW,
    })
    .run();
}

function query(values: Record<string, string | number> = {}): DomainListQuery {
  return domainListQuerySchema.parse(values);
}

beforeAll(() => {
  database = openDatabase(path.join(dir, "buckets.sqlite"));
  runMigrations(database);

  insertAccount({ id: "a-normal", label: "Normal", status: "connected", lastErrorCode: null });
  insertAccount({
    id: "a-blocked",
    label: "Blocked",
    status: "error",
    lastErrorCode: "PROVIDER_AUTH",
  });
  insertAccount({
    id: "a-error",
    label: "Other Error",
    status: "error",
    lastErrorCode: "PROVIDER_ERROR",
  });

  insertDomain({ id: "d-active", accountId: "a-normal", name: "active.com", statusNorm: "active" });
  insertDomain({
    id: "d-pending",
    accountId: "a-normal",
    name: "pending.com",
    statusNorm: "pending_verification",
  });
  insertDomain({
    id: "d-normal-suspended",
    accountId: "a-normal",
    name: "normal-suspended.com",
    statusNorm: "suspended",
  });
  insertDomain({
    id: "d-error-active",
    accountId: "a-error",
    name: "error-active.com",
    statusNorm: "active",
  });
  insertDomain({
    id: "d-blocked-active",
    accountId: "a-blocked",
    name: "blocked-active.com",
    statusNorm: "active",
  });
  insertDomain({
    id: "d-blocked-suspended",
    accountId: "a-blocked",
    name: "blocked-suspended.com",
    statusNorm: "suspended",
  });
  insertDomain({
    id: "d-blocked-redemption",
    accountId: "a-blocked",
    name: "blocked-redemption.com",
    statusNorm: "redemption",
  });
  insertDomain({
    id: "d-blocked-grace",
    accountId: "a-blocked",
    name: "blocked-grace.com",
    statusNorm: "grace",
  });
});

afterAll(() => {
  if (database) closeDatabase(database);
  rmSync(dir, { recursive: true, force: true });
});

describe("domain buckets", () => {
  it("classifies active accounts, blocked accounts and stopped domains scoped to the default scope", () => {
    expect(countDomainBuckets(database)).toEqual({
      active: 4,
      accountBlocked: 4,
      stopped: 1,
      total: 8,
    });
  });

  it("defaults list queries to active accounts including all domain statuses and supports bucket filters", () => {
    const active = listDomains(database, query({ pageSize: 200 }));
    expect(active.total).toBe(4);
    expect(active.items.map((item) => item.name).sort()).toEqual([
      "active.com",
      "error-active.com",
      "normal-suspended.com",
      "pending.com",
    ]);
    expect(active.items.every((item) => !item.accountBlocked)).toBe(true);
    expect(active.items.some((item) => item.stopped)).toBe(true);
    expect(active.items.find((item) => item.name === "active.com")?.accountStatus).toBe(
      "connected",
    );

    const blocked = listDomains(database, query({ bucket: "account_blocked", pageSize: 200 }));
    expect(blocked.total).toBe(4);
    expect(blocked.items.map((item) => item.name).sort()).toEqual([
      "blocked-active.com",
      "blocked-grace.com",
      "blocked-redemption.com",
      "blocked-suspended.com",
    ]);
    expect(blocked.items.every((item) => item.accountBlocked)).toBe(true);
    expect(blocked.items.every((item) => item.accountStatus === "error")).toBe(true);
    expect(blocked.items.filter((item) => item.stopped).map((item) => item.name)).toEqual([
      "blocked-suspended.com",
    ]);

    const stopped = listDomains(database, query({ bucket: "stopped", pageSize: 200 }));
    expect(stopped.items.map((item) => item.name)).toEqual(["normal-suspended.com"]);
    expect(stopped.items.every((item) => item.stopped)).toBe(true);

    const all = listDomains(database, query({ bucket: "all", pageSize: 200 }));
    expect(all.total).toBe(8);
    expect(all.items.find((item) => item.name === "error-active.com")).toMatchObject({
      accountStatus: "error",
      accountBlocked: false,
    });

    const activeSuspended = listDomains(database, query({ status: "suspended", pageSize: 200 }));
    expect(activeSuspended.items.map((item) => item.name)).toEqual(["normal-suspended.com"]);

    const suspended = listDomains(
      database,
      query({ bucket: "stopped", status: "suspended", pageSize: 200 }),
    );
    expect(suspended.total).toBe(1);

    const blockedSuspended = listDomains(
      database,
      query({ bucket: "account_blocked", status: "suspended", pageSize: 200 }),
    );
    expect(blockedSuspended.total).toBe(1);
  });

  it("filters by derived account display status", () => {
    const normal = listDomains(
      database,
      query({ bucket: "all", accountDisplayStatus: "normal", pageSize: 200 }),
    );
    expect(normal.items.map((item) => item.name).sort()).toEqual([
      "active.com",
      "normal-suspended.com",
      "pending.com",
    ]);

    const authFailed = listDomains(
      database,
      query({ bucket: "all", accountDisplayStatus: "auth_failed", pageSize: 200 }),
    );
    expect(authFailed.total).toBe(4);
    expect(authFailed.items.every((item) => item.accountBlocked)).toBe(true);

    const otherError = listDomains(
      database,
      query({ bucket: "all", accountDisplayStatus: "error", pageSize: 200 }),
    );
    expect(otherError.items.map((item) => item.name)).toEqual(["error-active.com"]);
    expect(otherError.items[0]).toMatchObject({ accountStatus: "error", accountBlocked: false });

    const unknown = listDomains(
      database,
      query({ bucket: "all", accountDisplayStatus: "unknown", pageSize: 200 }),
    );
    expect(unknown.total).toBe(0);

    const conflict = listDomains(
      database,
      query({ accountDisplayStatus: "auth_failed", pageSize: 200 }),
    );
    expect(conflict.total).toBe(0);
  });

  it("reports global bucket counts alongside scoped stats", () => {
    const stats = statsSummarySchema.parse(getStats(database, query()));
    expect(stats.total).toBe(4);
    expect(stats.active).toBe(2);
    expect(stats.pendingVerification).toBe(1);
    expect(stats.suspended).toBe(1);
    expect(stats.buckets).toEqual({
      active: 4,
      accountBlocked: 4,
      stopped: 1,
      total: 8,
    });

    const filtered = statsSummarySchema.parse(
      getStats(database, query({ bucket: "all", provider: "hostinger" })),
    );
    expect(filtered.total).toBe(0);
    expect(filtered.buckets).toEqual({
      active: 4,
      accountBlocked: 4,
      stopped: 1,
      total: 8,
    });
  });

  it("exports rows for the selected bucket", () => {
    expect(listAllDomains(database, query({ pageSize: 200 }))).toHaveLength(4);
    expect(listAllDomains(database, query({ bucket: "stopped", pageSize: 200 }))).toHaveLength(1);
    expect(listAllDomains(database, query({ bucket: "all", pageSize: 200 }))).toHaveLength(8);
  });

  it("includes accounts and stopped domains in the default scope when ignoring is disabled", () => {
    updateSettings(
      database,
      { domains: { ignoreAuthFailedAccounts: false } },
      path.join(dir, "domain_accounts"),
    );
    try {
      const defaults = listDomains(database, query({ pageSize: 200 }));
      expect(defaults.total).toBe(8);
      expect(defaults.items.some((item) => item.accountBlocked)).toBe(true);

      const stopped = listDomains(database, query({ bucket: "stopped", pageSize: 200 }));
      expect(stopped.total).toBe(2);
      expect(stopped.items.map((item) => item.name).sort()).toEqual([
        "blocked-suspended.com",
        "normal-suspended.com",
      ]);

      const active = listDomains(database, query({ bucket: "active", pageSize: 200 }));
      expect(active.total).toBe(4);
      expect(active.items.every((item) => !item.accountBlocked)).toBe(true);

      const stats = statsSummarySchema.parse(getStats(database, query()));
      expect(stats.total).toBe(8);
      expect(stats.active).toBe(3);
      expect(stats.suspended).toBe(2);
      expect(stats.buckets).toEqual({
        active: 4,
        accountBlocked: 4,
        stopped: 2,
        total: 8,
      });
      expect(listAllDomains(database, query({ pageSize: 200 }))).toHaveLength(8);
    } finally {
      updateSettings(
        database,
        { domains: { ignoreAuthFailedAccounts: true } },
        path.join(dir, "domain_accounts"),
      );
    }
  });

  it("moves domains back to the default scope after account auth is repaired", () => {
    database.db
      .update(providerAccounts)
      .set({ status: "connected", lastErrorCode: null })
      .where(eq(providerAccounts.id, "a-blocked"))
      .run();
    expect(countDomainBuckets(database)).toEqual({
      active: 8,
      accountBlocked: 0,
      stopped: 2,
      total: 8,
    });

    database.db
      .update(providerAccounts)
      .set({ status: "error", lastErrorCode: "PROVIDER_AUTH" })
      .where(eq(providerAccounts.id, "a-blocked"))
      .run();
    expect(countDomainBuckets(database)).toEqual({
      active: 4,
      accountBlocked: 4,
      stopped: 1,
      total: 8,
    });
  });
});
