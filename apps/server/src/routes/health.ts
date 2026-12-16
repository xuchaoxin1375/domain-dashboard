import { healthSchema } from "@domain-dashboard/shared";
import type { FastifyInstance } from "fastify";
import type { AppDatabase } from "../db/client.js";

export function registerHealthRoutes(
  app: FastifyInstance,
  database: AppDatabase,
  startedAt: number,
): void {
  app.get("/", async () => {
    database.sqlite.prepare("SELECT 1").get();
    return healthSchema.parse({
      status: "ok",
      service: "domain-dashboard",
      version: "0.2.1",
      database: "ok",
      uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
    });
  });
}
