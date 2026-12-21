import { domainListQuerySchema, statsSummarySchema } from "@domain-dashboard/shared";
import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import type { FastifyInstance } from "fastify";
import type { AppDatabase } from "../db/client.js";
import { getStats } from "../domains/query.js";

export function registerStatsRoutes(app: FastifyInstance, database: AppDatabase): void {
  app.withTypeProvider<ZodTypeProvider>().get(
    "/summary",
    {
      schema: {
        tags: ["domains"],
        querystring: domainListQuerySchema,
        response: { 200: statsSummarySchema },
      },
    },
    async (request) => getStats(database, request.query),
  );
}
