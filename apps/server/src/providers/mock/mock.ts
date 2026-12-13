import type { ProviderCapabilities, ProviderId } from "@domain-dashboard/shared";
import type {
  ConnectionResult,
  NameserverState,
  ProviderAdapter,
  ProviderContext,
  ProviderDomainSummary,
} from "../types.js";
import { accountForContext, type MockAccountConfig } from "./config.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const PREFIXES = [
  "atlas",
  "beacon",
  "blue",
  "cobalt",
  "coral",
  "delta",
  "ember",
  "falcon",
  "forest",
  "harbor",
  "iris",
  "juniper",
  "kite",
  "lumen",
  "maple",
  "nimbus",
  "nova",
  "onyx",
  "opal",
  "orbit",
  "pearl",
  "quartz",
  "raven",
  "solar",
  "terra",
  "vertex",
  "willow",
  "zenith",
];
const SUFFIXES = [
  "labs",
  "works",
  "studio",
  "media",
  "grid",
  "house",
  "cloud",
  "digital",
  "collective",
  "systems",
  "partners",
  "zone",
  "craft",
  "hub",
  "co",
  "group",
  "network",
  "design",
];
const TLDS = [
  { tld: "com", weight: 55 },
  { tld: "net", weight: 15 },
  { tld: "org", weight: 10 },
  { tld: "io", weight: 8 },
  { tld: "dev", weight: 6 },
  { tld: "xyz", weight: 4 },
  { tld: "co", weight: 2 },
];
const DOMAIN_COUNTS: Record<string, number> = {
  "mock-spaceship": 420,
  "mock-hostinger": 330,
  "mock-openprovider": 250,
};
const NS_POOL = [
  "ns1.dnsprovider.net",
  "ns2.dnsprovider.net",
  "ns1.backupdns.io",
  "ns2.backupdns.io",
  "ns1.edgehost.net",
];

function hashSeed(input: string): number {
  let state = 2_166_136_261;
  for (let index = 0; index < input.length; index += 1) {
    state ^= input.charCodeAt(index);
    state = Math.imul(state, 16_777_619);
  }
  return state >>> 0;
}

function createRandom(seed: string): () => number {
  let state = hashSeed(seed);
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function pickTld(random: () => number): string {
  const total = TLDS.reduce((sum, entry) => sum + entry.weight, 0);
  let roll = random() * total;
  for (const entry of TLDS) {
    roll -= entry.weight;
    if (roll < 0) return entry.tld;
  }
  return TLDS[TLDS.length - 1]?.tld ?? "com";
}

function pickNameservers(random: () => number): Array<{ host: string; provider: string }> {
  const count = 2 + Math.floor(random() * 3);
  const hosts = [NS_POOL[0] ?? "ns1.dnsprovider.net"];
  while (hosts.length < count) {
    const candidate = NS_POOL[1 + Math.floor(random() * (NS_POOL.length - 1))];
    if (candidate && !hosts.includes(candidate)) hosts.push(candidate);
  }
  return hosts.map((host) => ({ host, provider: "mock" }));
}

function cloneDomain(domain: ProviderDomainSummary): ProviderDomainSummary {
  return {
    ...domain,
    nameservers: domain.nameservers.map((nameserver) => ({ ...nameserver })),
    flags: { ...domain.flags },
    raw: { ...domain.raw },
  };
}

export class MockProvider implements ProviderAdapter {
  readonly provider: ProviderId;
  readonly capabilities: ProviderCapabilities = {
    listDomains: true,
    getDomain: true,
    readNameservers: true,
    updateNameservers: false,
    dnsRecords: false,
    renew: false,
  };

  private readonly account: MockAccountConfig;
  private readonly allocator: MockNameAllocator;
  private cache: ProviderDomainSummary[] | null = null;
  readonly nameservers = {
    read: (ctx: ProviderContext, domain: string): Promise<NameserverState> =>
      this.readNameservers(ctx, domain),
  };

  constructor(account: MockAccountConfig, allocator: MockNameAllocator) {
    this.account = account;
    this.allocator = allocator;
    this.provider = account.provider;
  }

  async testConnection(_ctx: ProviderContext): Promise<ConnectionResult> {
    return {
      ok: true,
      detail: "Mock provider is reachable; no network request was made.",
      checkedAt: new Date().toISOString(),
    };
  }

  async *listDomains(_ctx: ProviderContext): AsyncIterable<ProviderDomainSummary> {
    for (const domain of this.generateDomains()) {
      yield cloneDomain(domain);
    }
  }

  snapshot(): ProviderDomainSummary[] {
    return this.generateDomains().map(cloneDomain);
  }

  async getDomain(_ctx: ProviderContext, domain: string): Promise<ProviderDomainSummary> {
    const found = this.generateDomains().find((candidate) => candidate.name === domain);
    if (!found) throw new Error(`Mock domain not found: ${domain}`);
    return cloneDomain(found);
  }

  async readNameservers(ctx: ProviderContext, domain: string): Promise<NameserverState> {
    const found = await this.getDomain(ctx, domain);
    return { hosts: found.nameservers.map((nameserver) => nameserver.host) };
  }

  private generateDomains(): ProviderDomainSummary[] {
    if (this.cache) return this.cache;
    const random = createRandom(`${this.account.key}:${this.account.provider}`);
    const count = DOMAIN_COUNTS[this.account.key] ?? 100;
    const now = Date.now();
    const domains: ProviderDomainSummary[] = [];

    for (let index = 0; index < count; index += 1) {
      const prefix = PREFIXES[Math.floor(random() * PREFIXES.length)] ?? "domain";
      const suffix = SUFFIXES[Math.floor(random() * SUFFIXES.length)] ?? "labs";
      const tld = pickTld(random);
      const name = this.allocator.allocate(`${prefix}-${suffix}`, tld);
      const roll = random();
      let statusNorm: string;
      let expiresAt: string | null;
      let lifecycle: string | null = null;

      if (roll < 0.82) {
        statusNorm = "active";
        expiresAt = new Date(now + (25 + Math.floor(random() * 400)) * DAY_MS).toISOString();
      } else if (roll < 0.87) {
        statusNorm = "expiring";
        expiresAt = new Date(now + (2 + Math.floor(random() * 29)) * DAY_MS).toISOString();
      } else if (roll < 0.89) {
        statusNorm = "expired";
        expiresAt = new Date(now - (1 + Math.floor(random() * 200)) * DAY_MS).toISOString();
      } else if (roll < 0.91) {
        statusNorm = "grace";
        lifecycle = "grace1";
        expiresAt = new Date(now - (2 + Math.floor(random() * 35)) * DAY_MS).toISOString();
      } else if (roll < 0.92) {
        statusNorm = "redemption";
        lifecycle = "redemption";
        expiresAt = new Date(now - (35 + Math.floor(random() * 90)) * DAY_MS).toISOString();
      } else if (roll < 0.93) {
        statusNorm = "suspended";
        expiresAt = new Date(now + (10 + Math.floor(random() * 250)) * DAY_MS).toISOString();
      } else if (roll < 0.94) {
        statusNorm = "pending_verification";
        expiresAt = new Date(now + (10 + Math.floor(random() * 250)) * DAY_MS).toISOString();
      } else if (roll < 0.95) {
        statusNorm = "transferring";
        expiresAt = new Date(now + (30 + Math.floor(random() * 250)) * DAY_MS).toISOString();
      } else if (roll < 0.97) {
        statusNorm = "unknown";
        expiresAt = null;
      } else {
        statusNorm = "active";
        expiresAt = new Date(now + (100 + Math.floor(random() * 300)) * DAY_MS).toISOString();
      }

      const autoRenew = random() < 0.78;
      const locked = random() < 0.82;
      const privacy = random() < 0.65;
      const renewalAt =
        autoRenew && expiresAt ? new Date(Date.parse(expiresAt) - 90 * DAY_MS).toISOString() : null;
      const statusRaw = rawStatus(this.account.provider, statusNorm, lifecycle);
      const nameservers = pickNameservers(random);

      domains.push({
        provider: this.account.provider,
        name,
        unicodeName: null,
        tld,
        statusRaw,
        statusNorm,
        lifecycle,
        expiresAt,
        renewalAt,
        autoRenew,
        locked,
        privacy,
        nameservers,
        flags: { source: "mock", providerStatus: statusRaw },
        raw: { accountKey: this.account.key, status: statusNorm },
      });
    }

    this.cache = domains;
    return domains;
  }
}

function rawStatus(provider: ProviderId, statusNorm: string, lifecycle: string | null): string {
  switch (provider) {
    case "spaceship":
      if (statusNorm === "suspended") return "suspended";
      if (lifecycle === "redemption") return "redemption";
      if (lifecycle?.startsWith("grace")) return lifecycle;
      return "registered";
    case "hostinger":
      if (statusNorm === "suspended") return "suspended";
      if (statusNorm === "grace") return "grace_period";
      if (statusNorm === "redemption") return "redemption_period";
      if (statusNorm === "expired") return "expired";
      return "active";
    case "openprovider":
      if (statusNorm === "suspended") return "clientHold";
      if (statusNorm === "redemption") return "restorable";
      if (statusNorm === "grace") return "quarantine";
      return "active";
    default:
      return statusNorm;
  }
}

export class MockNameAllocator {
  private readonly used = new Set<string>();

  allocate(base: string, tld: string): string {
    let candidate = `${base}.${tld}`;
    let counter = 2;
    while (this.used.has(candidate)) {
      candidate = `${base}-${counter}.${tld}`;
      counter += 1;
    }
    this.used.add(candidate);
    return candidate;
  }
}

export function mockProviderForAccount(
  account: MockAccountConfig,
  allocator: MockNameAllocator,
): MockProvider {
  return new MockProvider(account, allocator);
}

export function providerForContext(
  ctx: ProviderContext,
  allocator: MockNameAllocator,
): MockProvider {
  return mockProviderForAccount(accountForContext(ctx), allocator);
}
