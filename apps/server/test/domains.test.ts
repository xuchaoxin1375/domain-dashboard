import { describe, expect, it } from "vitest";
import { createTestApp } from "./helpers.js";

describe("domain inventory", () => {
  it("seeds 1,000 mock domains and serves server-side pagination", async () => {
    const context = await createTestApp();
    try {
      const response = await context.app.inject({
        method: "GET",
        url: "/api/v1/domains?page=1&pageSize=2&sort=name",
      });
      expect(response.statusCode).toBe(200);
      const body = response.json<{
        items: unknown[];
        page: number;
        pageSize: number;
        total: number;
      }>();
      expect(body.total).toBe(1000);
      expect(body.items).toHaveLength(2);
      expect(body.page).toBe(1);
      expect(body.pageSize).toBe(2);
    } finally {
      await context.close();
    }
  });

  it("filters by provider, status, expiry window, and search", async () => {
    const context = await createTestApp();
    try {
      const spaceship = await context.app.inject({
        method: "GET",
        url: "/api/v1/domains?provider=spaceship&pageSize=1",
      });
      expect(spaceship.statusCode).toBe(200);
      expect(spaceship.json<{ total: number }>().total).toBe(420);

      const suspended = await context.app.inject({
        method: "GET",
        url: "/api/v1/domains?status=suspended&pageSize=1",
      });
      expect(suspended.statusCode).toBe(200);
      expect(suspended.json<{ total: number }>().total).toBeGreaterThan(0);

      const expired = await context.app.inject({
        method: "GET",
        url: "/api/v1/domains?expiry=expired&pageSize=1",
      });
      expect(expired.statusCode).toBe(200);
      expect(expired.json<{ total: number }>().total).toBeGreaterThan(0);

      const search = await context.app.inject({
        method: "GET",
        url: "/api/v1/domains?q=atlas-cloud&pageSize=1",
      });
      expect(search.statusCode).toBe(200);
      expect(search.json<{ total: number }>().total).toBeGreaterThan(0);
    } finally {
      await context.close();
    }
  });

  it("returns detail and rejects unknown ids", async () => {
    const context = await createTestApp();
    try {
      const list = await context.app.inject({ method: "GET", url: "/api/v1/domains?pageSize=1" });
      const first = list.json<{ items: Array<{ id: string }> }>().items[0];
      expect(first).toBeDefined();

      const detail = await context.app.inject({
        method: "GET",
        url: `/api/v1/domains/${first?.id}`,
      });
      expect(detail.statusCode).toBe(200);
      expect(detail.json()).toMatchObject({
        id: first?.id,
        flags: { source: "mock" },
        recentOperations: [],
      });

      const missing = await context.app.inject({
        method: "GET",
        url: "/api/v1/domains/does-not-exist",
      });
      expect(missing.statusCode).toBe(404);
      expect(missing.json()).toMatchObject({ error: { code: "NOT_FOUND" } });
    } finally {
      await context.close();
    }
  });

  it("summarizes status, provider, account, and TLD distributions", async () => {
    const context = await createTestApp();
    try {
      const response = await context.app.inject({
        method: "GET",
        url: "/api/v1/domains/stats/summary",
      });
      expect(response.statusCode).toBe(200);
      const stats = response.json<{
        total: number;
        active: number;
        expiring30: number;
        expired: number;
        grace: number;
        redemption: number;
        suspended: number;
        pendingVerification: number;
        transferring: number;
        unknown: number;
        byProvider: Array<{ provider: string; count: number }>;
        byAccount: Array<{ accountId: string; label: string; count: number }>;
        byTld: Array<{ tld: string; count: number }>;
        latestSyncAt: string | null;
      }>();
      expect(stats.total).toBe(1000);
      expect(stats.active).toBeGreaterThan(800);
      expect(stats.expiring30).toBeGreaterThan(0);
      expect(stats.expired).toBeGreaterThan(0);
      expect(stats.grace).toBeGreaterThan(0);
      expect(stats.redemption).toBeGreaterThan(0);
      expect(stats.suspended).toBeGreaterThan(0);
      expect(stats.pendingVerification).toBeGreaterThan(0);
      expect(stats.transferring).toBeGreaterThan(0);
      expect(stats.unknown).toBeGreaterThan(0);
      expect(stats.byProvider.reduce((sum, entry) => sum + entry.count, 0)).toBe(1000);
      expect(stats.byAccount).toHaveLength(3);
      expect(stats.byTld.length).toBeGreaterThan(0);
      expect(stats.latestSyncAt).not.toBeNull();
    } finally {
      await context.close();
    }
  });
});
