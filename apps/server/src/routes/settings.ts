import { type Settings, settingsUpdateSchema } from "@domain-dashboard/shared";
import type { FastifyInstance } from "fastify";
import type { AppDatabase } from "../db/client.js";
import { HttpError } from "../http/errors.js";
import { readSettings, updateSettings } from "../settings/service.js";

export function registerSettingsRoutes(app: FastifyInstance, database: AppDatabase): void {
  app.get("/", async (): Promise<Settings> => readSettings(database));

  app.patch("/", async (request): Promise<Settings> => {
    const parsed = settingsUpdateSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new HttpError(400, "VALIDATION_ERROR", "Invalid settings.", parsed.error.issues);
    }
    return updateSettings(database, parsed.data);
  });
}
