import {
  nameserverApplyRequestSchema,
  nameserverPreviewRequestSchema,
  operationAcceptedSchema,
  operationSchema,
} from "@domain-dashboard/shared";
import type { FastifyInstance } from "fastify";
import type { AppConfig } from "../config.js";
import type { AppDatabase } from "../db/client.js";
import { HttpError } from "../http/errors.js";
import { applyPreview, createPreview, getOperation } from "../nameservers/service.js";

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
