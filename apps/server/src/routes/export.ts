import {
  type AccountSummary,
  accountColumnFilterStateFromQueryInput,
  accountExportQuerySchema,
  accountFilterStateFromQueryInput,
  exportQuerySchema,
  exportSelectedRequestSchema,
  filterAccounts,
  sortAccounts,
} from "@domain-dashboard/shared";
import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import type { FastifyInstance, FastifyReply } from "fastify";
import { prefillMissingProfilesFromConfig } from "../accounts/profile-prefill.js";
import { listAccountSummaries } from "../accounts/repository.js";
import type { AppConfig } from "../config.js";
import type { AppDatabase } from "../db/client.js";
import {
  type DomainExportRecord,
  listAllDomainsForExport,
  listDomainsByIdsForExport,
} from "../domains/query.js";
import {
  type AccountExportFormat,
  accountExportFilename,
  renderAccountExportCsv,
  renderAccountExportXlsx,
} from "../export/account-export.js";
import {
  type DomainExportFormat,
  domainExportFilename,
  renderDomainExportCsv,
  renderDomainExportXlsx,
} from "../export/domain-export.js";
import { HttpError } from "../http/errors.js";
import { readSkipFreshMinutes } from "../settings/service.js";

const XLSX_CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function normalizeIds(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

function rowsForQuery(
  database: AppDatabase,
  config: AppConfig,
  query: ReturnType<typeof exportQuerySchema.parse>,
) {
  prefillMissingProfilesFromConfig(database, config.accountsDirectory);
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

function rowsForSelection(
  database: AppDatabase,
  config: AppConfig,
  input: { ids: string[] },
): DomainExportRecord[] {
  prefillMissingProfilesFromConfig(database, config.accountsDirectory);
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
      .header("cache-control", "no-store")
      .header("content-type", XLSX_CONTENT_TYPE)
      .header("content-disposition", `attachment; filename="${filename}"`)
      .send(renderDomainExportXlsx(rows, options));
  }
  return reply
    .header("cache-control", "no-store")
    .header("content-type", "text/csv; charset=utf-8")
    .header("content-disposition", `attachment; filename="${filename}"`)
    .send(renderDomainExportCsv(rows, options));
}

function accountsForQuery(
  database: AppDatabase,
  config: AppConfig,
  query: ReturnType<typeof accountExportQuerySchema.parse>,
): AccountSummary[] {
  prefillMissingProfilesFromConfig(database, config.accountsDirectory);
  const accounts = listAccountSummaries(database);
  const skipFreshMinutes = readSkipFreshMinutes(database);
  const filter = accountFilterStateFromQueryInput({
    match: query.match,
    condition: query.condition,
  });
  const columnFilters = accountColumnFilterStateFromQueryInput({
    accountId: query.accountId,
    provider: query.provider,
    status: query.status,
    sync: query.sync,
  });
  const filtered = filterAccounts(
    accounts,
    { q: query.q ?? "", filter, columnFilters },
    skipFreshMinutes,
  );
  return sortAccounts(
    filtered,
    query.sort === "" ? "provider" : query.sort,
    query.order === "" ? "asc" : query.order,
  );
}

function sendAccountExport(
  reply: FastifyReply,
  format: AccountExportFormat,
  accounts: AccountSummary[],
): FastifyReply {
  const exportedAt = new Date();
  const filename = accountExportFilename(format, exportedAt);
  const options = { exportedAt };
  if (format === "xlsx") {
    return reply
      .header("cache-control", "no-store")
      .header("content-type", XLSX_CONTENT_TYPE)
      .header("content-disposition", `attachment; filename="${filename}"`)
      .send(renderAccountExportXlsx(accounts, options));
  }
  return reply
    .header("cache-control", "no-store")
    .header("content-type", "text/csv; charset=utf-8")
    .header("content-disposition", `attachment; filename="${filename}"`)
    .send(renderAccountExportCsv(accounts, options));
}

export function registerExportRoutes(
  app: FastifyInstance,
  database: AppDatabase,
  config: AppConfig,
): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    "/accounts.csv",
    {
      schema: {
        tags: ["export"],
        description:
          "按当前账号筛选/排序条件导出账号清单 CSV（text/csv; charset=utf-8，带 UTF-8 BOM）。",
        querystring: accountExportQuerySchema,
      },
    },
    async (request, reply) =>
      sendAccountExport(reply, "csv", accountsForQuery(database, config, request.query)),
  );

  typed.get(
    "/accounts.xlsx",
    {
      schema: {
        tags: ["export"],
        description: "按当前账号筛选/排序条件导出账号清单 XLSX 工作簿（二进制响应）。",
        querystring: accountExportQuerySchema,
      },
    },
    async (request, reply) =>
      sendAccountExport(reply, "xlsx", accountsForQuery(database, config, request.query)),
  );

  typed.get(
    "/domains.csv",
    {
      schema: {
        tags: ["export"],
        description: "按筛选条件导出域名 CSV（text/csv; charset=utf-8，带 UTF-8 BOM）。",
        querystring: exportQuerySchema,
      },
    },
    async (request, reply) =>
      sendExport(reply, "csv", rowsForQuery(database, config, request.query)),
  );

  // POST keeps large selections out of the request line; a GET with hundreds of
  // UUIDs exceeds Node's default header size limit. There is no artificial ID
  // count cap; the app's 1 MiB JSON bodyLimit is the technical boundary.
  typed.post(
    "/domains.csv",
    {
      schema: {
        tags: ["export"],
        description: "按显式域名 ID 列表导出 CSV（text/csv; charset=utf-8，带 UTF-8 BOM）。",
        body: exportSelectedRequestSchema,
      },
    },
    async (request, reply) =>
      sendExport(reply, "csv", rowsForSelection(database, config, request.body)),
  );

  typed.get(
    "/domains.xlsx",
    {
      schema: {
        tags: ["export"],
        description: "按筛选条件导出域名 XLSX 工作簿（二进制响应）。",
        querystring: exportQuerySchema,
      },
    },
    async (request, reply) =>
      sendExport(reply, "xlsx", rowsForQuery(database, config, request.query)),
  );

  typed.post(
    "/domains.xlsx",
    {
      schema: {
        tags: ["export"],
        description: "按显式域名 ID 列表导出 XLSX 工作簿（二进制响应）。",
        body: exportSelectedRequestSchema,
      },
    },
    async (request, reply) =>
      sendExport(reply, "xlsx", rowsForSelection(database, config, request.body)),
  );
}
