import {
  MAX_NAMESERVER_BATCH,
  MAX_NAMESERVER_SELECTION,
  type Meta,
  metaSchema,
  NORMALIZED_STATUSES,
  PROVIDER_AVAILABILITY,
  PROVIDER_LABELS,
  PROVIDERS,
  STATUS_LABELS,
  UNAVAILABLE_CAPABILITIES,
} from "@domain-dashboard/shared";
import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import type { FastifyInstance } from "fastify";
import type { AppConfig } from "../config.js";
import type { AppDatabase } from "../db/client.js";
import { providerCapabilities } from "../providers/index.js";

export const APP_VERSION = "0.2.1";

export function registerMetaRoutes(
  app: FastifyInstance,
  _database: AppDatabase,
  config: AppConfig,
): void {
  app.withTypeProvider<ZodTypeProvider>().get(
    "/",
    { schema: { tags: ["system"], response: { 200: metaSchema } } },
    async (): Promise<Meta> => ({
      version: APP_VERSION,
      mockMode: config.mockEnabled,
      maxNameserverBatch: MAX_NAMESERVER_BATCH,
      maxNameserverSelection: MAX_NAMESERVER_SELECTION,
      providers: PROVIDERS.map((id) => ({
        id,
        label: PROVIDER_LABELS[id],
        available: PROVIDER_AVAILABILITY[id].available,
        reason: PROVIDER_AVAILABILITY[id].reason,
        capabilities: PROVIDER_AVAILABILITY[id].available
          ? providerCapabilities(id)
          : UNAVAILABLE_CAPABILITIES,
      })),
      statuses: NORMALIZED_STATUSES.map((id) => ({ id, label: STATUS_LABELS[id] })),
    }),
  );
}
