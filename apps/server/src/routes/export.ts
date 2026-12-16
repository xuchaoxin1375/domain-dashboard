import { exportQuerySchema } from "@domain-dashboard/shared";
import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import type { AppDatabase } from "../db/client.js";
import {
  type DomainExportRecord,
  listAllDomainsForExport,
  listDomainsByIdsForExport,
} from "../domains/query.js";
import {
  type DomainExportFormat,
  domainExportFilename,
  renderDomainExportCsv,
  renderDomainExportXlsx,
} from "../export/domain-export.js";
import { HttpError } from "../http/errors.js";

const exportSelectedRequestSchema = z.object({
  ids: z.array(z.string().min(1).max(80)).min(1).max(1_000),
});

const XLSX_CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function normalizeIds(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

function rowsForQuery(database: AppDatabase, rawQuery: unknown): DomainExportRecord[] {
  const query = exportQuerySchema.parse(rawQuery);
  if (query.scope === "selected") {
    const ids = normalizeIds((query.ids ?? "").split(","));
    if (ids.length === 0) {
      throw new HttpError(400, "VALIDATION_ERROR", "ids is required when scope=selected.");
    }
    // Selected export is defined by the explicit ID list; never intersect it
    // with the list page's current search or filters.
    return listDomainsByIdsForExport(database, ids);
  }
  return listAllDomainsForExport(database, {
    ...query,
    page: 1,
    pageSize: 200,
  });
}

function rowsForSelection(database: AppDatabase, rawBody: unknown): DomainExportRecord[] {
  const input = exportSelectedRequestSchema.parse(rawBody);
  const ids = normalizeIds(input.ids);
  if (ids.length === 0) {
    throw new HttpError(400, "VALIDATION_ERROR", "ids is required when scope=selected.");
  }
  return listDomainsByIdsForExport(database, ids);
}

function sendExport(
  reply: FastifyReply,
  format: DomainExportFormat,
  rows: DomainExportRecord[],
): FastifyReply {
  const exportedAt = new Date();
  const filename = domainExportFilename(format, exportedAt);
  const options = { exportedAt };
  if (format === "xlsx") {
    return reply
      .header("content-type", XLSX_CONTENT_TYPE)
      .header("content-disposition", `attachment; filename="${filename}"`)
      .send(renderDomainExportXlsx(rows, options));
  }
  return reply
    .header("content-type", "text/csv; charset=utf-8")
    .header("content-disposition", `attachment; filename="${filename}"`)
    .send(renderDomainExportCsv(rows, options));
}

export function registerExportRoutes(app: FastifyInstance, database: AppDatabase): void {
  app.get("/domains.csv", async (request, reply) =>
    sendExport(reply, "csv", rowsForQuery(database, request.query)),
  );

  // POST keeps large selections (up to 500 IDs) out of the request line; a GET
  // with that many UUIDs exceeds Node's default header size limit.
  app.post("/domains.csv", async (request, reply) =>
    sendExport(reply, "csv", rowsForSelection(database, request.body)),
  );

  app.get("/domains.xlsx", async (request, reply) =>
    sendExport(reply, "xlsx", rowsForQuery(database, request.query)),
  );

  app.post("/domains.xlsx", async (request, reply) =>
    sendExport(reply, "xlsx", rowsForSelection(database, request.body)),
  );
}
