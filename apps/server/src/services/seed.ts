import { randomUUID } from "node:crypto";
import type { AppDatabase } from "../db/client.js";
import { domains, providerAccounts, settings } from "../db/schema.js";
import { getSetting } from "../db/settings.js";
import { MOCK_ACCOUNTS } from "../providers/mock/config.js";
import { MockNameAllocator, MockProvider } from "../providers/mock/mock.js";

const SEED_VERSION = "1";
const BATCH_SIZE = 100;

export function seedMockData(database: AppDatabase): void {
  if (getSetting(database, "mock.seed_version") === SEED_VERSION) return;

  const allocator = new MockNameAllocator();
  const now = Date.now();
  database.db.transaction((tx) => {
    for (const account of MOCK_ACCOUNTS) {
      const accountId = randomUUID();
      const provider = new MockProvider(account, allocator);
      tx.insert(providerAccounts)
        .values({
          id: accountId,
          providerId: account.provider,
          label: account.label,
          mode: account.mode,
          capabilitiesJson: JSON.stringify(account.capabilities),
          status: "ok",
          lastCheckedAt: new Date(now),
          lastListSyncAt: new Date(now),
          lastDetailSyncAt: new Date(now),
          createdAt: new Date(now),
          updatedAt: new Date(now),
        })
        .run();

      const rows = provider.snapshot().map((domain) => ({
        id: randomUUID(),
        accountId,
        providerId: domain.provider,
        name: domain.name,
        unicodeName: domain.unicodeName ?? null,
        tld: domain.tld,
        statusRaw: domain.statusRaw,
        statusNorm: domain.statusNorm,
        lifecycle: domain.lifecycle ?? null,
        expiresAt: domain.expiresAt ? new Date(domain.expiresAt) : null,
        renewalAt: domain.renewalAt ? new Date(domain.renewalAt) : null,
        autoRenew: domain.autoRenew,
        locked: domain.locked,
        privacy: domain.privacy,
        nameserversJson: JSON.stringify(domain.nameservers),
        flagsJson: JSON.stringify(domain.flags),
        rawJson: JSON.stringify(domain.raw),
        lastSyncedAt: new Date(now),
        detailSyncedAt: new Date(now),
        syncError: null,
      }));

      for (let index = 0; index < rows.length; index += BATCH_SIZE) {
        tx.insert(domains)
          .values(rows.slice(index, index + BATCH_SIZE))
          .onConflictDoNothing()
          .run();
      }
    }

    tx.insert(settings)
      .values({ key: "mock.seed_version", value: SEED_VERSION })
      .onConflictDoUpdate({
        target: settings.key,
        set: { value: SEED_VERSION },
      })
      .run();
  });
}
