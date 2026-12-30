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
  domainSelectionResolveRequestSchema,
  domainSelectionResponseSchema,
  idParamSchema,
  registryDomainResolveRequestSchema,
  registryDomainResolveResponseSchema,
} from "@domain-dashboard/shared";
import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import type { FastifyInstance } from "fastify";
import type { AppConfig } from "../config.js";
import type { AppDatabase } from "../db/client.js";
import { disableDomainDnssec } from "../dnssec/service.js";
import {
  getDomainDetail,
  getDomainFacets,
  listAllDomains,
  listDomains,
  listDomainsByIds,
  matchDomains,
} from "../domains/query.js";
import type { RegistryDomainService } from "../domains/registry-domain.js";
import { HttpError } from "../http/errors.js";
import { requireIdempotencyKey } from "../http/idempotency.js";

export function registerDomainRoutes(
  app: FastifyInstance,
  database: AppDatabase,
  config: AppConfig,
  registryDomains: RegistryDomainService,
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
      const snapshots = registryDomains.getSummaries(result.items.map((item) => item.name));
      return {
        items: result.items.map((item) => ({
          ...item,
          registryDomain: snapshots.get(item.name.trim().toLowerCase()) ?? null,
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
    "/registry-snapshots",
    {
      schema: {
        tags: ["domains"],
        description: "为当前页兜底对象补齐注册局基本信息长期快照；已有快照直接返回，不访问注册局。",
        body: registryDomainResolveRequestSchema,
        response: { 200: registryDomainResolveResponseSchema },
      },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store");
      return {
        items: await registryDomains.resolve(request.body.domainIds),
      };
    },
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
    "/selection",
    {
      schema: {
        tags: ["domains"],
        description:
          "按当前筛选条件返回全部匹配域名（跨页选择快照，不含分页/排序参数；只读本地数据与注册局缓存，不访问注册局）。",
        querystring: domainFilterQuerySchema,
        response: { 200: domainSelectionResponseSchema },
      },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store");
      const items = listAllDomains(database, {
        ...request.query,
        sort: "name",
        order: "asc",
        page: 1,
        pageSize: 200,
      });
      const snapshots = registryDomains.getSummaries(items.map((item) => item.name));
      const itemsWithRegistry = items.map((item) => ({
        ...item,
        registryDomain: snapshots.get(item.name.trim().toLowerCase()) ?? null,
      }));
      return { items: itemsWithRegistry, total: itemsWithRegistry.length };
    },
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
        registryDomain: registryDomains.getSnapshot(detail.name),
      };
    },
  );

  typed.post(
    "/selection/resolve",
    {
      schema: {
        tags: ["domains"],
        description:
          "按已存 ID 解析仍存在的域名（当前标签页选择恢复校验；只读本地数据与注册局缓存，不访问注册局）。",
        body: domainSelectionResolveRequestSchema,
        response: { 200: domainSelectionResponseSchema },
      },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store");
      const items = listDomainsByIds(database, request.body.ids);
      const snapshots = registryDomains.getSummaries(items.map((item) => item.name));
      const itemsWithRegistry = items.map((item) => ({
        ...item,
        registryDomain: snapshots.get(item.name.trim().toLowerCase()) ?? null,
      }));
      return { items: itemsWithRegistry, total: itemsWithRegistry.length };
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
