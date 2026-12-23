import { eq } from "drizzle-orm";
import type { AppDatabase } from "../db/client.js";
import { providerAccounts } from "../db/schema.js";
import {
  type ExistingImportAccount,
  type ParsedImportFile,
  readImportDirectory,
} from "../import/account-directory.js";
import { readAccountsDirectory, readPrefillMissingProfileFromConfig } from "../settings/service.js";
import {
  type AccountProfileColumns,
  type AccountProfileSourceColumns,
  normalizeProfileValue,
  PROFILE_KEYS,
  PROFILE_SOURCE_COLUMN,
  PROFILE_VALUE_COLUMN,
  profileFromColumns,
} from "./profile.js";
import { listAccountRows } from "./repository.js";

export interface ProfilePrefillResult {
  updatedAccounts: number;
  updatedFields: number;
}

/**
 * 按配置目录 CSV 为 live 账号补全仍缺失（null）的资料字段并标记来源为 config。
 * 仅作为读取/导出前的尝试：配置不可用或解析失败时安全跳过，不抛出、不写错误状态。
 */
export function prefillMissingProfilesFromConfig(
  database: AppDatabase,
  defaultAccountsDirectory: string,
): ProfilePrefillResult {
  if (!readPrefillMissingProfileFromConfig(database)) {
    return { updatedAccounts: 0, updatedFields: 0 };
  }

  const liveRows = listAccountRows(database).filter((row) => row.kind === "live");
  const candidates = new Map(
    liveRows
      .filter((row) => PROFILE_KEYS.some((key) => profileFromColumns(row)[key] === null))
      .map((row) => [row.id, row]),
  );
  if (candidates.size === 0) return { updatedAccounts: 0, updatedFields: 0 };

  const existingAccounts: ExistingImportAccount[] = liveRows.map((row) => ({
    id: row.id,
    providerId: row.providerId,
    kind: row.kind,
    label: row.label,
    profile: profileFromColumns(row),
  }));

  let files: ParsedImportFile[];
  try {
    const directory = readAccountsDirectory(database, defaultAccountsDirectory);
    files = readImportDirectory(directory, existingAccounts);
  } catch {
    return { updatedAccounts: 0, updatedFields: 0 };
  }

  const updates: Array<{
    id: string;
    fields: number;
    columns: Partial<AccountProfileColumns & AccountProfileSourceColumns>;
  }> = [];
  const matched = new Set<string>();
  for (const file of files) {
    if (file.error) continue;
    for (const row of file.rows) {
      if (!row.existingAccountId) continue;
      if (row.action === "conflict" || row.action === "missing" || row.action === "create")
        continue;
      const target = candidates.get(row.existingAccountId);
      if (!target || matched.has(row.existingAccountId)) continue;
      const current = profileFromColumns(target);
      const columns: Partial<AccountProfileColumns & AccountProfileSourceColumns> = {};
      let fields = 0;
      for (const key of PROFILE_KEYS) {
        if (!(key in row.profile)) continue;
        const value = normalizeProfileValue(row.profile[key]);
        if (value === null || current[key] !== null) continue;
        columns[PROFILE_VALUE_COLUMN[key]] = value;
        columns[PROFILE_SOURCE_COLUMN[key]] = "config";
        fields += 1;
      }
      if (fields === 0) continue;
      updates.push({ id: target.id, fields, columns });
      matched.add(target.id);
    }
  }
  if (updates.length === 0) return { updatedAccounts: 0, updatedFields: 0 };

  const now = new Date();
  const updatedFields = updates.reduce((total, update) => total + update.fields, 0);
  database.sqlite.transaction(() => {
    for (const update of updates) {
      database.db
        .update(providerAccounts)
        .set({ ...update.columns, updatedAt: now })
        .where(eq(providerAccounts.id, update.id))
        .run();
    }
  })();

  return { updatedAccounts: updates.length, updatedFields };
}
