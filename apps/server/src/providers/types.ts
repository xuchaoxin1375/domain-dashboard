import type { ProviderCapabilities, ProviderId } from "@domain-dashboard/shared";

export interface ProviderContext {
  accountKey: string;
  signal?: AbortSignal;
}

export interface ProviderDomainSummary {
  provider: ProviderId;
  name: string;
  unicodeName?: string | null;
  tld: string;
  statusRaw: string;
  statusNorm: string;
  lifecycle?: string | null;
  expiresAt: string | null;
  renewalAt: string | null;
  autoRenew: boolean;
  locked: boolean;
  privacy: boolean;
  nameservers: Array<{ host: string; provider?: string }>;
  flags: Record<string, unknown>;
  raw: Record<string, unknown>;
}

export interface ConnectionResult {
  ok: boolean;
  detail?: string;
  checkedAt: string;
}

export interface NameserverState {
  hosts: string[];
}

export interface ProviderAdapter {
  readonly provider: ProviderId;
  readonly capabilities: ProviderCapabilities;
  testConnection(ctx: ProviderContext): Promise<ConnectionResult>;
  listDomains(ctx: ProviderContext): AsyncIterable<ProviderDomainSummary>;
  getDomain(ctx: ProviderContext, domain: string): Promise<ProviderDomainSummary>;
  nameservers?: {
    read(ctx: ProviderContext, domain: string): Promise<NameserverState>;
  };
}
