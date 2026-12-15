import {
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
  operationAcceptedSchema,
  operationSchema,
} from "@domain-dashboard/shared";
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
  app.post("/nameservers/plan", async (request) => {
    const parsed = nameserverPlanRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new HttpError(400, "VALIDATION_ERROR", "Invalid plan request.", parsed.error.issues);
    }
    return nameserverPlanSchema.parse(createPlan(database, parsed.data));
  });

  app.post("/nameservers/batches", async (request, reply) => {
    const parsed = nameserverBatchCreateRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new HttpError(
        400,
        "VALIDATION_ERROR",
        "Invalid batch create request.",
        parsed.error.issues,
      );
    }
    const key = idempotencyKey(request.headers["idempotency-key"]);
    const result = createBatchRun(database, parsed.data, key);
    return reply.code(201).send(nameserverBatchActionResponseSchema.parse(result));
  });

  app.get("/nameservers/batches", async (request) => {
    const parsed = nameserverBatchListQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      throw new HttpError(400, "VALIDATION_ERROR", "Invalid batch query.", parsed.error.issues);
    }
    return nameserverBatchListResponseSchema.parse(listBatchRuns(database, parsed.data));
  });

  app.get("/nameservers/batches/:id", async (request) => {
    const id = (request.params as { id: string }).id;
    return nameserverBatchDetailSchema.parse(getBatchRunDetail(database, id));
  });

  app.post("/nameservers/batches/:id/advance", async (request, reply) => {
    const id = (request.params as { id: string }).id;
    const result = advanceBatchRun(database, config, id);
    return reply.code(202).send(nameserverBatchAdvanceSchema.parse(result));
  });

  app.post("/nameservers/batches/:id/resume", async (request) => {
    const id = (request.params as { id: string }).id;
    return nameserverBatchActionResponseSchema.parse(resumeBatchRun(database, id));
  });

  app.post("/nameservers/batches/:id/stop", async (request) => {
    const id = (request.params as { id: string }).id;
    return nameserverBatchActionResponseSchema.parse(stopBatchRun(database, id));
  });

  app.post("/nameservers/preview", async (request, reply) => {
    const parsed = nameserverPreviewRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new HttpError(400, "VALIDATION_ERROR", "Invalid preview request.", parsed.error.issues);
    }
    return reply.code(201).send(createPreview(database, parsed.data));
  });

  app.post("/nameservers/apply", async (request, reply) => {
    const parsed = nameserverApplyRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new HttpError(400, "VALIDATION_ERROR", "Invalid apply request.", parsed.error.issues);
    }
    const key = idempotencyKey(request.headers["idempotency-key"]);
    const result = applyPreview(database, config, {
      previewId: parsed.data.previewId,
      idempotencyKey: key,
    });
    return reply.code(202).send(operationAcceptedSchema.parse(result));
  });

  app.get("/operations/:id", async (request) => {
    const id = (request.params as { id: string }).id;
    return operationSchema.parse(getOperation(database, id));
  });
}
