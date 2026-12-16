import type {
  AccountOrigin,
  AccountRemoveRequest,
  AccountRemoveResult,
  ProviderId,
} from "@domain-dashboard/shared";
import { eq } from "drizzle-orm";
import type { AppConfig } from "../config.js";
import type { AppDatabase } from "../db/client.js";
import { providerAccounts } from "../db/schema.js";
import { HttpError } from "../http/errors.js";
import { AccountImportError, removeAccountConfigRow } from "../import/account-directory.js";
import { readAccountsDirectory } from "../settings/service.js";
import { getAccountRow, listAccountRows } from "./repository.js";
import type { SyncRunManager } from "./sync-runs.js";

function parseJsonArray(value: string): string[] {
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string")
      : [];
  } catch {
    return [];
  }
}

function accountInActiveNameserverWork(database: AppDatabase, domainIds: string[]): boolean {
  if (domainIds.length === 0) return false;
  const idSet = new Set(domainIds);
  const activeBatches = database.sqlite
    .prepare(
      "SELECT domain_ids_json AS domainIdsJson FROM nameserver_batches WHERE status IN ('pending', 'running')",
    )
    .all() as Array<{ domainIdsJson: string }>;
  if (activeBatches.some((row) => parseJsonArray(row.domainIdsJson).some((id) => idSet.has(id)))) {
    return true;
  }
  const activeItems = database.sqlite
    .prepare(
      `SELECT oi.domain_id AS domainId
       FROM operation_items oi
       JOIN operations o ON o.id = oi.operation_id
       WHERE o.status IN ('queued', 'running') AND oi.domain_id IS NOT NULL`,
    )
    .all() as Array<{ domainId: string }>;
  return activeItems.some((row) => idSet.has(row.domainId));
}

function mapConfigError(error: unknown): never {
  if (error instanceof AccountImportError) {
    const status =
      error.code === "CONFIG_NOT_FOUND" || error.code === "IMPORT_FILE_NOT_FOUND"
        ? 404
        : error.code === "CONFIG_CHANGED"
          ? 409
          : error.code === "CONFIG_WRITE_FAILED"
            ? 500
            : 422;
    throw new HttpError(status, error.code, error.message);
  }
  throw error;
}

export function removeAccount(
  database: AppDatabase,
  config: AppConfig,
  syncRuns: SyncRunManager,
  accountId: string,
  input: AccountRemoveRequest,
): AccountRemoveResult {
  const removeConfigRow = input.removeConfigRow ?? false;
  const row = getAccountRow(database, accountId);
  if (!row) throw new HttpError(404, "NOT_FOUND", "Account not found.");
  if (removeConfigRow && !(row.kind === "live" && row.origin === "config")) {
    throw new HttpError(
      422,
      "INVALID_ACCOUNT",
      "Only config-managed live accounts can remove a config row.",
    );
  }
  if (syncRuns.isAccountActive(accountId)) {
    throw new HttpError(
      409,
      "ACCOUNT_BUSY",
      "该账号正在同步中，请等待完成或先取消同步任务后再移除。",
    );
  }
  const domainIds = database.sqlite
    .prepare("SELECT id FROM domains WHERE account_id = ?")
    .all(accountId)
    .map((item) => (item as { id: string }).id);
  if (accountInActiveNameserverWork(database, domainIds)) {
    throw new HttpError(
      409,
      "ACCOUNT_BUSY",
      "该账号的域名正在名称服务器操作或批次中，请先完成或停止后再移除。",
    );
  }

  let configRow: AccountRemoveResult["configRow"] = { removed: false, file: null, row: null };
  if (removeConfigRow) {
    try {
      const directory = readAccountsDirectory(database, config.accountsDirectory);
      const existingAccounts = listAccountRows(database).map((item) => ({
        id: item.id,
        providerId: item.providerId,
        kind: item.kind,
        label: item.label,
        mode: item.mode,
      }));
      configRow = removeAccountConfigRow(
        directory,
        existingAccounts,
        row.id,
        row.providerId as ProviderId,
      );
    } catch (error) {
      mapConfigError(error);
    }
  }

  const domainCount = database.sqlite.transaction(() => {
    const count = (
      database.sqlite
        .prepare("SELECT COUNT(*) AS count FROM domains WHERE account_id = ?")
        .get(accountId) as { count: number }
    ).count;
    database.db.delete(providerAccounts).where(eq(providerAccounts.id, accountId)).run();
    return count;
  })();

  return {
    accountId: row.id,
    label: row.label,
    provider: row.providerId as ProviderId,
    origin: row.origin as AccountOrigin,
    domainCount,
    configRow,
  };
}
