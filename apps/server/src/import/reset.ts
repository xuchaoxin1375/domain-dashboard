import type { AccountImportResetRequest, AccountImportResetResult } from "@domain-dashboard/shared";
import { createImportedLiveAccount } from "../accounts/live.js";
import { listAccountRows } from "../accounts/repository.js";
import type { SyncRunManager } from "../accounts/sync-runs.js";
import type { AppConfig } from "../config.js";
import type { AppDatabase } from "../db/client.js";
import { HttpError } from "../http/errors.js";
import { readAccountsDirectory } from "../settings/service.js";
import {
  AccountImportError,
  directoryFingerprint,
  freshImportableRows,
  freshImportPreview,
  type ParsedImportFile,
  readImportDirectory,
} from "./account-directory.js";

export function assertNoActiveAccountWork(
  database: AppDatabase,
  syncRuns: Pick<SyncRunManager, "hasRunningRun">,
): void {
  if (syncRuns.hasRunningRun()) {
    throw new HttpError(
      409,
      "ACCOUNT_BUSY",
      "存在运行中的同步任务，暂不能全新导入；请等待完成或先取消同步任务。",
    );
  }
  const activeOperations = (
    database.sqlite
      .prepare("SELECT COUNT(*) AS count FROM operations WHERE status IN ('queued', 'running')")
      .get() as { count: number }
  ).count;
  const activeBatches = (
    database.sqlite
      .prepare(
        "SELECT COUNT(*) AS count FROM nameserver_batches WHERE status IN ('pending', 'running')",
      )
      .get() as { count: number }
  ).count;
  if (activeOperations > 0 || activeBatches > 0) {
    throw new HttpError(
      409,
      "ACCOUNT_BUSY",
      "存在排队或运行中的名称服务器操作或批次，暂不能全新导入；请先完成或停止。",
    );
  }
}

export function resetAccountsFromConfig(
  database: AppDatabase,
  config: AppConfig,
  syncRuns: Pick<SyncRunManager, "hasRunningRun">,
  input: AccountImportResetRequest,
): AccountImportResetResult {
  assertNoActiveAccountWork(database, syncRuns);

  const directory = readAccountsDirectory(database, config.accountsDirectory);
  let files: ParsedImportFile[];
  try {
    files = readImportDirectory(directory, []);
  } catch (error) {
    if (error instanceof AccountImportError) throw error;
    throw new AccountImportError(
      "CONFIG_INVALID",
      error instanceof Error ? error.message : "无法读取账号配置目录。",
    );
  }

  if (directoryFingerprint(files) !== input.fingerprint) {
    throw new AccountImportError("CONFIG_CHANGED", "配置文件已变化，请重新读取后再全新导入。");
  }
  if (files.length === 0) {
    throw new AccountImportError("CONFIG_INVALID", "目录中没有 CSV 文件，未清空本地数据。");
  }
  const invalid = files.find((file) => file.error);
  if (invalid) {
    throw new AccountImportError(
      "CONFIG_INVALID",
      `配置文件 ${invalid.name} 无法解析：${invalid.error ?? "未知错误"}，未清空本地数据。`,
    );
  }
  const importableRows = freshImportableRows(files);
  if (importableRows.length === 0) {
    throw new AccountImportError(
      "IMPORT_EMPTY",
      "配置文件中没有可导入的有效账号，未清空本地数据。",
    );
  }
  const preview = freshImportPreview(files);
  const clearedAccounts = listAccountRows(database).length;
  const clearedDomains = (
    database.sqlite.prepare("SELECT COUNT(*) AS count FROM domains").get() as { count: number }
  ).count;

  let importedCount = 0;
  database.sqlite.transaction(() => {
    assertNoActiveAccountWork(database, syncRuns);
    database.sqlite.prepare("DELETE FROM provider_accounts").run();
    for (const row of importableRows) {
      if (!row.credentials) continue;
      createImportedLiveAccount(database, config, {
        provider: row.provider,
        label: row.label,
        credentials: row.credentials,
        domainInventory: row.domainInventory,
        profile: row.profile,
      });
      importedCount += 1;
    }
  })();

  return {
    importedCount,
    skippedCount: preview.skippedCount,
    clearedAccounts,
    clearedDomains,
  };
}
