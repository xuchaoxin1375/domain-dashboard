import { describe, expect, it } from "vitest";
import {
  domainWhoisLookupRequestSchema,
  MAX_WHOIS_BATCH,
  whoisJobCreateRequestSchema,
  whoisJobResponseSchema,
  whoisLookupRequestSchema,
  whoisLookupResultSchema,
} from "./whois.js";

const lookupResult = {
  domain: "example.com",
  status: "registered",
  source: "rdap",
  tld: "com",
  unicodeName: null,
  punycodeName: null,
  registry: "Example Registry",
  reseller: null,
  registrar: "Example Registrar",
  registrarIanaId: "376",
  registrarUrl: "https://registrar.example.com",
  registrarEmail: "support@registrar.example.com",
  registrarPhone: "+1.5550100",
  registrarAddress: "1 Example Way, Exampleville, CA 90001, United States",
  statuses: ["clientTransferProhibited"],
  statusDetails: [
    {
      status: "clientTransferProhibited",
      description: "Transfer prohibited by registrar",
      raw: "client transfer prohibited",
    },
  ],
  holdStatuses: [],
  createdAt: "2020-01-01T00:00:00.000Z",
  updatedAt: null,
  expiresAt: "2027-01-01T00:00:00.000Z",
  deletionDate: null,
  transferLock: true,
  nameservers: ["ns1.example.com"],
  nameserverDetails: [{ host: "ns1.example.com", ipv4: ["192.0.2.1"], ipv6: [] }],
  dnssec: true,
  dsRecords: [{ keyTag: 12345, algorithm: 13, digestType: 2, digest: "ABCDEF012345" }],
  privacyEnabled: false,
  abuseEmail: "abuse@example.com",
  whoisServer: "whois.example.com",
  rdapServers: ["https://rdap.example.com/"],
  attempts: [
    {
      phase: "rdap",
      server: "https://rdap.example.com/",
      ok: true,
      durationMs: 120,
      errorCode: null,
      error: null,
      stage: null,
      partial: false,
    },
  ],
  errorCode: null,
  errorMessage: null,
  warnings: [],
  fetchedAt: "2026-12-15T08:00:00.000Z",
  durationMs: 120,
  cached: false,
  raw: { format: "rdap_json", text: "{}" },
} as const;

function withoutRaw() {
  const { raw: _raw, ...item } = lookupResult;
  return item;
}

describe("whois contracts", () => {
  it("parses a terminal lookup result and rejects unknown statuses", () => {
    expect(whoisLookupResultSchema.parse(lookupResult)).toMatchObject({
      domain: "example.com",
      status: "registered",
      source: "rdap",
      registry: "Example Registry",
      registrarUrl: "https://registrar.example.com",
      transferLock: true,
      nameserverDetails: [{ host: "ns1.example.com", ipv4: ["192.0.2.1"], ipv6: [] }],
      dsRecords: [{ keyTag: 12345, algorithm: 13, digestType: 2, digest: "ABCDEF012345" }],
      attempts: [{ phase: "rdap", ok: true, durationMs: 120 }],
    });
    expect(whoisLookupResultSchema.safeParse({ ...lookupResult, status: "queued" }).success).toBe(
      false,
    );
  });

  it("parses current job responses with queued items that lack lookup fields", () => {
    const parsed = whoisJobResponseSchema.parse({
      job: {
        id: "job-1",
        status: "running",
        createdAt: "2026-12-15T08:00:00.000Z",
        startedAt: "2026-12-15T08:00:00.000Z",
        finishedAt: null,
        summary: {
          total: 1,
          completed: 0,
          queued: 1,
          running: 0,
          registered: 0,
          notRegistered: 0,
          invalid: 0,
          timeout: 0,
          failed: 0,
          cached: 0,
        },
        items: [
          {
            ...withoutRaw(),
            status: "queued",
            source: null,
            fetchedAt: null,
            durationMs: 0,
          },
        ],
      },
    });
    expect(parsed.job?.items[0]?.status).toBe("queued");
  });

  it("validates lookup defaults and job create limits", () => {
    expect(domainWhoisLookupRequestSchema.parse(undefined)).toEqual({});
    expect(domainWhoisLookupRequestSchema.parse({ refresh: true })).toEqual({ refresh: true });
    expect(domainWhoisLookupRequestSchema.safeParse({ refresh: "yes" }).success).toBe(false);
    expect(whoisLookupRequestSchema.parse({ domain: " example.com " })).toEqual({
      domain: "example.com",
    });
    expect(whoisLookupRequestSchema.parse({ domain: "example.com", refresh: true })).toEqual({
      domain: "example.com",
      refresh: true,
    });
    expect(whoisLookupRequestSchema.strict().safeParse({ domain: "   " }).success).toBe(false);
    expect(whoisLookupRequestSchema.safeParse({ domain: "" }).success).toBe(false);
    expect(whoisLookupRequestSchema.safeParse({ domain: "example.com", extra: 1 }).success).toBe(
      false,
    );
    expect(whoisJobCreateRequestSchema.safeParse({ domains: ["   "] }).success).toBe(false);
    expect(
      whoisJobCreateRequestSchema.safeParse({
        domains: Array.from({ length: MAX_WHOIS_BATCH + 1 }, (_, index) => `d${index}.com`),
      }).success,
    ).toBe(false);
    expect(
      whoisJobCreateRequestSchema.parse({ domains: ["example.com", "  "] }).domains,
    ).toHaveLength(2);
  });
});
