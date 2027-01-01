import {
  type AccountStatus,
  type AccountSummary,
  MOCK_CAPABILITIES,
  type ProviderCapabilities,
  type ProviderId,
} from "@domain-dashboard/shared";
import { asc, eq } from "drizzle-orm";
import type { AppDatabase } from "../db/client.js";
import { providerAccounts } from "../db/schema.js";
import { countDomainsByAccount } from "../domains/query.js";
import { HttpError } from "../http/errors.js";
import {
  type Credentials,
  credentialsCompleteFor,
  decryptCredentials,
} from "../security/credentials.js";
import { profileFromColumns, profileSourcesFromColumns } from "./profile.js";

export type AccountRow = typeof providerAccounts.$inferSelect;

function parseCapabilities(value: string): ProviderCapabilities {
  try {
    const parsed = JSON.parse(value) as Partial<ProviderCapabilities>;
    return { ...MOCK_CAPABILITIES, ...parsed };
  } catch {
    return MOCK_CAPABILITIES;
  }
}

export function parseDomainInventoryJson(value: string): string[] {
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string" && item.trim() !== "")
      : [];
  } catch {
    return [];
  }
}

export function accountDomainInventory(row: AccountRow): string[] {
  return parseDomainInventoryJson(row.domainInventoryJson);
}

export function getAccountRow(database: AppDatabase, id: string): AccountRow | null {
  return (
    database.db.select().from(providerAccounts).where(eq(providerAccounts.id, id)).get() ?? null
  );
}

export function listAccountRows(database: AppDatabase): AccountRow[] {
  return database.db
    .select()
    .from(providerAccounts)
    .orderBy(asc(providerAccounts.providerId), asc(providerAccounts.label))
    .all();
}

export function toAccountSummary(row: AccountRow, domainCount: number): AccountSummary {
  return {
    id: row.id,
    provider: row.providerId as ProviderId,
    kind: row.kind as AccountSummary["kind"],
    label: row.label,
    profile: profileFromColumns(row),
    profileSources: profileSourcesFromColumns(row),
    status: row.status as AccountStatus,
    capabilities: parseCapabilities(row.capabilitiesJson),
    domainCount,
    domainInventory: parseDomainInventoryJson(row.domainInventoryJson),
    syncPaused: row.syncPaused,
    lastErrorCode: row.lastErrorCode ?? null,
    lastErrorMessage: row.lastErrorMessage ?? null,
    lastErrorAt: row.lastErrorAt ? row.lastErrorAt.toISOString() : null,
    lastCheckedAt: row.lastCheckedAt ? row.lastCheckedAt.toISOString() : null,
    lastListSyncAt: row.lastListSyncAt ? row.lastListSyncAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function listAccountSummaries(database: AppDatabase): AccountSummary[] {
  const counts = countDomainsByAccount(database);
  return listAccountRows(database).map((row) => toAccountSummary(row, counts.get(row.id) ?? 0));
}

export function accountCredentials(row: AccountRow, masterKey: Buffer): Credentials {
  const credentials = decryptCredentials(row.credentialsCiphertext, masterKey);
  if (!credentials) throw new Error("Stored credentials could not be decrypted.");
  if (row.kind === "live" && !credentialsCompleteFor(row.providerId as ProviderId, credentials)) {
    throw new HttpError(
      422,
      "CREDENTIALS_MISSING",
      "该账号缺少凭据，请先在账号配置中补齐凭据并保存后重试。",
    );
  }
  return credentials;
}
