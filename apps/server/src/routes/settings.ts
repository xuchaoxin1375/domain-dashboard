import {
  accountDirectoryValidationRequestSchema,
  accountDirectoryValidationSchema,
  type Settings,
  settingsSchema,
  settingsUpdateSchema,
} from "@domain-dashboard/shared";
import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import type { FastifyInstance } from "fastify";
import type { AppConfig } from "../config.js";
import type { AppDatabase } from "../db/client.js";
import { checkAccountsDirectory, requireReadableAccountsDirectory } from "../settings/directory.js";
import { readSettings, updateSettings } from "../settings/service.js";

export function registerSettingsRoutes(
  app: FastifyInstance,
  database: AppDatabase,
  config: AppConfig,
): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    "/",
    { schema: { tags: ["settings"], response: { 200: settingsSchema } } },
    async (): Promise<Settings> => readSettings(database, config.accountsDirectory),
  );

  typed.post(
    "/accounts-directory/validate",
    {
      schema: {
        tags: ["settings"],
        body: accountDirectoryValidationRequestSchema,
        response: { 200: accountDirectoryValidationSchema },
      },
    },
    async (request) => checkAccountsDirectory(request.body.directory),
  );

  typed.patch(
    "/",
    {
      schema: {
        tags: ["settings"],
        body: settingsUpdateSchema,
        response: { 200: settingsSchema },
      },
    },
    async (request): Promise<Settings> => {
      if (request.body.accounts?.directory !== undefined) {
        requireReadableAccountsDirectory(request.body.accounts.directory);
      }
      return updateSettings(database, request.body, config.accountsDirectory);
    },
  );
}
