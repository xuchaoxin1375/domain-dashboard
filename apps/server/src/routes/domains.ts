import {
  dnssecDisableRequestSchema,
  dnssecDisableResultSchema,
  domainDetailSchema,
  domainListQuerySchema,
  domainListResponseSchema,
  domainMatchRequestSchema,
  domainMatchResponseSchema,
  idParamSchema,
} from "@domain-dashboard/shared";
import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import type { FastifyInstance } from "fastify";
import type { AppConfig } from "../config.js";
import type { AppDatabase } from "../db/client.js";
import { disableDomainDnssec } from "../dnssec/service.js";
import { getDomainDetail, listDomains, matchDomains } from "../domains/query.js";
import { HttpError } from "../http/errors.js";
import { requireIdempotencyKey } from "../http/idempotency.js";

export function registerDomainRoutes(
  app: FastifyInstance,
  database: AppDatabase,
  config: AppConfig,
): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    "/",
    {
      schema: {
        tags: ["domains"],
        querystring: domainListQuerySchema,
        response: { 200: domainListResponseSchema },
      },
    },
    async (request) => {
      const query = request.query;
      const result = listDomains(database, query);
      return {
        items: result.items,
        page: query.page,
        pageSize: query.pageSize,
        total: result.total,
      };
    },
  );

  typed.post(
    "/match",
    {
      schema: {
        tags: ["domains"],
        body: domainMatchRequestSchema,
        response: { 200: domainMatchResponseSchema },
      },
    },
    async (request) => matchDomains(database, request.body.names, request.body.normalize),
  );

  typed.get(
    "/:id",
    {
      schema: {
        tags: ["domains"],
        params: idParamSchema,
        response: { 200: domainDetailSchema },
      },
    },
    async (request) => {
      const detail = getDomainDetail(database, request.params.id);
      if (!detail) throw new HttpError(404, "NOT_FOUND", "Domain not found.");
      return detail;
    },
  );

  typed.post(
    "/:id/dnssec/disable",
    {
      schema: {
        tags: ["domains"],
        params: idParamSchema,
        body: dnssecDisableRequestSchema,
        response: { 200: dnssecDisableResultSchema },
      },
    },
    async (request, reply) => {
      const key = requireIdempotencyKey(request.headers["idempotency-key"]);
      const result = await disableDomainDnssec(database, config, request.params.id, {
        idempotencyKey: key,
      });
      reply.header("cache-control", "no-store");
      return result;
    },
  );
}
