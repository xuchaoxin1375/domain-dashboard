import { randomUUID } from "node:crypto";
import {
  type AccountMode,
  type AccountSummary,
  PROVIDER_LABELS,
  type ProviderId,
} from "@domain-dashboard/shared";
import { eq } from "drizzle-orm";
import type { AppConfig } from "../config.js";
import type { AppDatabase } from "../db/client.js";
import { providerAccounts } from "../db/schema.js";
import { countDomainsByAccount } from "../domains/query.js";
import { syncAccountDomains } from "../domains/sync.js";
import { HttpError } from "../http/errors.js";
import { createProvider, providerCapabilities } from "../providers/index.js";
import type { Credentials } from "../security/credentials.js";
import { encryptCredentials } from "../security/credentials.js";
import { getAccountRow, parseDomainInventoryJson, toAccountSummary } from "./repository.js";

export interface LiveAccountInput {
  provider: ProviderId;
  label: string;
  mode: AccountMode;
  credentials: Credentials;
  domainInventory?: string[];
}

export interface LiveAccountResult {
  account: AccountSummary;
  syncError: string | null;
}

export function accountSummary(database: AppDatabase, id: string): AccountSummary {
  const row = getAccountRow(database, id);
  if (!row) throw new HttpError(500, "INTERNAL", "Account not found after write.");
  const counts = countDomainsByAccount(database);
  return toAccountSummary(row, counts.get(id) ?? 0);
}

export async function createLiveAccount(
  database: AppDatabase,
  config: AppConfig,
  input: LiveAccountInput,
): Promise<LiveAccountResult> {
  const adapter = createProvider(input.provider, "live");
  const probe = await adapter.testConnection({
    accountId: "probe",
    provider: input.provider,
    mode: input.mode,
    credentials: input.credentials,
    domainInventory: input.domainInventory ?? [],
    now: new Date(),
  });
  if (!probe.ok) {
    throw new HttpError(
      422,
      "PROVIDER_AUTH",
      probe.message ?? `${PROVIDER_LABELS[input.provider]} 凭据校验失败。`,
    );
  }

  const now = new Date();
  const accountId = randomUUID();
  database.db
    .insert(providerAccounts)
    .values({
      id: accountId,
      providerId: input.provider,
      kind: "live",
      origin: "manual",
      label: input.label,
      mode: input.mode,
      credentialsCiphertext: encryptCredentials(input.credentials, config.masterKey),
      capabilitiesJson: JSON.stringify(adapter.capabilities),
      domainInventoryJson: JSON.stringify(input.domainInventory ?? []),
      status: "connected",
      lastCheckedAt: now,
      createdAt: now,
      updatedAt: now,
    })
    .run();

  let syncError: string | null = null;
  try {
    await syncAccountDomains(database, config, accountId);
  } catch (error) {
    syncError = error instanceof Error ? error.message : "域名同步失败。";
  }

  return { account: accountSummary(database, accountId), syncError };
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
      origin: "config",
      label: input.label,
      mode: input.mode,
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

/** 更新导入账号的本地凭据、mode 与可选标签，标记为未测试，保留已有域名和上次同步时间。 */
export function updateImportedLiveAccountCredentials(
  database: AppDatabase,
  config: AppConfig,
  accountId: string,
  credentials: Credentials,
  mode?: AccountMode,
  label?: string,
  domainInventory?: string[],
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
      credentialsCiphertext: encryptCredentials(credentials, config.masterKey),
      status: "unknown",
      lastCheckedAt: null,
      lastErrorCode: null,
      lastErrorMessage: null,
      lastErrorAt: null,
      updatedAt: now,
      ...(mode ? { mode } : {}),
      ...(label ? { label } : {}),
      ...(domainInventory ? { domainInventoryJson: JSON.stringify(domainInventory) } : {}),
    })
    .where(eq(providerAccounts.id, accountId))
    .run();

  return accountSummary(database, accountId);
}

export async function updateLiveAccountCredentials(
  database: AppDatabase,
  config: AppConfig,
  accountId: string,
  credentials: Credentials,
  mode?: AccountMode,
  domainInventory?: string[],
): Promise<LiveAccountResult> {
  const row = getAccountRow(database, accountId);
  if (!row) throw new HttpError(404, "NOT_FOUND", "Account not found.");
  if (row.kind !== "live") {
    throw new HttpError(400, "INVALID_ACCOUNT", "Only live accounts can update credentials.");
  }

  const provider = row.providerId as ProviderId;
  const adapter = createProvider(provider, "live");
  const probe = await adapter.testConnection({
    accountId: row.id,
    provider,
    mode: mode ?? (row.mode as AccountMode),
    credentials,
    domainInventory: domainInventory ?? parseDomainInventoryJson(row.domainInventoryJson),
    now: new Date(),
  });
  if (!probe.ok) {
    throw new HttpError(
      422,
      "PROVIDER_AUTH",
      probe.message ?? `${PROVIDER_LABELS[provider]} 凭据校验失败。`,
    );
  }

  const now = new Date();
  database.db
    .update(providerAccounts)
    .set({
      credentialsCiphertext: encryptCredentials(credentials, config.masterKey),
      status: "connected",
      lastCheckedAt: now,
      updatedAt: now,
      ...(mode ? { mode } : {}),
      ...(domainInventory ? { domainInventoryJson: JSON.stringify(domainInventory) } : {}),
    })
    .where(eq(providerAccounts.id, accountId))
    .run();

  let syncError: string | null = null;
  try {
    await syncAccountDomains(database, config, accountId);
  } catch (error) {
    syncError = error instanceof Error ? error.message : "域名同步失败。";
  }

  return { account: accountSummary(database, accountId), syncError };
}
