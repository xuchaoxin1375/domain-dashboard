import {
  type DomainDetail,
  domainDetailSchema,
  domainListQuerySchema,
  statsSummarySchema,
} from "@domain-dashboard/shared";
import type { FastifyInstance } from "fastify";
import type { AppDatabase } from "../db/client.js";
import {
  getDomainDetail,
  getDomainRaw,
  getRecentOperations,
  getStats,
  listDomains,
} from "../domains/query.js";
import { HttpError } from "../http/errors.js";

function statsResponse(stats: ReturnType<typeof getStats>) {
  const status = stats.statusCounts;
  const count = (key: string) => status[key] ?? 0;
  return statsSummarySchema.parse({
    total: stats.total,
    active: count("active"),
    expiring30: stats.expiring30,
    expiring14: stats.expiring14,
    expiring7: stats.expiring7,
    expired: count("expired"),
    grace: count("grace"),
    redemption: count("redemption"),
    suspended: count("suspended"),
    pendingVerification: count("pending_verification"),
    transferring: count("transferring"),
    unknown: count("unknown"),
    autoRenewOff: stats.autoRenewOff,
    lockOff: stats.lockOff,
    privacyOff: stats.privacyOff,
    byProvider: stats.byProvider.map((row) => ({
      provider: row.provider as DomainDetail["provider"],
      count: row.count,
    })),
    byAccount: stats.byAccount,
    byTld: stats.byTld,
    latestSyncAt: stats.latestSyncAt,
    generatedAt: new Date().toISOString(),
  });
}

export function registerDomainRoutes(app: FastifyInstance, database: AppDatabase): void {
  app.get("/stats/summary", async (request) => {
    const query = domainListQuerySchema.parse(request.query);
    return statsResponse(getStats(database, query));
  });

  app.get("/", async (request) => {
    const query = domainListQuerySchema.parse(request.query);
    const result = listDomains(database, query);
    return {
      items: result.items,
      page: query.page,
      pageSize: query.pageSize,
      total: result.total,
    };
  });

  app.get("/:id", async (request) => {
    const id = (request.params as { id: string }).id;
    const summary = getDomainDetail(database, id);
    if (!summary) throw new HttpError(404, "NOT_FOUND", "Domain not found.");
    const raw = getDomainRaw(database, id);
    const detail: DomainDetail = {
      ...summary,
      flags: raw?.flags ?? {},
      rawStatus: summary.statusRaw,
      recentOperations: getRecentOperations(database, id),
    };
    return domainDetailSchema.parse(detail);
  });
}
