import {
  domainWhoisLookupRequestSchema,
  idParamSchema,
  isNameserversKnown,
  whoisHistoryClearAllRequestSchema,
  whoisHistoryDeleteBatchRequestSchema,
  whoisHistoryDeleteResponseSchema,
  whoisHistoryListQuerySchema,
  whoisHistoryListResponseSchema,
  whoisJobCreateRequestSchema,
  whoisJobResponseSchema,
  whoisJobSchema,
  whoisLookupRequestSchema,
  whoisLookupResultSchema,
} from "@domain-dashboard/shared";
import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type { AppDatabase } from "../db/client.js";
import { domains } from "../db/schema.js";
import type { RegistryNameserverService } from "../domains/registry-nameservers.js";
import { HttpError } from "../http/errors.js";
import { optionalJsonBody } from "../http/schemas.js";
import { whoisCsvFilename, whoisJobCsv } from "../whois/csv.js";
import type { WhoisHistoryStore } from "../whois/history.js";
import type { WhoisJobManager } from "../whois/jobs.js";
import type { WhoisService } from "../whois/lookup.js";

type WhoisRouteService = Pick<WhoisService, "lookup">;

function parseDomainFlags(value: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(value) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export function registerWhoisRoutes(
  app: FastifyInstance,
  database: AppDatabase,
  whoisService: WhoisRouteService,
  whoisJobs: WhoisJobManager,
  whoisHistory: WhoisHistoryStore,
  registryNameservers?: RegistryNameserverService,
): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.post(
    "/whois/lookup",
    {
      schema: {
        tags: ["whois"],
        body: whoisLookupRequestSchema,
        response: { 200: whoisLookupResultSchema },
      },
    },
    async (request) =>
      whoisService.lookup(request.body.domain, {
        forceRefresh: request.body.refresh === true,
      }),
  );

  typed.post(
    "/domains/:id/whois",
    {
      schema: {
        tags: ["whois"],
        params: idParamSchema,
        body: optionalJsonBody(domainWhoisLookupRequestSchema),
        response: { 200: whoisLookupResultSchema },
      },
    },
    async (request) => {
      const row = database.db
        .select({ name: domains.name, flagsJson: domains.flagsJson })
        .from(domains)
        .where(eq(domains.id, request.params.id))
        .get();
      if (!row) throw new HttpError(404, "NOT_FOUND", "Domain not found.");
      const result = await whoisService.lookup(row.name, {
        forceRefresh: request.body.refresh === true,
      });
      if (!isNameserversKnown(parseDomainFlags(row.flagsJson))) {
        try {
          registryNameservers?.rememberLookup(row.name, result);
        } catch (error) {
          request.log.warn({ err: error }, "Failed to update registry nameserver cache");
        }
      }
      return result;
    },
  );

  typed.post(
    "/whois/jobs",
    {
      schema: {
        tags: ["whois"],
        body: whoisJobCreateRequestSchema,
        response: { 202: whoisJobSchema },
      },
    },
    async (request, reply) => reply.code(202).send(whoisJobs.createJob(request.body.domains)),
  );

  typed.get(
    "/whois/jobs/current",
    { schema: { tags: ["whois"], response: { 200: whoisJobResponseSchema } } },
    async () => ({ job: whoisJobs.current() }),
  );

  typed.get(
    "/whois/jobs/:id",
    {
      schema: {
        tags: ["whois"],
        params: idParamSchema,
        response: { 200: whoisJobSchema },
      },
    },
    async (request) => {
      const job = whoisJobs.get(request.params.id);
      if (!job) throw new HttpError(404, "NOT_FOUND", "WHOIS job not found.");
      return job;
    },
  );

  typed.post(
    "/whois/jobs/:id/retry",
    {
      schema: {
        tags: ["whois"],
        params: idParamSchema,
        response: { 202: whoisJobSchema },
      },
    },
    async (request, reply) => reply.code(202).send(whoisJobs.retry(request.params.id)),
  );

  typed.get(
    "/whois/jobs/:id/export.csv",
    {
      schema: {
        tags: ["whois"],
        description: "导出已完成 WHOIS 批量任务 CSV（text/csv; charset=utf-8，带 UTF-8 BOM）。",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const job = whoisJobs.get(request.params.id);
      if (!job) throw new HttpError(404, "NOT_FOUND", "WHOIS job not found.");
      if (job.status === "running") {
        throw new HttpError(409, "WHOIS_JOB_RUNNING", "任务仍在运行，完成后才能导出 CSV。");
      }
      return sendWhoisCsv(reply, job);
    },
  );

  typed.get(
    "/whois/history",
    {
      schema: {
        tags: ["whois"],
        querystring: whoisHistoryListQuerySchema,
        response: { 200: whoisHistoryListResponseSchema },
      },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store");
      return whoisHistory.list(request.query);
    },
  );

  typed.get(
    "/whois/history/:id",
    {
      schema: {
        tags: ["whois"],
        params: idParamSchema,
        response: { 200: whoisJobSchema },
      },
    },
    async (request, reply) => {
      const job = whoisHistory.get(request.params.id);
      if (!job) throw new HttpError(404, "NOT_FOUND", "历史记录不存在或已删除。");
      reply.header("cache-control", "no-store");
      return job;
    },
  );

  typed.delete(
    "/whois/history/:id",
    {
      schema: {
        tags: ["whois"],
        params: idParamSchema,
        response: { 200: whoisHistoryDeleteResponseSchema },
      },
    },
    async (request) => ({ deleted: whoisHistory.delete(request.params.id) }),
  );

  typed.post(
    "/whois/history/delete-batch",
    {
      schema: {
        tags: ["whois"],
        body: whoisHistoryDeleteBatchRequestSchema,
        response: { 200: whoisHistoryDeleteResponseSchema },
      },
    },
    async (request) => ({ deleted: whoisHistory.deleteBatch(request.body.ids) }),
  );

  typed.post(
    "/whois/history/clear-all",
    {
      schema: {
        tags: ["whois"],
        body: optionalJsonBody(whoisHistoryClearAllRequestSchema),
        response: { 200: whoisHistoryDeleteResponseSchema },
      },
    },
    async () => ({ deleted: whoisHistory.clearAll() }),
  );

  typed.get(
    "/whois/history/:id/export.csv",
    {
      schema: {
        tags: ["whois"],
        description: "导出 WHOIS 历史任务 CSV（text/csv; charset=utf-8，带 UTF-8 BOM）。",
        params: idParamSchema,
      },
    },
    async (request, reply) => {
      const job = whoisHistory.get(request.params.id);
      if (!job) throw new HttpError(404, "NOT_FOUND", "历史记录不存在或已删除。");
      if (job.status === "running") {
        throw new HttpError(409, "WHOIS_JOB_RUNNING", "任务仍在运行，完成后才能导出 CSV。");
      }
      return sendWhoisCsv(reply, job);
    },
  );
}

function sendWhoisCsv(
  reply: {
    header(name: string, value: string): typeof reply;
    send(payload: string): typeof reply;
  },
  job: Parameters<typeof whoisJobCsv>[0],
) {
  const filename = whoisCsvFilename();
  return reply
    .header("content-type", "text/csv; charset=utf-8")
    .header("content-disposition", `attachment; filename="${filename}"`)
    .send(whoisJobCsv(job));
}
