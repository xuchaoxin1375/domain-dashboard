import type { NormalizedStatus } from "@domain-dashboard/shared";
import type { ProviderDomain } from "../types.js";
import type { SpaceshipDomainItem } from "./api.js";

const EXPIRING_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

function hasEppStatus(item: SpaceshipDomainItem, names: string[]): boolean {
  const wanted = new Set(names.map((name) => name.toLowerCase()));
  return (item.eppStatuses ?? []).some((status) => wanted.has(status.toLowerCase()));
}

export function normalizeSpaceshipStatus(
  item: SpaceshipDomainItem,
  now: Date = new Date(),
): NormalizedStatus {
  if ((item.suspensions ?? []).length > 0) return "suspended";
  if (hasEppStatus(item, ["clientHold", "serverHold"])) return "suspended";
  if (hasEppStatus(item, ["pendingDelete"])) return "pending_delete";
  if (hasEppStatus(item, ["pendingTransfer"])) return "transferring";

  if (item.lifecycleStatus === "redemption") return "redemption";
  if (item.lifecycleStatus === "grace1" || item.lifecycleStatus === "grace2") return "grace";

  if (item.verificationStatus === "verification" || item.verificationStatus === "failed") {
    return "pending_verification";
  }

  if (item.lifecycleStatus === "registered") {
    const expiresAt = item.expirationDate ? Date.parse(item.expirationDate) : Number.NaN;
    if (Number.isNaN(expiresAt)) return "unknown";
    if (expiresAt <= now.getTime()) return "expired";
    if (expiresAt <= now.getTime() + EXPIRING_WINDOW_MS) return "expiring";
    return "active";
  }

  return "unknown";
}

function tldOf(name: string): string {
  const index = name.lastIndexOf(".");
  return index > 0 ? name.slice(index + 1).toLowerCase() : name;
}

function isoOrNull(value: string | null | undefined): string | null {
  if (!value) return null;
  const timestamp = Date.parse(value);
  return Number.isNaN(timestamp) ? null : new Date(timestamp).toISOString();
}

export function mapSpaceshipDomain(
  item: SpaceshipDomainItem,
  now: Date = new Date(),
): ProviderDomain {
  const nameservers = (item.nameservers?.hosts ?? []).map((host) => ({
    host: host.toLowerCase(),
    ...(item.nameservers?.provider ? { provider: item.nameservers.provider } : {}),
  }));
  const syncedAt = now.toISOString();

  return {
    name: item.name.toLowerCase(),
    unicodeName: item.unicodeName || null,
    tld: tldOf(item.name),
    statusRaw: item.lifecycleStatus ?? "unknown",
    statusNorm: normalizeSpaceshipStatus(item, now),
    lifecycle: item.lifecycleStatus ?? null,
    expiresAt: isoOrNull(item.expirationDate),
    renewalAt: null,
    autoRenew: Boolean(item.autoRenew),
    locked: hasEppStatus(item, ["clientTransferProhibited", "serverTransferProhibited"]),
    privacy: item.privacyProtection?.level === "high",
    nameservers,
    flags: {
      eppStatuses: item.eppStatuses ?? [],
      suspensions: item.suspensions ?? [],
      verificationStatus: item.verificationStatus ?? null,
      isPremium: Boolean(item.isPremium),
      privacyProtection: item.privacyProtection ?? null,
      registrationDate: item.registrationDate ?? null,
    },
    raw: item as unknown as Record<string, unknown>,
    lastSyncedAt: syncedAt,
    detailSyncedAt: syncedAt,
    syncError: null,
  };
}
