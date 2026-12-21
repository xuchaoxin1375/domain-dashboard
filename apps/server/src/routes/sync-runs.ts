import {
  idParamSchema,
  syncRunCreateRequestSchema,
  syncRunResponseSchema,
  syncRunSchema,
} from "@domain-dashboard/shared";
import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import type { FastifyInstance } from "fastify";
import type { SyncRunManager } from "../accounts/sync-runs.js";
import { HttpError } from "../http/errors.js";
import { optionalJsonBody } from "../http/schemas.js";

export function registerSyncRunRoutes(app: FastifyInstance, manager: SyncRunManager): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    "/current",
    { schema: { tags: ["sync-runs"], response: { 200: syncRunResponseSchema } } },
    async () => ({ run: manager.current() }),
  );

  typed.get(
    "/:id",
    {
      schema: {
        tags: ["sync-runs"],
        params: idParamSchema,
        response: { 200: syncRunSchema },
      },
    },
    async (request) => {
      const run = manager.get(request.params.id);
      if (!run) throw new HttpError(404, "NOT_FOUND", "Sync run not found.");
      return run;
    },
  );

  typed.post(
    "/",
    {
      schema: {
        tags: ["sync-runs"],
        body: optionalJsonBody(syncRunCreateRequestSchema),
        response: { 202: syncRunSchema },
      },
    },
    async (request, reply) => reply.code(202).send(manager.start(request.body)),
  );

  typed.post(
    "/:id/cancel",
    {
      schema: {
        tags: ["sync-runs"],
        params: idParamSchema,
        response: { 200: syncRunSchema },
      },
    },
    async (request) => manager.cancel(request.params.id),
  );
}
