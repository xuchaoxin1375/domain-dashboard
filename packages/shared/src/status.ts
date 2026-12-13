export const PROVIDERS = ["spaceship", "hostinger", "openprovider", "westcn", "truehost"] as const;

export type ProviderId = (typeof PROVIDERS)[number];

export const PROVIDER_LABELS: Record<ProviderId, string> = {
  spaceship: "Spaceship",
  hostinger: "Hostinger",
  openprovider: "OpenProvider",
  westcn: "West.cn",
  truehost: "Truehost",
};

export const NORMALIZED_STATUSES = [
  "active",
  "expiring",
  "expired",
  "grace",
  "redemption",
  "pending_delete",
  "suspended",
  "pending_verification",
  "transferring",
  "unknown",
] as const;

export type NormalizedStatus = (typeof NORMALIZED_STATUSES)[number];

export const STATUS_LABELS: Record<NormalizedStatus, string> = {
  active: "正常",
  expiring: "即将到期",
  expired: "已过期",
  grace: "宽限期",
  redemption: "赎回期",
  pending_delete: "待删除",
  suspended: "已停用",
  pending_verification: "待验证",
  transferring: "转移中",
  unknown: "未知",
};

export const STATUS_TONES: Record<NormalizedStatus, "ok" | "warn" | "danger" | "neutral"> = {
  active: "ok",
  expiring: "warn",
  expired: "danger",
  grace: "warn",
  redemption: "danger",
  pending_delete: "danger",
  suspended: "danger",
  pending_verification: "warn",
  transferring: "neutral",
  unknown: "neutral",
};

export function isNormalizedStatus(value: string): value is NormalizedStatus {
  return (NORMALIZED_STATUSES as readonly string[]).includes(value);
}

export interface StatusSignals {
  lifecycleStatus?: string | null;
  suspensions?: boolean | null;
  clienthold?: boolean | null;
  clientHold?: boolean | null;
  isClientHoldEnabled?: boolean | null;
  gracePeriod?: boolean | null;
  redemptionPeriod?: boolean | null;
  pendingDelete?: boolean | null;
  pendingVerification?: boolean | null;
  transferring?: boolean | null;
  rawStatus?: string | null;
  expiresAt?: string | null;
}

function includesAny(value: string | null | undefined, needles: readonly string[]): boolean {
  if (!value) return false;
  const normalized = value.toLowerCase();
  return needles.some((needle) => normalized.includes(needle));
}

/**
 * Derives the normalized lifecycle status from provider-specific signals.
 * The raw status is always preserved by the caller; this function only returns
 * the dashboard-facing bucket.
 */
export function deriveStatusNorm(signals: StatusSignals, now = Date.now()): NormalizedStatus {
  if (
    signals.suspensions === true ||
    signals.clienthold === true ||
    signals.clientHold === true ||
    signals.isClientHoldEnabled === true ||
    includesAny(signals.rawStatus, ["suspend", "hold", "clienthold"])
  ) {
    return "suspended";
  }

  if (
    signals.redemptionPeriod === true ||
    includesAny(signals.lifecycleStatus, ["redemption"]) ||
    includesAny(signals.rawStatus, ["redemption"])
  ) {
    return "redemption";
  }

  if (
    signals.gracePeriod === true ||
    includesAny(signals.lifecycleStatus, ["grace", "pendingdelete", "pending_delete"])
  ) {
    return "grace";
  }

  if (
    signals.pendingDelete === true ||
    includesAny(signals.rawStatus, ["pendingdelete", "pending_delete"])
  ) {
    return "pending_delete";
  }

  if (signals.transferring === true || includesAny(signals.rawStatus, ["transfer"])) {
    return "transferring";
  }

  if (
    signals.pendingVerification === true ||
    includesAny(signals.rawStatus, ["verification", "validate"])
  ) {
    return "pending_verification";
  }

  if (signals.expiresAt) {
    const expiresAt = Date.parse(signals.expiresAt);
    if (Number.isFinite(expiresAt)) {
      if (expiresAt <= now) return "expired";
      if (expiresAt - now <= 30 * 24 * 60 * 60 * 1000) return "expiring";
    }
  }

  return "active";
}

export function daysUntil(expiresAt: string | null | undefined, now = Date.now()): number | null {
  if (!expiresAt) return null;
  const value = Date.parse(expiresAt);
  if (!Number.isFinite(value)) return null;
  return Math.ceil((value - now) / (24 * 60 * 60 * 1000));
}
