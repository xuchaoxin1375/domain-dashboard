import type {
  DomainDnssecStatus,
  ProviderCapabilities,
  ProviderId,
  SyncProgress,
  SyncRunEventLevel,
  SyncRunItemStats,
} from "@domain-dashboard/shared";
import type { Credentials } from "../security/credentials.js";

export interface ProviderSyncProgress extends SyncProgress {
  stats?: Partial<SyncRunItemStats>;
}

export interface ProviderSyncEvent {
  level: SyncRunEventLevel;
  message: string;
}

export interface ProviderContext {
  accountId: string;
  provider: ProviderId;
  credentials: Credentials;
  /** 外部提供的域名清单；Wix 等没有全量列表接口的注册商使用，其他适配器忽略。 */
  domainInventory?: string[];
  now: Date;
  signal?: AbortSignal;
  onProgress?: (progress: ProviderSyncProgress) => void;
  onEvent?: (event: ProviderSyncEvent) => void;
}

export class SyncAbortError extends Error {
  constructor() {
    super("Sync cancelled.");
    this.name = "SyncAbortError";
  }
}

export function isSyncAbortError(error: unknown): boolean {
  return error instanceof SyncAbortError || (error instanceof Error && error.name === "AbortError");
}

export interface ProviderDomain {
  name: string;
  unicodeName: string | null;
  tld: string;
  statusRaw: string;
  statusNorm: import("@domain-dashboard/shared").NormalizedStatus;
  lifecycle: string | null;
  expiresAt: string | null;
  renewalAt: string | null;
  autoRenew: boolean;
  locked: boolean;
  privacy: boolean;
  nameservers: Array<{ host: string; provider?: string }>;
  flags: Record<string, unknown>;
  raw: Record<string, unknown>;
  lastSyncedAt: string;
  detailSyncedAt: string | null;
  syncError: string | null;
}

export interface WriteResult {
  ok: boolean;
  nameservers?: string[];
  /** Safe message when the provider accepted a write but no readback can verify it. */
  unverifiedMessage?: string;
  errorCode?: string;
  errorMessage?: string;
  providerRequestId?: string;
}

export interface ProviderDnssecSnapshot {
  status: DomainDnssecStatus;
  isDnssecEnabled: boolean | null;
  dnssec: string | null;
  dnssecKeys: unknown[] | null;
}

export interface ProviderDnssecWriteResult {
  ok: boolean;
  /** null means the write was accepted but no readback could be obtained or verified. */
  readback?: ProviderDnssecSnapshot | null;
  errorCode?: string;
  errorMessage?: string;
}

/** 账号资料白名单字段；缺失或空白字段不覆盖本地值。 */
export interface ProviderAccountProfile {
  email?: string | null;
  name?: string | null;
  externalId?: string | null;
}

export interface ProviderAdapter {
  readonly provider: ProviderId;
  readonly capabilities: ProviderCapabilities;
  testConnection(
    ctx: ProviderContext,
  ): Promise<{ ok: boolean; message: string | null; total?: number }>;
  listDomains(ctx: ProviderContext): AsyncIterable<ProviderDomain>;
  getDomain(ctx: ProviderContext, name: string): Promise<ProviderDomain>;
  readNameservers(domain: ProviderDomain): Promise<string[]>;
  updateNameservers(
    ctx: ProviderContext,
    domain: ProviderDomain,
    target: string[],
  ): Promise<WriteResult>;
  readDnssec?(ctx: ProviderContext, domain: ProviderDomain): Promise<ProviderDnssecSnapshot>;
  disableDnssec?(ctx: ProviderContext, domain: ProviderDomain): Promise<ProviderDnssecWriteResult>;
  fetchAccountProfile?(ctx: ProviderContext): Promise<ProviderAccountProfile>;
}
