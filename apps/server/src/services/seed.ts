import { randomUUID } from "node:crypto";
import { type AccountMode, MOCK_CAPABILITIES, type ProviderId } from "@domain-dashboard/shared";
import type { AppDatabase } from "../db/client.js";
import { domains, providerAccounts, settings } from "../db/schema.js";
import { MOCK_NEW_ACCOUNT_DOMAIN_COUNT, MOCK_SEED_ACCOUNTS } from "../providers/mock/config.js";
import { createMockDomains, MockNameAllocator } from "../providers/mock/generate.js";
import type { ProviderDomain } from "../providers/types.js";
import { encryptCredentials } from "../security/credentials.js";

const SEED_VERSION = "2";
const BATCH_SIZE = 100;

function existingDomainNames(database: AppDatabase): string[] {
  return database.db
    .select({ name: domains.name })
    .from(domains)
    .all()
    .map((row) => row.name);
}

function toDomainRows(accountId: string, provider: ProviderId, items: ProviderDomain[], now: Date) {
  return items.map((domain) => ({
    id: randomUUID(),
    accountId,
    providerId: provider,
    name: domain.name,
    unicodeName: domain.unicodeName,
    tld: domain.tld,
    statusRaw: domain.statusRaw,
    statusNorm: domain.statusNorm,
    lifecycle: domain.lifecycle,
    expiresAt: domain.expiresAt ? new Date(domain.expiresAt) : null,
    renewalAt: domain.renewalAt ? new Date(domain.renewalAt) : null,
    autoRenew: domain.autoRenew,
    locked: domain.locked,
    privacy: domain.privacy,
    nameserversJson: JSON.stringify(domain.nameservers),
    flagsJson: JSON.stringify(domain.flags),
    rawJson: JSON.stringify(domain.raw),
    lastSyncedAt: new Date(domain.lastSyncedAt),
    detailSyncedAt: domain.detailSyncedAt ? new Date(domain.detailSyncedAt) : null,
    syncError: domain.syncError,
  }));
}

export function insertMockDomains(
  database: AppDatabase,
  input: {
    accountId: string;
    provider: ProviderId;
    seed: string;
    count: number;
    now: Date;
  },
): number {
  const allocator = new MockNameAllocator(existingDomainNames(database));
  const generated = createMockDomains({
    seed: input.seed,
    provider: input.provider,
    count: input.count,
    allocator,
    now: input.now,
  });
  const rows = toDomainRows(input.accountId, input.provider, generated, input.now);
  database.db.transaction((tx) => {
    for (let index = 0; index < rows.length; index += BATCH_SIZE) {
      tx.insert(domains)
        .values(rows.slice(index, index + BATCH_SIZE))
        .onConflictDoNothing()
        .run();
    }
  });
  return rows.length;
}

export function createMockAccount(
  database: AppDatabase,
  input: {
    provider: ProviderId;
    label: string;
    mode: AccountMode;
    masterKey: Buffer;
    credentials: { apiKey: string; apiSecret: string };
  },
): { id: string; domainCount: number } {
  const now = new Date();
  const accountId = randomUUID();
  database.db
    .insert(providerAccounts)
    .values({
      id: accountId,
      providerId: input.provider,
      kind: "mock",
      origin: "manual",
      label: input.label,
      mode: input.mode,
      credentialsCiphertext: encryptCredentials(input.credentials, input.masterKey),
      capabilitiesJson: JSON.stringify(MOCK_CAPABILITIES),
      status: "connected",
      lastCheckedAt: now,
      lastListSyncAt: now,
      createdAt: now,
      updatedAt: now,
    })
    .run();
  const domainCount = insertMockDomains(database, {
    accountId,
    provider: input.provider,
    seed: `${accountId}:${input.provider}`,
    count: MOCK_NEW_ACCOUNT_DOMAIN_COUNT,
    now,
  });
  return { id: accountId, domainCount };
}

export function seedMockData(database: AppDatabase, masterKey: Buffer): void {
  const version = database.sqlite
    .prepare("SELECT value FROM settings WHERE key = ?")
    .get("mock.seed_version") as { value?: string } | undefined;
  if (version?.value === SEED_VERSION) return;

  const now = new Date();
  const allocator = new MockNameAllocator(existingDomainNames(database));

  database.db.transaction((tx) => {
    for (const account of MOCK_SEED_ACCOUNTS) {
      const accountId = randomUUID();
      tx.insert(providerAccounts)
        .values({
          id: accountId,
          providerId: account.provider,
          kind: "mock",
          origin: "manual",
          label: account.label,
          mode: account.mode,
          credentialsCiphertext: encryptCredentials(
            { apiKey: `mock-${account.key}-key`, apiSecret: `mock-${account.key}-secret` },
            masterKey,
          ),
          capabilitiesJson: JSON.stringify(MOCK_CAPABILITIES),
          status: "connected",
          lastCheckedAt: now,
          lastListSyncAt: now,
          createdAt: now,
          updatedAt: now,
        })
        .run();

      const generated = createMockDomains({
        seed: account.key,
        provider: account.provider,
        count: account.domainCount,
        allocator,
        now,
      });
      const rows = toDomainRows(accountId, account.provider, generated, now);
      for (let index = 0; index < rows.length; index += BATCH_SIZE) {
        tx.insert(domains)
          .values(rows.slice(index, index + BATCH_SIZE))
          .onConflictDoNothing()
          .run();
      }
    }

    tx.insert(settings)
      .values({ key: "mock.seed_version", value: SEED_VERSION })
      .onConflictDoUpdate({ target: settings.key, set: { value: SEED_VERSION } })
      .run();
  });
}
