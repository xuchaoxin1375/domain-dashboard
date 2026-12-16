import {
  accountDirectoryValidationRequestSchema,
  type Settings,
  settingsUpdateSchema,
} from "@domain-dashboard/shared";
import type { FastifyInstance } from "fastify";
import type { AppConfig } from "../config.js";
import type { AppDatabase } from "../db/client.js";
import { HttpError } from "../http/errors.js";
import { checkAccountsDirectory, requireReadableAccountsDirectory } from "../settings/directory.js";
import { readSettings, updateSettings } from "../settings/service.js";

export function registerSettingsRoutes(
  app: FastifyInstance,
  database: AppDatabase,
  config: AppConfig,
): void {
  app.get("/", async (): Promise<Settings> => readSettings(database, config.accountsDirectory));

  app.post("/accounts-directory/validate", async (request) => {
    const parsed = accountDirectoryValidationRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new HttpError(400, "VALIDATION_ERROR", "Invalid directory.", parsed.error.issues);
    }
    return checkAccountsDirectory(parsed.data.directory);
  });

  app.patch("/", async (request): Promise<Settings> => {
    const parsed = settingsUpdateSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new HttpError(400, "VALIDATION_ERROR", "Invalid settings.", parsed.error.issues);
    }
    if (parsed.data.accounts?.directory !== undefined) {
      requireReadableAccountsDirectory(parsed.data.accounts.directory);
    }
    return updateSettings(database, parsed.data, config.accountsDirectory);
  });
}
