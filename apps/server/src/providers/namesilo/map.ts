import type { Nameserver, NormalizedStatus } from "@domain-dashboard/shared";
import type { ProviderDomain } from "../types.js";
import type {
  NamesiloDomainInfoReply,
  NamesiloDomainListItem,
  NamesiloNameservers,
} from "./api.js";

const EXPIRING_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

function tldOf(name: string): string {
  const index = name.lastIndexOf(".");
  return index > 0 ? name.slice(index + 1).toLowerCase() : name;
}

function dateOnlyToIso(value: string | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (match) {
    const iso = `${match[1]}-${match[2]}-${match[3]}T00:00:00.000Z`;
    return Number.isNaN(Date.parse(iso)) ? null : iso;
  }
  const timestamp = Date.parse(trimmed);
  return Number.isNaN(timestamp) ? null : new Date(timestamp).toISOString();
}

function expiryStatus(expiresAt: string | null, now: Date): NormalizedStatus {
  if (!expiresAt) return "unknown";
  const timestamp = Date.parse(expiresAt);
  if (Number.isNaN(timestamp)) return "unknown";
  if (timestamp <= now.getTime()) return "expired";
  if (timestamp <= now.getTime() + EXPIRING_WINDOW_MS) return "expiring";
  return "active";
}

export function normalizeNamesiloStatus(
  status: string | undefined,
  expiresAt: string | null,
  now: Date = new Date(),
): NormalizedStatus {
  const value = (status ?? "").trim().toLowerCase();
  if (value === "active") return expiryStatus(expiresAt, now);
  if (value === "expired (grace period)") return "grace";
  if (value === "expired (restore period)") return "redemption";
  if (value === "expired (pending delete)") return "pending_delete";
  if (value === "pending outbound transfer") return "transferring";
  if (value.startsWith("suspended")) return "suspended";
  if (value === "inactive")
    return expiryStatus(expiresAt, now) === "expired" ? "expired" : "unknown";
  return "unknown";
}

function yes(value: string | boolean | undefined): boolean {
  if (typeof value === "boolean") return value;
  return typeof value === "string" && value.trim().toLowerCase() === "yes";
}

function nameserverStrings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) {
    return value.flatMap((entry) => {
      if (typeof entry === "string") return [entry];
      if (entry && typeof entry === "object") {
        const nested = (entry as Record<string, unknown>).nameserver;
        return nameserverStrings(nested);
      }
      return [];
    });
  }
  if (value && typeof value === "object") {
    const record = value as NamesiloNameservers & Record<string, unknown>;
    if ("nameserver" in record) return nameserverStrings(record.nameserver);
    if ("nameservers" in record) return nameserverStrings(record.nameservers);
  }
  return [];
}

export function normalizeNamesiloHost(host: string): string {
  return host.trim().toLowerCase().replace(/\.$/, "");
}

export function namesiloNameservers(reply: NamesiloDomainInfoReply | null): Nameserver[] {
  if (!reply) return [];
  return nameserverStrings(reply.nameservers)
    .map(normalizeNamesiloHost)
    .filter((host) => host.length > 0)
    .map((host) => ({ host, provider: "namesilo" }));
}

export function mapNamesiloDomain(
  item: NamesiloDomainListItem,
  detail: NamesiloDomainInfoReply | null,
  detailError: string | null,
  now: Date = new Date(),
): ProviderDomain {
  const name = item.domain.trim().toLowerCase();
  const expiresAt = dateOnlyToIso(detail?.expires ?? item.expires);
  const statusRaw = detail?.status?.trim() || "unknown";
  const statusNorm = detail
    ? normalizeNamesiloStatus(statusRaw, expiresAt, now)
    : expiryStatus(expiresAt, now);
  const syncedAt = now.toISOString();
  const nameservers = namesiloNameservers(detail);

  return {
    name,
    unicodeName: null,
    tld: tldOf(name),
    statusRaw,
    statusNorm,
    lifecycle: detail?.status ?? null,
    expiresAt,
    renewalAt: null,
    autoRenew: yes(detail?.auto_renew),
    locked: yes(detail?.locked),
    privacy: yes(detail?.private),
    nameservers,
    flags: {
      status: detail?.status ?? null,
      emailVerificationRequired: detail?.email_verification_required ?? null,
      trafficType: detail?.traffic_type ?? null,
      portfolio: detail?.portfolio ?? null,
      forwardUrl: detail?.forward_url ?? null,
      forwardType: detail?.forward_type ?? null,
      registrationDate: detail?.created ?? item.created ?? null,
      autoRenewRaw: detail?.auto_renew ?? null,
      lockedRaw: detail?.locked ?? null,
      privacyRaw: detail?.private ?? null,
      detailMissing: detail === null,
    },
    raw: { list: item, detail },
    lastSyncedAt: syncedAt,
    detailSyncedAt: detail ? syncedAt : null,
    syncError: detailError,
  };
}
