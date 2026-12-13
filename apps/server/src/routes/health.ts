import type { FastifyInstance } from "fastify";
import { APP_VERSION } from "../config.js";
import type { AppDatabase } from "../db/client.js";

export function registerHealthRoutes(
  app: FastifyInstance,
  database: AppDatabase,
  startedAt: number,
): void {
  app.get("/", async (_request, reply) => {
    database.sqlite.prepare("SELECT 1").get();
    return reply.code(200).send({
      status: "ok",
      version: APP_VERSION,
      uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
      database: {
        open: true,
        journalMode: database.sqlite.pragma("journal_mode", { simple: true }) as string,
      },
      scheduler: {
        status: "idle",
        jobs: 0,
      },
      providers: {
        mock: true,
        real: false,
      },
    });
  });
}
