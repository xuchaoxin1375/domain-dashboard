import { randomUUID } from "node:crypto";
import type { AccountMode, AccountSummary, ProviderId } from "@domain-dashboard/shared";
import type { AppConfig } from "../config.js";
import type { AppDatabase } from "../db/client.js";
import { providerAccounts } from "../db/schema.js";
import { countDomainsByAccount } from "../domains/query.js";
import { syncAccountDomains } from "../domains/sync.js";
import { HttpError } from "../http/errors.js";
import { createProvider } from "../providers/index.js";
import type { Credentials } from "../security/credentials.js";
import { encryptCredentials } from "../security/credentials.js";
import { getAccountRow, toAccountSummary } from "./repository.js";

export interface LiveAccountInput {
  provider: ProviderId;
  label: string;
  mode: AccountMode;
  credentials: Credentials;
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
    now: new Date(),
  });
  if (!probe.ok) {
    throw new HttpError(422, "PROVIDER_AUTH", probe.message ?? "注册商凭据校验失败。");
  }

  const now = new Date();
  const accountId = randomUUID();
  database.db
    .insert(providerAccounts)
    .values({
      id: accountId,
      providerId: input.provider,
      kind: "live",
      label: input.label,
      mode: input.mode,
      credentialsCiphertext: encryptCredentials(input.credentials, config.masterKey),
      capabilitiesJson: JSON.stringify(adapter.capabilities),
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
