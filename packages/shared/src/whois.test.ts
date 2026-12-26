import { describe, expect, it } from "vitest";
import {
  DEFAULT_WHOIS_CONCURRENCY,
  domainWhoisLookupRequestSchema,
  MAX_WHOIS_BATCH,
  MAX_WHOIS_CONCURRENCY,
  whoisConcurrencySchema,
  whoisExportQuerySchema,
  whoisHistoryDeleteBatchRequestSchema,
  whoisHistoryListQuerySchema,
  whoisHistoryListResponseSchema,
  whoisJobCreateRequestSchema,
  whoisJobResponseSchema,
  whoisJobRetryRequestSchema,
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
        concurrency: 4,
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
            startedAt: null,
            source: null,
            fetchedAt: null,
            durationMs: 0,
          },
        ],
      },
    });
    expect(parsed.job?.items[0]?.status).toBe("queued");
    expect(parsed.job?.concurrency).toBe(4);
  });

  it("validates concurrency bounds and history contracts", () => {
    expect(DEFAULT_WHOIS_CONCURRENCY).toBe(2);
    expect(whoisConcurrencySchema.parse(1)).toBe(1);
    expect(whoisConcurrencySchema.parse(MAX_WHOIS_CONCURRENCY)).toBe(MAX_WHOIS_CONCURRENCY);
    for (const value of [0, 33, 1.5, "2", -1]) {
      expect(whoisConcurrencySchema.safeParse(value).success).toBe(false);
    }
    expect(whoisHistoryListQuerySchema.parse({})).toMatchObject({ page: 1, pageSize: 20 });
    expect(whoisHistoryListQuerySchema.safeParse({ pageSize: 101 }).success).toBe(false);
    expect(whoisHistoryListQuerySchema.safeParse({ status: "unknown" }).success).toBe(false);
    expect(whoisHistoryListQuerySchema.parse({ page: "2", pageSize: "50" })).toMatchObject({
      page: 2,
      pageSize: 50,
    });
    expect(whoisHistoryDeleteBatchRequestSchema.safeParse({ ids: [] }).success).toBe(false);
    expect(whoisHistoryDeleteBatchRequestSchema.safeParse({ ids: ["job-1"] }).success).toBe(true);
    expect(
      whoisHistoryListResponseSchema.safeParse({
        items: [
          {
            id: "job-1",
            status: "interrupted",
            concurrency: 2,
            createdAt: "2026-12-20T08:00:00.000Z",
            startedAt: "2026-12-20T08:00:00.000Z",
            finishedAt: "2026-12-20T08:00:05.000Z",
            summary: {
              total: 1,
              completed: 1,
              queued: 0,
              running: 0,
              registered: 0,
              notRegistered: 0,
              invalid: 0,
              timeout: 0,
              failed: 1,
              cached: 0,
            },
          },
        ],
        page: 1,
        pageSize: 20,
        total: 1,
      }).success,
    ).toBe(true);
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

  it("validates retry subset and export subset contracts", () => {
    expect(whoisJobRetryRequestSchema.parse({})).toEqual({});
    expect(whoisJobRetryRequestSchema.parse({ domains: [" example.com "] })).toEqual({
      domains: ["example.com"],
    });
    expect(whoisJobRetryRequestSchema.safeParse({ domains: [] }).success).toBe(false);
    expect(whoisJobRetryRequestSchema.safeParse({ domains: ["example.com", "  "] }).success).toBe(
      false,
    );
    expect(
      whoisJobRetryRequestSchema.safeParse({ domains: ["example.com"], extra: 1 }).success,
    ).toBe(false);
    expect(
      whoisJobRetryRequestSchema.safeParse({
        domains: Array.from({ length: MAX_WHOIS_BATCH + 1 }, (_, index) => `d${index}.com`),
      }).success,
    ).toBe(false);

    expect(whoisExportQuerySchema.parse({}).domain).toBeUndefined();
    expect(whoisExportQuerySchema.parse({ domain: "example.com" }).domain).toEqual(["example.com"]);
    expect(
      whoisExportQuerySchema.parse({ domain: ["example.com", "example.com", "", " b.com "] })
        .domain,
    ).toEqual(["example.com", "b.com"]);
    expect(whoisExportQuerySchema.parse({ domain: [] }).domain).toBeUndefined();
    expect(whoisExportQuerySchema.parse({ domain: ["   "] }).domain).toBeUndefined();
    expect(whoisExportQuerySchema.safeParse({ domain: "example.com", extra: 1 }).success).toBe(
      false,
    );
    expect(
      whoisExportQuerySchema.safeParse({
        domain: Array.from({ length: MAX_WHOIS_BATCH + 1 }, (_, index) => `d${index}.com`),
      }).success,
    ).toBe(false);
  });
});
