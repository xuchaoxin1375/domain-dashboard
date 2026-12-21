import { type AccountImportList, accountImportListSchema } from "@domain-dashboard/shared";
import { listAccountRows } from "../accounts/repository.js";
import type { AppConfig } from "../config.js";
import type { AppDatabase } from "../db/client.js";
import { countDomainsByAccount } from "../domains/query.js";
import {
  directoryFingerprint,
  existingImportAccountsFromRows,
  findRemovedAccounts,
  freshImportPreview,
  publicImportFile,
  readImportDirectory,
} from "./account-directory.js";

export function buildImportList(
  database: AppDatabase,
  config: AppConfig,
  directory: string,
): AccountImportList {
  const rows = listAccountRows(database);
  const domainCounts = countDomainsByAccount(database);
  const existingAccounts = existingImportAccountsFromRows(rows, config.masterKey);
  const files = readImportDirectory(directory, existingAccounts);
  const removal = findRemovedAccounts(
    files,
    rows.map((row) => ({
      id: row.id,
      providerId: row.providerId,
      kind: row.kind,
      label: row.label,
      status: row.status,
      accountBlocked: row.status === "error" && row.lastErrorCode === "PROVIDER_AUTH",
      lastListSyncAt: row.lastListSyncAt,
      domainCount: domainCounts.get(row.id) ?? 0,
    })),
  );
  const freshFiles = readImportDirectory(directory, []);
  const resetPreview = freshImportPreview(freshFiles);
  const configAccounts = rows.filter((row) => row.kind === "live").length;
  const mockAccounts = rows.filter((row) => row.kind === "mock").length;
  const domains = [...domainCounts.values()].reduce((sum, count) => sum + count, 0);
  return accountImportListSchema.parse({
    directory,
    files: files.map(publicImportFile),
    removedAccounts: removal.removedAccounts,
    removalBlockedReason: removal.removalBlockedReason,
    fingerprint: directoryFingerprint(files),
    resetPreview,
    localSummary: {
      accounts: rows.length,
      configAccounts,
      mockAccounts,
      domains,
    },
  });
}
