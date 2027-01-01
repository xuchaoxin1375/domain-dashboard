import type { AccountImportRowSaveResult, AccountSummary } from "@domain-dashboard/shared";
import {
  createImportedLiveAccount,
  updateImportedLiveAccountCredentials,
  updateImportedLiveAccountProfile,
} from "../accounts/live.js";
import { listAccountRows } from "../accounts/repository.js";
import type { AppConfig } from "../config.js";
import type { AppDatabase } from "../db/client.js";
import { HttpError } from "../http/errors.js";
import {
  AccountImportError,
  existingImportAccountsFromRows,
  type ParsedImportRow,
  readImportDirectory,
  type SaveImportRowInput,
  saveImportRow,
} from "./account-directory.js";
import { buildImportList } from "./account-list.js";

export interface ApplyParsedImportRowResult {
  account: AccountSummary;
  action: "created" | "updated";
}

/** 将已解析的 CSV 行导入为本地 live 账号：逐行导入与行保存直接导入共用。 */
const EMPTY_CREDENTIALS = { apiKey: "", apiSecret: "" } as const;

export function applyParsedImportRow(
  database: AppDatabase,
  config: AppConfig,
  row: ParsedImportRow,
): ApplyParsedImportRowResult {
  const credentials = row.credentials;
  const forcedMissingCredentials =
    row.action === "create" &&
    row.missingCredentials === true &&
    row.hasCredentials === false &&
    credentials === null;
  if (
    (!credentials && !forcedMissingCredentials) ||
    (row.action !== "create" && row.action !== "update")
  ) {
    throw new HttpError(422, "IMPORT_ROW_NOT_IMPORTABLE", row.message ?? "该行不能导入。");
  }

  if (row.action === "update" && row.existingAccountId) {
    if (!credentials) {
      throw new HttpError(422, "IMPORT_ROW_NOT_IMPORTABLE", row.message ?? "该行不能导入。");
    }
    const account = row.profileOnly
      ? updateImportedLiveAccountProfile(
          database,
          row.existingAccountId,
          row.profile,
          row.labelChanged ? row.label : undefined,
        )
      : updateImportedLiveAccountCredentials(
          database,
          config,
          row.existingAccountId,
          credentials,
          row.label,
          row.domainInventory,
          row.profile,
        );
    return { account, action: "updated" };
  }

  const account = createImportedLiveAccount(database, config, {
    provider: row.provider,
    label: row.label,
    credentials: credentials ?? { ...EMPTY_CREDENTIALS },
    domainInventory: row.domainInventory,
    profile: row.profile,
  });
  return { account, action: "created" };
}

export interface RowSaveErrorLogger {
  error: (details: Record<string, unknown>, message: string) => void;
}

/**
 * 保存配置行后立即重新解析目录并导入本地账号。
 * 保存后出现冲突、缺少凭据、文件/行异常或数据库写入失败时回滚 CSV；
 * 回滚前校验当前文件等于写入后文本，回滚失败只记录不含凭据的日志。
 */
export function saveRowAndImport(
  database: AppDatabase,
  config: AppConfig,
  directory: string,
  input: SaveImportRowInput,
  logger?: RowSaveErrorLogger,
): AccountImportRowSaveResult {
  const saved = saveImportRow(directory, input);
  let action: AccountImportRowSaveResult["saved"]["action"] = "unchanged";
  let accountId: string | null = null;

  try {
    const files = readImportDirectory(
      directory,
      existingImportAccountsFromRows(listAccountRows(database), config.masterKey),
    );
    const file = files.find((item) => item.name === saved.file);
    if (!file) {
      throw new AccountImportError("IMPORT_FILE_NOT_FOUND", `配置文件中没有 ${saved.file}。`);
    }
    if (file.error) {
      throw new AccountImportError("CONFIG_INVALID", file.error);
    }
    const row = file.rows.find((item) => item.row === saved.row);
    if (!row) {
      throw new AccountImportError("IMPORT_ROW_NOT_FOUND", `配置文件中没有第 ${saved.row} 行。`);
    }
    if (row.action === "unchanged") {
      action = "unchanged";
      accountId = row.existingAccountId;
    } else if (row.action === "conflict" || row.action === "missing" || !row.credentials) {
      throw new HttpError(422, "IMPORT_ROW_NOT_IMPORTABLE", row.message ?? "该行不能导入。");
    } else {
      const applied = applyParsedImportRow(database, config, row);
      action = applied.action;
      accountId = applied.account.id;
    }
  } catch (error) {
    try {
      saved.rollback();
    } catch (rollbackError) {
      logger?.error(
        {
          file: saved.file,
          row: saved.row,
          error: rollbackError instanceof Error ? rollbackError.message : "unknown",
        },
        "Failed to roll back config CSV after account row save failure",
      );
    }
    throw error;
  }

  const list = buildImportList(database, config, directory);
  return {
    list,
    saved: {
      file: saved.file,
      row: saved.row,
      action,
      accountId,
    },
  };
}
