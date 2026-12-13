import type { NormalizedStatus, ProviderId } from "@domain-dashboard/shared";
import type { ProviderDomain } from "../types.js";
import { MOCK_NAMESERVER_POOLS } from "./config.js";

const DAY = 86_400_000;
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
  "amber",
  "cedar",
  "drift",
  "echo",
  "fable",
  "granite",
  "haven",
  "indigo",
  "jasper",
  "keystone",
  "linen",
  "meadow",
  "north",
  "oak",
  "pine",
  "quiet",
  "river",
  "summit",
  "tide",
  "umber",
  "valley",
  "wren",
  "yarrow",
  "zephyr",
  "arc",
  "bay",
  "crest",
  "dawn",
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
  "ventures",
  "foundry",
  "supply",
  "market",
  "signal",
  "field",
  "path",
  "stack",
  "point",
];
const TLDS: Array<[string, number]> = [
  ["com", 54],
  ["net", 15],
  ["org", 10],
  ["io", 8],
  ["dev", 6],
  ["xyz", 4],
  ["co", 3],
];

export class MockNameAllocator {
  private readonly used: Set<string>;

  constructor(existing: Iterable<string> = []) {
    this.used = new Set(existing);
  }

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

function pick<T>(random: () => number, values: readonly T[]): T {
  return values[Math.floor(random() * values.length)] ?? values[0]!;
}

function weightedTld(random: () => number): string {
  const total = TLDS.reduce((sum, entry) => sum + entry[1], 0);
  let roll = random() * total;
  for (const [tld, weight] of TLDS) {
    roll -= weight;
    if (roll < 0) return tld;
  }
  return "com";
}

function rawStatus(
  provider: ProviderId,
  status: NormalizedStatus,
  lifecycle: string | null,
): string {
  if (provider === "spaceship") {
    if (status === "suspended") return "suspended";
    if (lifecycle === "redemption") return "redemption";
    if (lifecycle?.startsWith("grace")) return lifecycle;
    return "registered";
  }
  if (provider === "hostinger") {
    if (status === "suspended") return "suspended";
    if (status === "grace") return "grace_period";
    if (status === "redemption") return "redemption_period";
    if (status === "expired") return "expired";
    return "active";
  }
  if (provider === "openprovider") {
    if (status === "suspended") return "clientHold";
    if (status === "redemption") return "restorable";
    if (status === "grace") return "quarantine";
    return "active";
  }
  return status;
}

export function createMockDomains(input: {
  seed: string;
  provider: ProviderId;
  count: number;
  allocator: MockNameAllocator;
  now: Date;
}): ProviderDomain[] {
  const random = createRandom(input.seed);
  const domains: ProviderDomain[] = [];

  for (let index = 0; index < input.count; index += 1) {
    const prefix = pick(random, PREFIXES);
    const suffix = pick(random, SUFFIXES);
    const tld = weightedTld(random);
    const name = input.allocator.allocate(`${prefix}-${suffix}`, tld);
    const roll = random();
    let status: NormalizedStatus;
    let lifecycle: string | null = null;
    let expiresAt: string | null;

    if (roll < 0.055) {
      status = "expiring";
      expiresAt = new Date(
        input.now.getTime() + (1 + Math.floor(random() * 30)) * DAY,
      ).toISOString();
    } else if (roll < 0.075) {
      status = "expired";
      expiresAt = new Date(
        input.now.getTime() - (1 + Math.floor(random() * 120)) * DAY,
      ).toISOString();
    } else if (roll < 0.083) {
      status = "grace";
      lifecycle = "grace1";
      expiresAt = new Date(
        input.now.getTime() - (2 + Math.floor(random() * 38)) * DAY,
      ).toISOString();
    } else if (roll < 0.088) {
      status = "redemption";
      lifecycle = "redemption";
      expiresAt = new Date(
        input.now.getTime() - (35 + Math.floor(random() * 60)) * DAY,
      ).toISOString();
    } else if (roll < 0.1) {
      status = "suspended";
      expiresAt = new Date(
        input.now.getTime() + (10 + Math.floor(random() * 250)) * DAY,
      ).toISOString();
    } else if (roll < 0.108) {
      status = "pending_verification";
      expiresAt = new Date(
        input.now.getTime() + (10 + Math.floor(random() * 250)) * DAY,
      ).toISOString();
    } else if (roll < 0.114) {
      status = "transferring";
      expiresAt = new Date(
        input.now.getTime() + (30 + Math.floor(random() * 250)) * DAY,
      ).toISOString();
    } else if (roll < 0.128) {
      status = "unknown";
      expiresAt = null;
    } else {
      status = "active";
      expiresAt = new Date(
        input.now.getTime() + (31 + Math.floor(random() * 470)) * DAY,
      ).toISOString();
    }

    const autoRenew = random() < 0.78;
    const locked = random() < 0.8;
    const privacy = random() < 0.62;
    const pool = pick(random, MOCK_NAMESERVER_POOLS);
    const nameservers = pool.map((host) => ({ host, provider: "mock" }));
    const lastSyncedAt = new Date(
      input.now.getTime() - (2 + Math.floor(random() * 2880)) * 60_000,
    ).toISOString();
    const statusRaw = rawStatus(input.provider, status, lifecycle);
    const syncError = random() < 0.025 ? "上次同步失败：注册商限流，稍后自动重试。" : null;

    domains.push({
      name,
      unicodeName: null,
      tld,
      statusRaw,
      statusNorm: status,
      lifecycle,
      expiresAt,
      renewalAt:
        autoRenew && expiresAt
          ? new Date(new Date(expiresAt).getTime() - 90 * DAY).toISOString()
          : null,
      autoRenew,
      locked,
      privacy,
      nameservers,
      flags: { source: "mock", providerStatus: statusRaw },
      raw: { accountSeed: input.seed, status },
      lastSyncedAt,
      detailSyncedAt: random() < 0.86 ? lastSyncedAt : null,
      syncError,
    });
  }

  return domains;
}
