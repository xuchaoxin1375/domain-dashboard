import { exportQuerySchema, PROVIDER_AUTO_RENEW_KNOWN } from "@domain-dashboard/shared";
import type { FastifyInstance } from "fastify";
import type { AppDatabase } from "../db/client.js";
import { listAllDomains } from "../domains/query.js";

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

export function registerExportRoutes(app: FastifyInstance, database: AppDatabase): void {
  app.get("/domains.csv", async (request, reply) => {
    const query = exportQuerySchema.parse(request.query);
    let rows = listAllDomains(database, {
      ...query,
      page: 1,
      pageSize: 200,
    });
    if (query.scope === "selected") {
      const ids = new Set(
        (query.ids ?? "")
          .split(",")
          .map((id) => id.trim())
          .filter(Boolean),
      );
      rows = rows.filter((row) => ids.has(row.id));
    }

    const header = [
      "name",
      "unicode_name",
      "provider",
      "account",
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
    const filename = `domain-dashboard_domains_${stamp()}.csv`;
    reply
      .header("content-type", "text/csv; charset=utf-8")
      .header("content-disposition", `attachment; filename="${filename}"`)
      .send(`\uFEFF${lines.join("\n")}\n`);
  });
}
