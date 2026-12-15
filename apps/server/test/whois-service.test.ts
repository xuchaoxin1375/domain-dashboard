import type { WhoisLookupResult } from "@domain-dashboard/shared";
import type {
  BootstrapData,
  DomainRecord,
  LookupAttempt,
  LookupErrorCode,
  LookupOptions,
  LookupResult,
} from "rdapper";
import { describe, expect, it } from "vitest";
import {
  normalizeWhoisInput,
  WhoisService,
  type WhoisServiceOptions,
  whoisErrorMessage,
} from "../src/whois/lookup.js";

const BOOTSTRAP: BootstrapData = {
  version: "1.0",
  publication: "2026-12-02T00:00:00Z",
  services: [
    [["com"], ["https://rdap.example.test/com/"]],
    [["top"], ["https://rdap.example.test/top/"]],
  ],
};

function makeClock(start = Date.UTC(2026, 11, 15, 8, 0, 0)) {
  let current = start;
  return {
    now: () => current,
    advance(ms: number) {
      current += ms;
    },
  };
}

function okResult(overrides: Partial<DomainRecord> = {}): LookupResult {
  return {
    ok: true,
    record: {
      domain: "example.com",
      tld: "com",
      isRegistered: true,
      source: "rdap",
      ...overrides,
    },
    attempts: [],
  };
}

function failResult(errorCode: LookupErrorCode, error = "failed"): LookupResult {
  return { ok: false, error, errorCode, attempts: [] };
}

function createService(
  overrides: {
    lookupFn?: (domain: string, options: LookupOptions) => Promise<LookupResult>;
    fetchBootstrap?: WhoisServiceOptions["fetchBootstrap"];
    clock?: ReturnType<typeof makeClock>;
    options?: Partial<WhoisServiceOptions>;
  } = {},
) {
  const clock = overrides.clock ?? makeClock();
  const calls: Array<{ domain: string; options: LookupOptions }> = [];
  const lookupFn =
    overrides.lookupFn ??
    (async (domain: string) => okResult({ domain, registrar: { name: "Example Registrar" } }));
  const service = new WhoisService({
    now: clock.now,
    fetchBootstrap: overrides.fetchBootstrap ?? (async () => BOOTSTRAP),
    lookupFn: async (domain, options) => {
      calls.push({ domain, options });
      return lookupFn(domain, options);
    },
    ...overrides.options,
  });
  return { service, clock, calls };
}

describe("normalizeWhoisInput", () => {
  it("extracts the registrable domain and keeps invalid non-blank input", () => {
    expect(normalizeWhoisInput("  https://www.Example.com/path?x=1 ")).toEqual({
      valid: true,
      domain: "example.com",
    });
    expect(normalizeWhoisInput("sub.example.co.uk")).toEqual({
      valid: true,
      domain: "example.co.uk",
    });
    expect(normalizeWhoisInput("   ")).toBeNull();
    const invalid = normalizeWhoisInput("not a domain");
    expect(invalid?.valid).toBe(false);
    expect(invalid?.domain).toBe("not a domain");
  });
});

describe("WhoisService mapping and rdapper options", () => {
  it("maps a registered RDAP record and passes the fixed lookup options", async () => {
    const clock = makeClock();
    const { service, calls } = createService({
      clock,
      lookupFn: async (domain) => {
        clock.advance(250);
        return okResult({
          domain,
          registrar: {
            name: " Example Registrar ",
            ianaId: " 376 ",
            email: "registrar@example.com",
          },
          statuses: [
            { status: "client transfer prohibited" },
            { status: "client hold" },
            { status: "serverHold" },
          ],
          creationDate: "2020-01-01T00:00:00Z",
          updatedDate: "2025-06-01T12:30:00Z",
          expirationDate: "2027-01-01T00:00:00Z",
          nameservers: [
            { host: "NS1.Example.COM." },
            { host: "ns1.example.com" },
            { host: "ns2.example.com" },
          ],
          dnssec: { enabled: true },
          privacyEnabled: true,
          contacts: [
            { type: "abuse", email: "abuse@example.com" },
            { type: "registrant", email: "hidden@example.com" },
          ],
          rawRdap: { ldhName: "example.com", status: ["active"] },
        });
      },
    });

    const result = await service.lookup("https://www.Example.com/path");

    expect(calls).toHaveLength(1);
    expect(calls[0]?.domain).toBe("example.com");
    expect(calls[0]?.options).toMatchObject({
      rdapFollowLinks: false,
      followWhoisReferral: true,
      maxWhoisReferralHops: 2,
      includeRaw: true,
      timeoutMs: 8000,
      deadlineMs: 20000,
      customBootstrapData: BOOTSTRAP,
    });
    expect(calls[0]?.options.whoisOnly).toBeUndefined();

    expect(result).toMatchObject({
      domain: "example.com",
      status: "registered",
      source: "rdap",
      registrar: "Example Registrar",
      registrarIanaId: "376",
      statuses: ["clientTransferProhibited", "clientHold", "serverHold"],
      holdStatuses: ["clientHold", "serverHold"],
      transferLock: true,
      createdAt: "2020-01-01T00:00:00.000Z",
      updatedAt: "2025-06-01T12:30:00.000Z",
      expiresAt: "2027-01-01T00:00:00.000Z",
      nameservers: ["ns1.example.com", "ns2.example.com"],
      dnssec: true,
      privacyEnabled: true,
      abuseEmail: "abuse@example.com",
      errorCode: null,
      errorMessage: null,
      warnings: [],
      fetchedAt: "2026-12-15T08:00:00.000Z",
      durationMs: 250,
      cached: false,
    });
    expect(result.raw?.format).toBe("rdap_json");
    expect(JSON.parse(result.raw?.text ?? "{}")).toEqual({
      ldhName: "example.com",
      status: ["active"],
    });
  });

  it("marks RDAP 404 records as not_registered without inventing raw responses", async () => {
    const { service } = createService({
      lookupFn: async (domain) =>
        okResult({ domain, isRegistered: false, source: "rdap", rawRdap: undefined }),
    });
    const result = await service.lookup("example.com");
    expect(result.status).toBe("not_registered");
    expect(result.source).toBe("rdap");
    expect(result.raw).toBeNull();
    expect(result.errorCode).toBeNull();
  });

  it("keeps WHOIS fallback data and raw text", async () => {
    const { service } = createService({
      lookupFn: async (domain) =>
        okResult({
          domain,
          source: "whois",
          registrar: { name: "Fallback Registrar" },
          rawWhois: "Domain Name: example.cn\nRegistrar: Fallback Registrar\n",
          warnings: ["Skipped unsafe referral."],
        }),
    });
    const result = await service.lookup("example.cn");
    expect(result.source).toBe("whois");
    expect(result.raw).toEqual({
      format: "whois_text",
      text: "Domain Name: example.cn\nRegistrar: Fallback Registrar\n",
    });
    expect(result.warnings).toEqual(["Skipped unsafe referral."]);
    expect(result.dnssec).toBeNull();
    expect(result.privacyEnabled).toBeNull();
  });

  it("maps extended registry, registrar, status, DNSSEC and attempt fields", async () => {
    const clock = makeClock();
    const attempts: LookupAttempt[] = [
      {
        phase: "rdap",
        server: "https://rdap.example.test/com/",
        ok: true,
        durationMs: 141.6,
      },
      {
        phase: "whois",
        server: "whois.example.test",
        ok: false,
        durationMs: 52,
        errorCode: "blocked",
        error: "refused",
        stage: "read",
        partial: true,
      },
    ];
    const { service } = createService({
      clock,
      lookupFn: async (domain) => {
        clock.advance(200);
        return {
          ok: true,
          record: {
            domain,
            tld: "com",
            unicodeName: "例子.com",
            punycodeName: "xn--fsqu00a.com",
            isRegistered: true,
            source: "rdap",
            registry: "Example Registry",
            reseller: "Example Reseller",
            registrar: {
              name: "Example Registrar",
              ianaId: "376",
              url: "https://registrar.example.test",
              email: "support@registrar.example.test",
              phone: "555-0100",
              street: ["1 Example Way", "Suite 2"],
              city: "Exampleville",
              state: "CA",
              postalCode: "90001",
              country: "United States",
            },
            statuses: [
              { status: "clientTransferProhibited", description: "Transfer prohibited" },
              { status: "serverHold" },
            ],
            creationDate: "2020-01-01T00:00:00Z",
            updatedDate: "2025-06-01T12:30:00Z",
            expirationDate: "2027-01-01T00:00:00Z",
            deletionDate: "2028-01-01T00:00:00Z",
            transferLock: true,
            nameservers: [
              {
                host: "NS1.Example.test.",
                ipv4: ["192.0.2.1", "192.0.2.1"],
                ipv6: ["2001:db8::1"],
              },
              { host: "ns1.example.test", ipv4: ["192.0.2.2"] },
              { host: "ns2.example.test" },
            ],
            dnssec: {
              enabled: true,
              dsRecords: [{ keyTag: 12345, algorithm: 13, digestType: 2, digest: "ABCDEF012345" }],
            },
            privacyEnabled: false,
            contacts: [
              { type: "abuse", email: "abuse@example.test" },
              { type: "registrant", name: "Private Person", email: "hidden@example.test" },
            ],
            whoisServer: "whois.example.test",
            rdapServers: ["https://rdap.example.test/com/", "https://rdap.example.test/com/"],
            rawRdap: { ldhName: "example.com" },
          },
          attempts,
        };
      },
    });

    const result = await service.lookup("example.com");
    expect(result).toMatchObject({
      tld: "com",
      unicodeName: "例子.com",
      punycodeName: "xn--fsqu00a.com",
      registry: "Example Registry",
      reseller: "Example Reseller",
      registrarUrl: "https://registrar.example.test",
      registrarEmail: "support@registrar.example.test",
      registrarPhone: "555-0100",
      registrarAddress: "1 Example Way, Suite 2, Exampleville CA 90001, United States",
      statusDetails: [
        { status: "clientTransferProhibited", description: "Transfer prohibited", raw: null },
        { status: "serverHold", description: null, raw: null },
      ],
      deletionDate: "2028-01-01T00:00:00.000Z",
      transferLock: true,
      nameserverDetails: [
        {
          host: "ns1.example.test",
          ipv4: ["192.0.2.1", "192.0.2.2"],
          ipv6: ["2001:db8::1"],
        },
        { host: "ns2.example.test", ipv4: [], ipv6: [] },
      ],
      dsRecords: [{ keyTag: 12345, algorithm: 13, digestType: 2, digest: "ABCDEF012345" }],
      whoisServer: "whois.example.test",
      rdapServers: ["https://rdap.example.test/com/"],
      attempts: [
        {
          phase: "rdap",
          server: "https://rdap.example.test/com/",
          ok: true,
          durationMs: 142,
          errorCode: null,
          error: null,
          stage: null,
          partial: false,
        },
        {
          phase: "whois",
          server: "whois.example.test",
          ok: false,
          durationMs: 52,
          errorCode: "blocked",
          error: "refused",
          stage: "read",
          partial: true,
        },
      ],
    });
    expect(JSON.stringify(result)).not.toContain("Private Person");
    expect(JSON.stringify(result)).not.toContain("hidden@example.test");
  });

  it("keeps the attempt trace on failed results", async () => {
    const { service } = createService({
      lookupFn: async () => ({
        ok: false,
        error: "blocked",
        errorCode: "blocked",
        attempts: [
          {
            phase: "whois",
            server: "whois.example.test",
            ok: false,
            durationMs: 52.4,
            errorCode: "blocked",
            error: "blocked",
            stage: "read",
          },
        ],
      }),
    });
    const result = await service.lookup("example.com");
    expect(result.status).toBe("failed");
    expect(result.attempts).toEqual([
      {
        phase: "whois",
        server: "whois.example.test",
        ok: false,
        durationMs: 52,
        errorCode: "blocked",
        error: "blocked",
        stage: "read",
        partial: false,
      },
    ]);
  });

  it("returns invalid without any network call for invalid input", async () => {
    const { service, calls } = createService();
    const result = await service.lookup("not a domain");
    expect(result).toMatchObject({
      status: "invalid",
      errorCode: "INVALID_DOMAIN",
      errorMessage: "域名格式无效或不是可注册域名。",
      source: null,
      raw: null,
      durationMs: 0,
      cached: false,
    });
    expect(calls).toHaveLength(0);
  });

  it("truncates oversized raw responses and warns on unparseable dates", async () => {
    const { service } = createService({
      options: { rawMaxChars: 20 },
      lookupFn: async (domain) =>
        okResult({
          domain,
          creationDate: "not-a-date",
          updatedDate: "also-bad",
          expirationDate: "bad",
          rawWhois: "x".repeat(50),
          source: "whois",
        }),
    });
    const result = await service.lookup("example.com");
    expect(result.raw).toEqual({ format: "whois_text", text: "x".repeat(20) });
    expect(result.createdAt).toBeNull();
    expect(result.updatedAt).toBeNull();
    expect(result.expiresAt).toBeNull();
    expect(result.warnings).toEqual(
      expect.arrayContaining(["注册时间无法解析，已忽略。", "原始响应超过 20 个字符，已截断。"]),
    );
  });
});

describe("WhoisService state judgement and errors", () => {
  const cases: Array<{ code: LookupErrorCode; status: WhoisLookupResult["status"] }> = [
    { code: "timeout", status: "timeout" },
    { code: "rate_limited", status: "failed" },
    { code: "blocked", status: "failed" },
    { code: "no_server", status: "failed" },
    { code: "invalid_tld", status: "failed" },
    { code: "rdap_unavailable", status: "failed" },
    { code: "no_data", status: "failed" },
    { code: "unparseable", status: "failed" },
    { code: "connect_failed", status: "failed" },
    { code: "http_error", status: "failed" },
    { code: "invalid_input", status: "failed" },
    { code: "aborted", status: "failed" },
    { code: "unsupported_runtime", status: "failed" },
    { code: "unknown", status: "failed" },
  ];

  for (const { code, status } of cases) {
    it(`maps ${code} to ${status}, never not_registered`, async () => {
      const { service } = createService({ lookupFn: async () => failResult(code) });
      const result = await service.lookup("example.com");
      expect(result.status).toBe(status);
      expect(result.status).not.toBe("not_registered");
      expect(result.errorCode).toBe(code);
      expect(result.errorMessage).toBe(whoisErrorMessage(code));
      expect(result.source).toBeNull();
      expect(result.raw).toBeNull();
    });
  }

  it("treats a missing record as unparseable failure", async () => {
    const { service } = createService({
      lookupFn: async () => ({ ok: true, attempts: [] }),
    });
    const result = await service.lookup("example.com");
    expect(result.status).toBe("failed");
    expect(result.errorCode).toBe("unparseable");
  });

  it("maps unexpected exceptions to INTERNAL_LOOKUP_ERROR", async () => {
    const { service } = createService({
      lookupFn: async () => {
        throw new Error("boom");
      },
    });
    const result = await service.lookup("example.com");
    expect(result.status).toBe("failed");
    expect(result.errorCode).toBe("INTERNAL_LOOKUP_ERROR");
    expect(result.errorMessage).toBe(whoisErrorMessage("unknown"));
  });
});

describe("WhoisService cache", () => {
  it("shares cache across normalized variants and honors TTL and force refresh", async () => {
    const clock = makeClock();
    let counter = 0;
    const { service, calls } = createService({
      clock,
      lookupFn: async (domain) => {
        counter += 1;
        clock.advance(100);
        return okResult({ domain, registrar: { name: `Registrar ${counter}` } });
      },
    });

    const first = await service.lookup("https://www.example.com/path");
    expect(first.cached).toBe(false);
    expect(first.registrar).toBe("Registrar 1");
    expect(first.fetchedAt).toBe("2026-12-15T08:00:00.000Z");
    expect(first.durationMs).toBe(100);

    clock.advance(1_000);
    const hit = await service.lookup("sub.example.com");
    expect(hit.cached).toBe(true);
    expect(hit.registrar).toBe("Registrar 1");
    expect(hit.fetchedAt).toBe(first.fetchedAt);
    expect(hit.durationMs).toBe(100);
    expect(calls).toHaveLength(1);

    clock.advance(1_000);
    const refreshed = await service.lookup("example.com", { forceRefresh: true });
    expect(refreshed.cached).toBe(false);
    expect(refreshed.registrar).toBe("Registrar 2");
    expect(calls).toHaveLength(2);

    clock.advance(60 * 60 * 1000 + 1);
    const expired = await service.lookup("example.com");
    expect(expired.cached).toBe(false);
    expect(expired.registrar).toBe("Registrar 3");
    expect(calls).toHaveLength(3);
  });

  it("does not cache failures or timeouts and does not overwrite a cached success on failed refresh", async () => {
    const clock = makeClock();
    let mode: "success" | "timeout" = "success";
    const { service, calls } = createService({
      clock,
      lookupFn: async (domain) =>
        mode === "success" ? okResult({ domain }) : failResult("timeout"),
    });

    await service.lookup("example.com");
    mode = "timeout";
    const failed = await service.lookup("example.com", { forceRefresh: true });
    expect(failed.status).toBe("timeout");
    expect(failed.cached).toBe(false);
    const cached = await service.lookup("example.com");
    expect(cached.cached).toBe(true);
    expect(cached.status).toBe("registered");
    expect(calls).toHaveLength(2);

    mode = "timeout";
    const firstFailure = await service.lookup("fresh.com");
    const secondFailure = await service.lookup("fresh.com");
    expect(firstFailure.cached).toBe(false);
    expect(secondFailure.cached).toBe(false);
    expect(calls.filter((call) => call.domain === "fresh.com")).toHaveLength(2);
  });

  it("evicts the least recently used entry when full", async () => {
    const { service, calls } = createService({ options: { cacheMaxEntries: 2 } });
    await service.lookup("a.com");
    await service.lookup("b.com");
    await service.lookup("c.com");
    expect(calls.map((call) => call.domain)).toEqual(["a.com", "b.com", "c.com"]);

    const aAgain = await service.lookup("a.com");
    expect(aAgain.cached).toBe(false);
    expect(calls.map((call) => call.domain)).toEqual(["a.com", "b.com", "c.com", "a.com"]);
    const cHit = await service.lookup("c.com");
    expect(cHit.cached).toBe(true);
    expect(calls).toHaveLength(4);
  });
});

describe("WhoisService IANA bootstrap cache", () => {
  it("falls back to whoisOnly when bootstrap fails and respects the negative cache", async () => {
    const clock = makeClock();
    let fetchCount = 0;
    const { service, calls } = createService({
      clock,
      fetchBootstrap: async () => {
        fetchCount += 1;
        throw new Error("offline");
      },
    });

    const first = await service.lookup("example.com");
    expect(first.status).toBe("registered");
    expect(fetchCount).toBe(1);
    expect(calls[0]?.options.whoisOnly).toBe(true);
    expect(calls[0]?.options.customBootstrapData).toBeUndefined();

    clock.advance(60_000);
    await service.lookup("example.net");
    expect(fetchCount).toBe(1);
    expect(calls[1]?.options.whoisOnly).toBe(true);

    clock.advance(5 * 60 * 1000);
    await service.lookup("example.org");
    expect(fetchCount).toBe(2);
    expect(calls[2]?.options.whoisOnly).toBe(true);
  });

  it("keeps using stale bootstrap data when a refresh fails, then keeps it during negative cache", async () => {
    const clock = makeClock();
    let fetchCount = 0;
    let failFetch = false;
    const { service, calls } = createService({
      clock,
      fetchBootstrap: async () => {
        fetchCount += 1;
        if (failFetch) throw new Error("offline");
        return BOOTSTRAP;
      },
    });

    await service.lookup("one.com");
    expect(calls[0]?.options.customBootstrapData).toEqual(BOOTSTRAP);

    failFetch = true;
    clock.advance(24 * 60 * 60 * 1000 + 1);
    await service.lookup("two.com");
    expect(fetchCount).toBe(2);
    expect(calls[1]?.options.customBootstrapData).toEqual(BOOTSTRAP);
    expect(calls[1]?.options.whoisOnly).toBeUndefined();

    clock.advance(60_000);
    await service.lookup("three.com");
    expect(fetchCount).toBe(2);
    expect(calls[2]?.options.customBootstrapData).toEqual(BOOTSTRAP);
  });

  it("deduplicates concurrent bootstrap fetches", async () => {
    let fetchCount = 0;
    let resolveBootstrap: (value: BootstrapData) => void = () => undefined;
    const pending = new Promise<BootstrapData>((resolve) => {
      resolveBootstrap = resolve;
    });
    const { service } = createService({
      fetchBootstrap: async () => {
        fetchCount += 1;
        return pending;
      },
    });

    const first = service.lookup("one.com");
    const second = service.lookup("two.com");
    await Promise.resolve();
    expect(fetchCount).toBe(1);
    resolveBootstrap(BOOTSTRAP);
    const [a, b] = await Promise.all([first, second]);
    expect(a.status).toBe("registered");
    expect(b.status).toBe("registered");
    expect(fetchCount).toBe(1);
  });
});
