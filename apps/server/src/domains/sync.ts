import { randomUUID } from "node:crypto";
import type { ProviderId } from "@domain-dashboard/shared";
import { eq } from "drizzle-orm";
import { refreshAccountProfile } from "../accounts/profile-refresh.js";
import {
  accountCredentials,
  accountDomainInventory,
  getAccountRow,
} from "../accounts/repository.js";
import type { AppConfig } from "../config.js";
import type { AppDatabase } from "../db/client.js";
import { providerAccounts } from "../db/schema.js";
import { createProvider } from "../providers/index.js";
import {
  type ProviderDomain,
  type ProviderSyncEvent,
  type ProviderSyncProgress,
  SyncAbortError,
} from "../providers/types.js";

export interface SyncResult {
  domainCount: number;
  removed: number;
}

export interface SyncOptions {
  signal?: AbortSignal;
  onProgress?: (progress: ProviderSyncProgress) => void;
  onEvent?: (event: ProviderSyncEvent) => void;
}

const UPSERT_SQL = `
  INSERT INTO domains (
    id, account_id, provider, name, unicode_name, tld, status_raw, status_norm, lifecycle,
    expires_at, renewal_at, auto_renew, locked, privacy, nameservers_json, flags_json, raw_json,
    last_synced_at, detail_synced_at, sync_error
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(account_id, name) DO UPDATE SET
    provider = excluded.provider,
    unicode_name = excluded.unicode_name,
    tld = excluded.tld,
    status_raw = excluded.status_raw,
    status_norm = excluded.status_norm,
    lifecycle = excluded.lifecycle,
    expires_at = excluded.expires_at,
    renewal_at = excluded.renewal_at,
    auto_renew = excluded.auto_renew,
    locked = excluded.locked,
    privacy = excluded.privacy,
    nameservers_json = excluded.nameservers_json,
    flags_json = excluded.flags_json,
    raw_json = excluded.raw_json,
    last_synced_at = excluded.last_synced_at,
    detail_synced_at = excluded.detail_synced_at,
    sync_error = excluded.sync_error
`;

interface DomainInsert {
  id: string;
  accountId: string;
  providerId: ProviderId;
  name: string;
  unicodeName: string | null;
  tld: string;
  statusRaw: string;
  statusNorm: string;
  lifecycle: string | null;
  expiresAt: number | null;
  renewalAt: number | null;
  autoRenew: number;
  locked: number;
  privacy: number;
  nameserversJson: string;
  flagsJson: string;
  rawJson: string;
  lastSyncedAt: number;
  detailSyncedAt: number | null;
  syncError: string | null;
}

function batch<T>(items: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    result.push(items.slice(index, index + size));
  }
  return result;
}

function toInsert(accountId: string, providerId: ProviderId, domain: ProviderDomain): DomainInsert {
  return {
    id: randomUUID(),
    accountId,
    providerId,
    name: domain.name,
    unicodeName: domain.unicodeName,
    tld: domain.tld,
    statusRaw: domain.statusRaw,
    statusNorm: domain.statusNorm,
    lifecycle: domain.lifecycle,
    expiresAt: domain.expiresAt ? Date.parse(domain.expiresAt) : null,
    renewalAt: domain.renewalAt ? Date.parse(domain.renewalAt) : null,
    autoRenew: domain.autoRenew ? 1 : 0,
    locked: domain.locked ? 1 : 0,
    privacy: domain.privacy ? 1 : 0,
    nameserversJson: JSON.stringify(domain.nameservers),
    flagsJson: JSON.stringify(domain.flags),
    rawJson: JSON.stringify(domain.raw),
    lastSyncedAt: Date.parse(domain.lastSyncedAt),
    detailSyncedAt: domain.detailSyncedAt ? Date.parse(domain.detailSyncedAt) : null,
    syncError: domain.syncError,
  };
}

function deleteMockDuplicates(database: AppDatabase, names: string[]): number {
  const statement = database.sqlite.prepare(
    `DELETE FROM domains
     WHERE name IN (${names.map(() => "?").join(", ")})
       AND account_id IN (SELECT id FROM provider_accounts WHERE kind = 'mock')`,
  );
  return statement.run(...names).changes;
}

function providerErrorCode(error: unknown): string | null {
  if (!error || typeof error !== "object" || !("code" in error)) return null;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" && code.trim() !== "" ? code : null;
}

export async function syncAccountDomains(
  database: AppDatabase,
  config: AppConfig,
  accountId: string,
  options: SyncOptions = {},
): Promise<SyncResult> {
  const account = getAccountRow(database, accountId);
  if (!account) throw new Error("Account not found.");
  const provider = account.providerId as ProviderId;
  const adapter = createProvider(provider, account.kind as "live" | "mock");
  const ctx = {
    accountId: account.id,
    provider,
    credentials: accountCredentials(account, config.masterKey),
    domainInventory: accountDomainInventory(account),
    now: new Date(),
    signal: options.signal,
    onProgress: options.onProgress,
    onEvent: options.onEvent,
  };

  try {
    if (options.signal?.aborted) throw new SyncAbortError();
    const byName = new Map<string, ProviderDomain>();
    for await (const domain of adapter.listDomains(ctx)) {
      if (options.signal?.aborted) throw new SyncAbortError();
      byName.set(domain.name, domain);
    }
    if (options.signal?.aborted) throw new SyncAbortError();
    const rows = [...byName.values()].map((domain) => toInsert(account.id, provider, domain));
    options.onProgress?.({
      phase: "saving",
      processed: rows.length,
      total: rows.length,
      current: null,
      detail: `正在写入 ${rows.length} 条域名记录`,
    });

    const upsert = database.sqlite.prepare(UPSERT_SQL);
    const apply = database.sqlite.transaction(() => {
      let removed = 0;
      for (const chunk of batch(rows, 100)) {
        removed += deleteMockDuplicates(
          database,
          chunk.map((row) => row.name),
        );
        for (const row of chunk) {
          upsert.run(
            row.id,
            row.accountId,
            row.providerId,
            row.name,
            row.unicodeName,
            row.tld,
            row.statusRaw,
            row.statusNorm,
            row.lifecycle,
            row.expiresAt,
            row.renewalAt,
            row.autoRenew,
            row.locked,
            row.privacy,
            row.nameserversJson,
            row.flagsJson,
            row.rawJson,
            row.lastSyncedAt,
            row.detailSyncedAt,
            row.syncError,
          );
        }
      }

      const incoming = new Set(rows.map((row) => row.name));
      const existing = database.sqlite
        .prepare("SELECT id, name FROM domains WHERE account_id = ?")
        .all(account.id) as Array<{ id: string; name: string }>;
      const stale = existing.filter((row) => !incoming.has(row.name)).map((row) => row.id);
      for (const chunk of batch(stale, 500)) {
        const remove = database.sqlite.prepare(
          `DELETE FROM domains WHERE id IN (${chunk.map(() => "?").join(", ")})`,
        );
        remove.run(...chunk);
        removed += chunk.length;
      }
      return removed;
    });
    const removed = apply();
    options.onProgress?.({
      phase: "saving",
      processed: rows.length,
      total: rows.length,
      current: null,
      detail: `写入 ${rows.length} 条，移除 ${removed} 条陈旧记录`,
    });
    options.onEvent?.({
      level: "info",
      message: `写入 ${rows.length} 条域名，移除 ${removed} 条陈旧记录`,
    });

    const now = new Date();
    database.db
      .update(providerAccounts)
      .set({
        status: "connected",
        lastCheckedAt: now,
        lastListSyncAt: now,
        lastErrorCode: null,
        lastErrorMessage: null,
        lastErrorAt: null,
        updatedAt: now,
      })
      .where(eq(providerAccounts.id, account.id))
      .run();

    if (!options.signal?.aborted) {
      await refreshAccountProfile({
        database,
        accountId: account.id,
        provider,
        adapter,
        ctx,
        onFailure: () => {
          options.onEvent?.({
            level: "warn",
            message: "账号资料刷新失败，保留已有资料。",
          });
        },
      });
    }

    return { domainCount: rows.length, removed };
  } catch (error) {
    // Cancellation is a user action, not a provider failure; keep the last known account status.
    if (options.signal?.aborted) throw error;
    const now = new Date();
    const message = error instanceof Error ? error.message : "域名同步失败。";
    database.db
      .update(providerAccounts)
      .set({
        status: "error",
        lastCheckedAt: now,
        lastErrorCode: providerErrorCode(error),
        lastErrorMessage: message.slice(0, 500),
        lastErrorAt: now,
        updatedAt: now,
      })
      .where(eq(providerAccounts.id, account.id))
      .run();
    throw error;
  }
}
