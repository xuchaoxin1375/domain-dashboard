import type { ProviderCapabilities } from "@domain-dashboard/shared";
import type { ProviderContext } from "../types.js";

export interface MockAccountConfig {
  key: string;
  provider: "spaceship" | "hostinger" | "openprovider";
  label: string;
  mode: "read_only" | "read_write";
  capabilities: ProviderCapabilities;
}

const readOnlyCapabilities: ProviderCapabilities = {
  listDomains: true,
  getDomain: true,
  readNameservers: true,
  updateNameservers: false,
  dnsRecords: false,
  renew: false,
};

export const MOCK_ACCOUNTS: MockAccountConfig[] = [
  {
    key: "mock-spaceship",
    provider: "spaceship",
    label: "Mock · Spaceship",
    mode: "read_only",
    capabilities: readOnlyCapabilities,
  },
  {
    key: "mock-hostinger",
    provider: "hostinger",
    label: "Mock · Hostinger",
    mode: "read_only",
    capabilities: readOnlyCapabilities,
  },
  {
    key: "mock-openprovider",
    provider: "openprovider",
    label: "Mock · OpenProvider",
    mode: "read_only",
    capabilities: readOnlyCapabilities,
  },
];

export function accountForContext(ctx: ProviderContext): MockAccountConfig {
  const account = MOCK_ACCOUNTS.find((candidate) => candidate.key === ctx.accountKey);
  if (!account) throw new Error(`Unknown mock account: ${ctx.accountKey}`);
  return account;
}
