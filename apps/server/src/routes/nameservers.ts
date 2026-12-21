import {
  idParamSchema,
  nameserverApplyRequestSchema,
  nameserverBatchActionResponseSchema,
  nameserverBatchAdvanceSchema,
  nameserverBatchCreateRequestSchema,
  nameserverBatchDetailSchema,
  nameserverBatchListQuerySchema,
  nameserverBatchListResponseSchema,
  nameserverPlanRequestSchema,
  nameserverPlanSchema,
  nameserverPreviewRequestSchema,
  nameserverPreviewSchema,
  operationAcceptedSchema,
  operationSchema,
} from "@domain-dashboard/shared";
import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import type { FastifyInstance } from "fastify";
import type { AppConfig } from "../config.js";
import type { AppDatabase } from "../db/client.js";
import { HttpError } from "../http/errors.js";
import {
  advanceBatchRun,
  createBatchRun,
  getBatchRunDetail,
  listBatchRuns,
  resumeBatchRun,
  stopBatchRun,
} from "../nameservers/batches.js";
import { applyPreview, createPlan, createPreview, getOperation } from "../nameservers/service.js";

function idempotencyKey(value: string | string[] | undefined): string {
  if (typeof value !== "string" || value.trim().length < 8 || value.length > 120) {
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      "Idempotency-Key header is required and must be 8-120 characters.",
    );
  }
  return value.trim();
}

export function registerNameserverRoutes(
  app: FastifyInstance,
  database: AppDatabase,
  config: AppConfig,
): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.post(
    "/nameservers/plan",
    {
      schema: {
        tags: ["nameservers"],
        body: nameserverPlanRequestSchema,
        response: { 200: nameserverPlanSchema },
      },
    },
    async (request) => createPlan(database, request.body),
  );

  typed.post(
    "/nameservers/batches",
    {
      schema: {
        tags: ["nameservers"],
        body: nameserverBatchCreateRequestSchema,
        response: { 201: nameserverBatchActionResponseSchema },
      },
    },
    async (request, reply) => {
      const key = idempotencyKey(request.headers["idempotency-key"]);
      return reply.code(201).send(createBatchRun(database, request.body, key));
    },
  );

  typed.get(
    "/nameservers/batches",
    {
      schema: {
        tags: ["nameservers"],
        querystring: nameserverBatchListQuerySchema,
        response: { 200: nameserverBatchListResponseSchema },
      },
    },
    async (request) => listBatchRuns(database, request.query),
  );

  typed.get(
    "/nameservers/batches/:id",
    {
      schema: {
        tags: ["nameservers"],
        params: idParamSchema,
        response: { 200: nameserverBatchDetailSchema },
      },
    },
    async (request) => getBatchRunDetail(database, request.params.id),
  );

  typed.post(
    "/nameservers/batches/:id/advance",
    {
      schema: {
        tags: ["nameservers"],
        params: idParamSchema,
        response: { 202: nameserverBatchAdvanceSchema },
      },
    },
    async (request, reply) =>
      reply.code(202).send(advanceBatchRun(database, config, request.params.id)),
  );

  typed.post(
    "/nameservers/batches/:id/resume",
    {
      schema: {
        tags: ["nameservers"],
        params: idParamSchema,
        response: { 200: nameserverBatchActionResponseSchema },
      },
    },
    async (request) => resumeBatchRun(database, request.params.id),
  );

  typed.post(
    "/nameservers/batches/:id/stop",
    {
      schema: {
        tags: ["nameservers"],
        params: idParamSchema,
        response: { 200: nameserverBatchActionResponseSchema },
      },
    },
    async (request) => stopBatchRun(database, request.params.id),
  );

  typed.post(
    "/nameservers/preview",
    {
      schema: {
        tags: ["nameservers"],
        body: nameserverPreviewRequestSchema,
        response: { 201: nameserverPreviewSchema },
      },
    },
    async (request, reply) => reply.code(201).send(createPreview(database, request.body)),
  );

  typed.post(
    "/nameservers/apply",
    {
      schema: {
        tags: ["nameservers"],
        body: nameserverApplyRequestSchema,
        response: { 202: operationAcceptedSchema },
      },
    },
    async (request, reply) => {
      const key = idempotencyKey(request.headers["idempotency-key"]);
      const result = applyPreview(database, config, {
        previewId: request.body.previewId,
        idempotencyKey: key,
      });
      return reply.code(202).send(result);
    },
  );

  typed.get(
    "/operations/:id",
    {
      schema: {
        tags: ["nameservers"],
        params: idParamSchema,
        response: { 200: operationSchema },
      },
    },
    async (request) => getOperation(database, request.params.id),
  );
}
