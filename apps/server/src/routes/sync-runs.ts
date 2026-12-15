import { syncRunCreateRequestSchema } from "@domain-dashboard/shared";
import type { FastifyInstance } from "fastify";
import type { SyncRunManager } from "../accounts/sync-runs.js";
import { HttpError } from "../http/errors.js";

export function registerSyncRunRoutes(app: FastifyInstance, manager: SyncRunManager): void {
  app.get("/current", async () => ({ run: manager.current() }));

  app.get("/:id", async (request) => {
    const run = manager.get((request.params as { id: string }).id);
    if (!run) throw new HttpError(404, "NOT_FOUND", "Sync run not found.");
    return run;
  });

  app.post("/", async (request, reply) => {
    const parsed = syncRunCreateRequestSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      throw new HttpError(
        400,
        "VALIDATION_ERROR",
        "Invalid sync run request.",
        parsed.error.issues,
      );
    }
    return reply.code(202).send(manager.start(parsed.data));
  });

  app.post("/:id/cancel", async (request) => manager.cancel((request.params as { id: string }).id));
}
