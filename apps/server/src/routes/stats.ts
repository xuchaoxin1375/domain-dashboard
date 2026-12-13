import { domainListQuerySchema, statsSummarySchema } from "@domain-dashboard/shared";
import type { FastifyInstance } from "fastify";
import type { AppDatabase } from "../db/client.js";
import { getStats } from "../domains/query.js";

export function registerStatsRoutes(app: FastifyInstance, database: AppDatabase): void {
  app.get("/summary", async (request) => {
    const query = domainListQuerySchema.parse(request.query);
    return statsSummarySchema.parse(getStats(database, query));
  });
}
