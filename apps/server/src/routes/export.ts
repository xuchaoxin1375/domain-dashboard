import {
  type DomainSummary,
  exportQuerySchema,
  PROVIDER_AUTO_RENEW_KNOWN,
} from "@domain-dashboard/shared";
import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import type { AppDatabase } from "../db/client.js";
import { listAllDomains, listDomainsByIds } from "../domains/query.js";
import { HttpError } from "../http/errors.js";

const exportSelectedRequestSchema = z.object({
  ids: z.array(z.string().min(1).max(80)).min(1).max(1_000),
});

function csvCell(value: unknown): string {
  const text = String(value ?? "");
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function dateOnly(value: string | null): string {
  return value ? value.slice(0, 10) : "";
}

function stamp(): string {
  const date = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_${pad(
    date.getHours(),
  )}${pad(date.getMinutes())}`;
}

function normalizeIds(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

function csvDocument(rows: DomainSummary[]): string {
  const header = [
    "name",
    "unicode_name",
    "provider",
    "account",
    "account_blocked",
    "stopped",
    "status",
    "status_raw",
    "expires_at",
    "renewal_at",
    "auto_renew",
    "locked",
    "privacy",
    "nameservers",
    "last_synced_at",
  ];
  const lines = [header.map(csvCell).join(",")];
  for (const row of rows) {
    lines.push(
      [
        row.name,
        row.unicodeName ?? "",
        row.provider,
        row.accountLabel,
        row.accountBlocked ? "true" : "false",
        row.stopped ? "true" : "false",
        row.statusNorm,
        row.statusRaw,
        dateOnly(row.expiresAt),
        dateOnly(row.renewalAt),
        PROVIDER_AUTO_RENEW_KNOWN[row.provider as keyof typeof PROVIDER_AUTO_RENEW_KNOWN]
          ? row.autoRenew
            ? "true"
            : "false"
          : "",
        row.locked ? "true" : "false",
        row.privacy ? "true" : "false",
        row.nameservers.map((ns) => ns.host).join("; "),
        row.lastSyncedAt,
      ]
        .map(csvCell)
        .join(","),
    );
  }
  return `\uFEFF${lines.join("\n")}\n`;
}

function sendCsv(reply: FastifyReply, rows: DomainSummary[]): FastifyReply {
  const filename = `domain-dashboard_domains_${stamp()}.csv`;
  return reply
    .header("content-type", "text/csv; charset=utf-8")
    .header("content-disposition", `attachment; filename="${filename}"`)
    .send(csvDocument(rows));
}

export function registerExportRoutes(app: FastifyInstance, database: AppDatabase): void {
  app.get("/domains.csv", async (request, reply) => {
    const query = exportQuerySchema.parse(request.query);
    let rows: DomainSummary[];
    if (query.scope === "selected") {
      const ids = normalizeIds((query.ids ?? "").split(","));
      if (ids.length === 0) {
        throw new HttpError(400, "VALIDATION_ERROR", "ids is required when scope=selected.");
      }
      // Selected export is defined by the explicit ID list; never intersect it
      // with the list page's current search or filters.
      rows = listDomainsByIds(database, ids);
    } else {
      rows = listAllDomains(database, {
        ...query,
        page: 1,
        pageSize: 200,
      });
    }
    return sendCsv(reply, rows);
  });

  // POST keeps large selections (up to 500 IDs) out of the request line; a GET
  // with that many UUIDs exceeds Node's default header size limit.
  app.post("/domains.csv", async (request, reply) => {
    const input = exportSelectedRequestSchema.parse(request.body);
    const ids = normalizeIds(input.ids);
    if (ids.length === 0) {
      throw new HttpError(400, "VALIDATION_ERROR", "ids is required when scope=selected.");
    }
    return sendCsv(reply, listDomainsByIds(database, ids));
  });
}
