import type { domains } from "../db/schema.js";
import type { ProviderDomain } from "../providers/types.js";

function parseJson<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function domainRowToProviderDomain(row: typeof domains.$inferSelect): ProviderDomain {
  return {
    name: row.name,
    unicodeName: row.unicodeName,
    tld: row.tld,
    statusRaw: row.statusRaw,
    statusNorm: row.statusNorm as ProviderDomain["statusNorm"],
    lifecycle: row.lifecycle,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    renewalAt: row.renewalAt ? row.renewalAt.toISOString() : null,
    autoRenew: row.autoRenew,
    locked: row.locked,
    privacy: row.privacy,
    nameservers: parseJson(row.nameserversJson, []),
    flags: parseJson(row.flagsJson, {}),
    raw: parseJson(row.rawJson, {}),
    lastSyncedAt: row.lastSyncedAt.toISOString(),
    detailSyncedAt: row.detailSyncedAt ? row.detailSyncedAt.toISOString() : null,
    syncError: row.syncError,
  };
}
