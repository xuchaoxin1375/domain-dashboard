import {
  dnssecDisableRequestSchema,
  dnssecDisableResultSchema,
  domainDetailSchema,
  domainFacetsResponseSchema,
  domainFilterQuerySchema,
  domainListQuerySchema,
  domainListResponseSchema,
  domainMatchRequestSchema,
  domainMatchResponseSchema,
  idParamSchema,
  registryNameserverResolveRequestSchema,
  registryNameserverResolveResponseSchema,
} from "@domain-dashboard/shared";
import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import type { FastifyInstance } from "fastify";
import type { AppConfig } from "../config.js";
import type { AppDatabase } from "../db/client.js";
import { disableDomainDnssec } from "../dnssec/service.js";
import { getDomainDetail, getDomainFacets, listDomains, matchDomains } from "../domains/query.js";
import type { RegistryNameserverService } from "../domains/registry-nameservers.js";
import { HttpError } from "../http/errors.js";
import { requireIdempotencyKey } from "../http/idempotency.js";

export function registerDomainRoutes(
  app: FastifyInstance,
  database: AppDatabase,
  config: AppConfig,
  registryNameservers: RegistryNameserverService,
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
      const cached = registryNameservers.getMany(
        result.items.filter((item) => !item.nameserversKnown).map((item) => item.name),
      );
      return {
        items: result.items.map((item) => ({
          ...item,
          registryNameservers: item.nameserversKnown ? null : (cached.get(item.name) ?? null),
        })),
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

  typed.post(
    "/registry-nameservers",
    {
      schema: {
        tags: ["domains"],
        description:
          "为当前页 NS 回读受限的域名补齐注册局名称服务器长期缓存；已有缓存直接返回，不访问注册局。",
        body: registryNameserverResolveRequestSchema,
        response: { 200: registryNameserverResolveResponseSchema },
      },
    },
    async (request) => ({
      items: await registryNameservers.resolve(request.body.domainIds),
    }),
  );

  typed.get(
    "/facets",
    {
      schema: {
        tags: ["domains"],
        description: "按当前筛选条件返回域名列筛选各字段的出现次数（排除该字段自身筛选）。",
        querystring: domainFilterQuerySchema,
        response: { 200: domainFacetsResponseSchema },
      },
    },
    async (request) => getDomainFacets(database, request.query),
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
      return {
        ...detail,
        registryNameservers: detail.nameserversKnown ? null : registryNameservers.get(detail.name),
      };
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
