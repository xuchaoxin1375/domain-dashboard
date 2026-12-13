import type { AccountSummary } from "@domain-dashboard/shared";
import type { FastifyInstance } from "fastify";
import type { AppDatabase } from "../db/client.js";
import { providerAccounts } from "../db/schema.js";
import { countDomainsByAccount } from "../domains/query.js";

function isoOrNull(value: Date | number | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

export function registerAccountRoutes(app: FastifyInstance, database: AppDatabase): void {
  app.get("/", async () => {
    const rows = database.db
      .select()
      .from(providerAccounts)
      .orderBy(providerAccounts.providerId, providerAccounts.label)
      .all();
    const counts = countDomainsByAccount(database);
    const accounts: AccountSummary[] = rows.map((row) => ({
      id: row.id,
      provider: row.providerId as AccountSummary["provider"],
      label: row.label,
      mode: row.mode as AccountSummary["mode"],
      status: row.status as AccountSummary["status"],
      lastCheckedAt: isoOrNull(row.lastCheckedAt),
      lastListSyncAt: isoOrNull(row.lastListSyncAt),
      lastDetailSyncAt: isoOrNull(row.lastDetailSyncAt),
      domainCount: counts.get(row.id) ?? 0,
    }));
    return accounts;
  });
}
