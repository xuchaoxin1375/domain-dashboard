import type { AccountMode, ProviderId } from "@domain-dashboard/shared";

export interface MockSeedAccount {
  key: string;
  provider: ProviderId;
  label: string;
  mode: AccountMode;
  domainCount: number;
}

export const MOCK_SEED_ACCOUNTS: MockSeedAccount[] = [
  {
    key: "mock-spaceship",
    provider: "spaceship",
    label: "个人主账号",
    mode: "read_write",
    domainCount: 420,
  },
  {
    key: "mock-hostinger",
    provider: "hostinger",
    label: "建站项目",
    mode: "read_only",
    domainCount: 330,
  },
  {
    key: "mock-openprovider",
    provider: "openprovider",
    label: "投资组合",
    mode: "read_write",
    domainCount: 250,
  },
];

export const MOCK_NEW_ACCOUNT_DOMAIN_COUNT = 60;

export const MOCK_NAMESERVER_POOLS = [
  ["ns1.edgehost.net", "ns2.edgehost.net"],
  ["ns1.northwind-dns.com", "ns2.northwind-dns.com", "ns3.northwind-dns.com"],
  ["ns1.olddns.net", "ns2.olddns.net"],
  ["ns1.olddns.net", "ns2.olddns.net", "ns3.olddns.net"],
] as const;

export const MOCK_PROVIDER_LABELS: Record<string, string> = {
  "mock-spaceship": "Spaceship",
  "mock-hostinger": "Hostinger",
  "mock-openprovider": "OpenProvider",
};
