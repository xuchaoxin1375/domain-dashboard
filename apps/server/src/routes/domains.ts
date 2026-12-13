import { domainListQuerySchema, domainListResponseSchema } from "@domain-dashboard/shared";
import type { FastifyInstance } from "fastify";
import type { AppDatabase } from "../db/client.js";
import { getDomainDetail, listDomains } from "../domains/query.js";
import { HttpError } from "../http/errors.js";

export function registerDomainRoutes(app: FastifyInstance, database: AppDatabase): void {
  app.get("/", async (request) => {
    const query = domainListQuerySchema.parse(request.query);
    const result = listDomains(database, query);
    return domainListResponseSchema.parse({
      items: result.items,
      page: query.page,
      pageSize: query.pageSize,
      total: result.total,
    });
  });

  app.get("/:id", async (request) => {
    const id = (request.params as { id: string }).id;
    const detail = getDomainDetail(database, id);
    if (!detail) throw new HttpError(404, "NOT_FOUND", "Domain not found.");
    return detail;
  });
}
