import fs from "node:fs";
import { type Settings, settingsUpdateSchema } from "@domain-dashboard/shared";
import type { FastifyInstance } from "fastify";
import type { AppConfig } from "../config.js";
import type { AppDatabase } from "../db/client.js";
import { HttpError } from "../http/errors.js";
import { normalizeAccountsDirectory, readSettings, updateSettings } from "../settings/service.js";

export function registerSettingsRoutes(
  app: FastifyInstance,
  database: AppDatabase,
  config: AppConfig,
): void {
  app.get("/", async (): Promise<Settings> => readSettings(database, config.accountsDirectory));

  app.patch("/", async (request): Promise<Settings> => {
    const parsed = settingsUpdateSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new HttpError(400, "VALIDATION_ERROR", "Invalid settings.", parsed.error.issues);
    }
    if (parsed.data.accounts?.directory !== undefined) {
      const directory = normalizeAccountsDirectory(parsed.data.accounts.directory);
      let valid = false;
      try {
        valid = fs.statSync(directory).isDirectory();
      } catch {
        valid = false;
      }
      if (!valid) {
        throw new HttpError(404, "CONFIG_NOT_FOUND", `账号配置目录不存在：${directory}`);
      }
    }
    return updateSettings(database, parsed.data, config.accountsDirectory);
  });
}
