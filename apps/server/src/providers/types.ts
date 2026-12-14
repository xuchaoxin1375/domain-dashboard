import type { AccountMode, ProviderCapabilities, ProviderId } from "@domain-dashboard/shared";
import type { Credentials } from "../security/credentials.js";

export interface ProviderContext {
  accountId: string;
  provider: ProviderId;
  mode: AccountMode;
  credentials: Credentials;
  now: Date;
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
  errorCode?: string;
  errorMessage?: string;
  providerRequestId?: string;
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
}
