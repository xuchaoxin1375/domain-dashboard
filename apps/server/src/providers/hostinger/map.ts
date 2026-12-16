import type { NormalizedStatus } from "@domain-dashboard/shared";
import type { ProviderDomain } from "../types.js";
import type { HostingerDomainDetail, HostingerDomainListItem } from "./api.js";

const EXPIRING_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

function expiryStatus(expiresAt: string | null | undefined, now: Date): NormalizedStatus {
  if (!expiresAt) return "unknown";
  const timestamp = Date.parse(expiresAt);
  if (Number.isNaN(timestamp)) return "unknown";
  if (timestamp <= now.getTime()) return "expired";
  if (timestamp <= now.getTime() + EXPIRING_WINDOW_MS) return "expiring";
  return "active";
}

export function normalizeHostingerStatus(
  status: string,
  expiresAt: string | null | undefined,
  now: Date = new Date(),
): NormalizedStatus {
  if (status === "active") return expiryStatus(expiresAt, now);
  if (status === "pending_verification" || status === "pending_setup") {
    return "pending_verification";
  }
  if (status === "expired") return "expired";
  if (status === "suspended" || status === "deleted") return "suspended";
  if (status === "pending_delete") return "pending_delete";
  if (status === "restoring") return "grace";
  if (status === "transferring") return "transferring";
  return "unknown";
}

export function hostingerNameservers(detail: HostingerDomainDetail | null): string[] {
  if (!detail) return [];
  return [
    detail.name_servers.ns1,
    detail.name_servers.ns2,
    detail.name_servers.ns3,
    detail.name_servers.ns4,
  ]
    .filter((host): host is string => typeof host === "string" && host.trim() !== "")
    .map((host) => host.toLowerCase());
}

function tldOf(name: string): string {
  const index = name.lastIndexOf(".");
  return index > 0 ? name.slice(index + 1).toLowerCase() : name;
}

export function mapHostingerDomain(
  item: HostingerDomainListItem,
  detail: HostingerDomainDetail | null,
  detailError: string | null,
  now: Date = new Date(),
): ProviderDomain {
  const name = (detail?.domain ?? item.domain ?? "").toLowerCase();
  const expiresAt = detail?.expires_at ?? item.expires_at;
  const statusRaw = detail?.status ?? item.status;
  const nameservers = hostingerNameservers(detail).map((host) => ({ host, provider: "hostinger" }));
  const syncedAt = now.toISOString();

  return {
    name,
    unicodeName: null,
    tld: tldOf(name),
    statusRaw,
    statusNorm: normalizeHostingerStatus(statusRaw, expiresAt, now),
    lifecycle: statusRaw,
    expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
    renewalAt: null,
    autoRenew: false,
    locked: detail?.is_locked ?? false,
    privacy: detail?.is_privacy_protected ?? false,
    nameservers,
    flags: {
      type: item.type,
      verification: item.verification,
      folders: item.folders,
      registeredAt: detail?.registered_at ?? null,
      message: detail?.message ?? null,
      isLockable: detail?.is_lockable ?? null,
      isPrivacyProtectionAllowed: detail?.is_privacy_protection_allowed ?? null,
      contactVerification: detail?.contact_verification ?? null,
      childNameServers: detail?.child_name_servers ?? null,
      autoRenewKnown: false,
      detailMissing: detail === null,
    },
    raw: { list: item, detail },
    lastSyncedAt: syncedAt,
    detailSyncedAt: detail ? syncedAt : null,
    syncError: detailError,
  };
}
