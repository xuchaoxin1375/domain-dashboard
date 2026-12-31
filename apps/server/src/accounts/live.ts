import { randomUUID } from "node:crypto";
import type { AccountProfile, AccountSummary, ProviderId } from "@domain-dashboard/shared";
import { eq } from "drizzle-orm";
import type { AppConfig } from "../config.js";
import type { AppDatabase } from "../db/client.js";
import { providerAccounts } from "../db/schema.js";
import { countDomainsByAccount } from "../domains/query.js";
import { HttpError } from "../http/errors.js";
import { providerCapabilities } from "../providers/index.js";
import type { Credentials } from "../security/credentials.js";
import { encryptCredentials } from "../security/credentials.js";
import { PROFILE_KEYS, profileWriteColumns } from "./profile.js";
import { getAccountRow, toAccountSummary } from "./repository.js";

export interface LiveAccountInput {
  provider: ProviderId;
  label: string;
  credentials: Credentials;
  domainInventory?: string[];
  profile?: Partial<AccountProfile>;
}

export function accountSummary(database: AppDatabase, id: string): AccountSummary {
  const row = getAccountRow(database, id);
  if (!row) throw new HttpError(500, "INTERNAL", "Account not found after write.");
  const counts = countDomainsByAccount(database);
  return toAccountSummary(row, counts.get(id) ?? 0);
}

/** 配置文件导入只落库凭据，不测试连接也不拉取域名；由用户在账号页按需测试或同步。 */
export function createImportedLiveAccount(
  database: AppDatabase,
  config: AppConfig,
  input: LiveAccountInput,
): AccountSummary {
  const now = new Date();
  const accountId = randomUUID();
  database.db
    .insert(providerAccounts)
    .values({
      id: accountId,
      providerId: input.provider,
      kind: "live",
      // 遗留列：业务统一按 kind=live + CSV 配置源管理，不再读取 origin。
      origin: "config",
      label: input.label,
      ...profileWriteColumns(input.profile ?? {}, PROFILE_KEYS, "config"),
      // 遗留列：只读/可写模式已移除，所有账号统一按可写处理。
      mode: "read_write",
      credentialsCiphertext: encryptCredentials(input.credentials, config.masterKey),
      capabilitiesJson: JSON.stringify(providerCapabilities(input.provider)),
      domainInventoryJson: JSON.stringify(input.domainInventory ?? []),
      status: "unknown",
      createdAt: now,
      updatedAt: now,
    })
    .run();

  return accountSummary(database, accountId);
}

/** 更新导入账号的本地凭据与可选标签，标记为未测试，保留已有域名和上次同步时间。 */
export function updateImportedLiveAccountCredentials(
  database: AppDatabase,
  config: AppConfig,
  accountId: string,
  credentials: Credentials,
  label?: string,
  domainInventory?: string[],
  profile?: Partial<AccountProfile>,
): AccountSummary {
  const row = getAccountRow(database, accountId);
  if (!row) throw new HttpError(404, "NOT_FOUND", "Account not found.");
  if (row.kind !== "live") {
    throw new HttpError(400, "INVALID_ACCOUNT", "Only live accounts can update credentials.");
  }

  const now = new Date();
  database.db
    .update(providerAccounts)
    .set({
      ...profileWriteColumns(profile ?? {}, PROFILE_KEYS, "config"),
      credentialsCiphertext: encryptCredentials(credentials, config.masterKey),
      status: "unknown",
      lastCheckedAt: null,
      lastErrorCode: null,
      lastErrorMessage: null,
      lastErrorAt: null,
      updatedAt: now,
      ...(label ? { label } : {}),
      ...(domainInventory ? { domainInventoryJson: JSON.stringify(domainInventory) } : {}),
    })
    .where(eq(providerAccounts.id, accountId))
    .run();

  return accountSummary(database, accountId);
}

/** 仅更新资料列或显示名（配置行仅资料/显示名变化时），保留状态、错误记录、同步时间与凭据。 */
export function updateImportedLiveAccountProfile(
  database: AppDatabase,
  accountId: string,
  profile: Partial<AccountProfile>,
  label?: string,
): AccountSummary {
  const row = getAccountRow(database, accountId);
  if (!row) throw new HttpError(404, "NOT_FOUND", "Account not found.");
  if (row.kind !== "live") {
    throw new HttpError(400, "INVALID_ACCOUNT", "Only live accounts can update profile.");
  }
  const values = profileWriteColumns(profile, PROFILE_KEYS, "config");
  if (Object.keys(values).length > 0 || (label && label !== row.label)) {
    database.db
      .update(providerAccounts)
      .set({
        ...values,
        ...(label && label !== row.label ? { label } : {}),
        updatedAt: new Date(),
      })
      .where(eq(providerAccounts.id, accountId))
      .run();
  }
  return accountSummary(database, accountId);
}
