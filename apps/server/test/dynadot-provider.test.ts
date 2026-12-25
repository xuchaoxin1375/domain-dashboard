import { createHmac } from "node:crypto";
import { createServer, type IncomingMessage, type Server } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  DynadotApiError,
  type DynadotDomainRecord,
  dynadotSignature,
} from "../src/providers/dynadot/api.js";
import { DynadotProvider } from "../src/providers/dynadot/dynadot.js";
import type { ProviderContext, ProviderDomain } from "../src/providers/types.js";

const API_KEY = "dd-key-sentinel";
const API_SECRET = "dd-secret-sentinel";

interface FixtureResponse {
  status: number;
  headers?: Record<string, string>;
  body: unknown;
}

interface RecordedCall {
  method: string;
  path: string;
  query: Record<string, string>;
  authorization: string;
  requestId: string;
  signature: string;
  signatureValid: boolean;
  accept: string;
  contentType: string;
  bodyText: string;
  body: unknown;
}

interface State {
  queue: FixtureResponse[];
  calls: RecordedCall[];
  challenge: boolean;
}

let server: Server;
let baseUrl = "";
let state: State;

function resetState(): State {
  return { queue: [], calls: [], challenge: false };
}

function ok(data?: unknown): FixtureResponse {
  return {
    status: 200,
    body: { code: 200, message: "Success", ...(data === undefined ? {} : { data }) },
  };
}

function fail(
  status: number,
  code: number,
  message: string,
  description?: string,
): FixtureResponse {
  return {
    status,
    body: {
      code,
      message,
      ...(description ? { error: { description } } : {}),
    },
  };
}

function domainRecord(
  domainName: string,
  overrides: Partial<DynadotDomainRecord> = {},
): Record<string, unknown> {
  return {
    domain_name: domainName,
    expiration_date: Date.parse("2027-12-25T00:00:00.000Z"),
    registration_date: Date.parse("2026-12-25T00:00:00.000Z"),
    status: "active",
    locked: true,
    disabled: false,
    hold: false,
    privacy: "full",
    renew_option: "auto",
    glue_info: {
      glue_type: "name_servers",
      nameserver_list: [{ server_name: "ns1.example.net" }, { server_name: "ns2.example.net" }],
    },
    ...overrides,
  };
}

function context(overrides: Partial<ProviderContext> = {}): ProviderContext {
  return {
    accountId: "account-dynadot",
    provider: "dynadot",
    credentials: { apiKey: API_KEY, apiSecret: API_SECRET },
    now: new Date("2026-12-25T00:00:00.000Z"),
    ...overrides,
  };
}

async function readBody(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString("utf8");
}

beforeAll(async () => {
  server = createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    const rawBody = await readBody(request);
    const requestId = String(request.headers["x-request-id"] ?? "");
    const signature = String(request.headers["x-signature"] ?? "");
    const expectedSignature = createHmac("sha256", API_SECRET)
      .update(`${API_KEY}\n${url.pathname}${url.search}\n${requestId}\n${rawBody}`, "utf8")
      .digest("base64");
    let parsedBody: unknown = null;
    if (rawBody.trim()) {
      try {
        parsedBody = JSON.parse(rawBody);
      } catch {
        parsedBody = rawBody;
      }
    }
    const call: RecordedCall = {
      method: request.method ?? "GET",
      path: url.pathname,
      query: Object.fromEntries(url.searchParams.entries()),
      authorization: String(request.headers.authorization ?? ""),
      requestId,
      signature,
      signatureValid: signature === expectedSignature,
      accept: String(request.headers.accept ?? ""),
      contentType: String(request.headers["content-type"] ?? ""),
      bodyText: rawBody,
      body: parsedBody,
    };
    state.calls.push(call);

    if (state.challenge) {
      response.statusCode = 403;
      response.setHeader("content-type", "text/html; charset=UTF-8");
      response.setHeader("cf-mitigated", "challenge");
      response.end("<!DOCTYPE html><html><head><title>Just a moment...</title></head></html>");
      return;
    }
    if (!call.signatureValid) {
      response.statusCode = 401;
      response.setHeader("content-type", "application/json");
      response.end(JSON.stringify({ code: 401, message: "Invalid signature" }));
      return;
    }

    const fixture = state.queue.shift();
    if (!fixture) {
      response.statusCode = 404;
      response.setHeader("content-type", "application/json");
      response.end(JSON.stringify({ code: 404, message: "No fixture" }));
      return;
    }
    response.statusCode = fixture.status;
    for (const [name, value] of Object.entries(fixture.headers ?? {})) {
      response.setHeader(name, value);
    }
    if (!response.getHeader("content-type")) {
      response.setHeader("content-type", "application/json");
    }
    response.end(typeof fixture.body === "string" ? fixture.body : JSON.stringify(fixture.body));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No test server address");
  baseUrl = `http://127.0.0.1:${address.port}/restful/v2`;
});

beforeEach(() => {
  state = resetState();
  process.env.DYNADOT_API_BASE = baseUrl;
  process.env.DYNADOT_DETAIL_DELAY_MS = "0";
});

afterAll(async () => {
  delete process.env.DYNADOT_API_BASE;
  delete process.env.DYNADOT_DETAIL_DELAY_MS;
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe("Dynadot provider client", () => {
  it("signs /accounts/info requests and reuses the account profile cache", async () => {
    state.queue.push(
      ok({
        account_info: {
          username: "dynauser",
          account_contact: {
            name: "Domain Owner",
            email: "owner@example.com",
            address1: "private street",
            phone_number: "555-0100",
          },
          account_balance: "999.00",
        },
      }),
    );
    const provider = new DynadotProvider();
    const ctx = context();
    await expect(provider.testConnection(ctx)).resolves.toEqual({
      ok: true,
      message: "凭据有效（Dynadot API v2 签名校验通过）。",
    });
    expect(state.calls).toHaveLength(1);
    const call = state.calls[0];
    expect(call).toMatchObject({
      method: "GET",
      path: "/restful/v2/accounts/info",
      authorization: `Bearer ${API_KEY}`,
      accept: "application/json",
      contentType: "application/json",
      bodyText: "",
      signatureValid: true,
    });
    expect(call?.requestId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(call?.signature).toBe(
      dynadotSignature({
        apiKey: API_KEY,
        apiSecret: API_SECRET,
        pathAndQuery: "/restful/v2/accounts/info",
        requestId: call?.requestId ?? "",
        body: "",
      }),
    );

    const profile = await provider.fetchAccountProfile(ctx);
    expect(profile).toEqual({ email: "owner@example.com", name: "Domain Owner" });
    expect(JSON.stringify(profile)).not.toContain("private street");
    expect(JSON.stringify(profile)).not.toContain("999.00");
    expect(state.calls).toHaveLength(1);
  });

  it("maps connection failures and challenge responses without leaking credentials", async () => {
    const provider = new DynadotProvider();
    const cases: Array<{ fixture?: FixtureResponse; challenge?: boolean; pattern: RegExp }> = [
      { fixture: fail(401, 401, "Unauthorized"), pattern: /API Key 或 Secret 无效/ },
      { fixture: fail(429, 429, "Too many requests"), pattern: /限流/ },
      { fixture: fail(500, 500, "Internal Server Error"), pattern: /Internal Server Error/ },
      { challenge: true, pattern: /Cloudflare/ },
    ];
    for (const item of cases) {
      state = resetState();
      if (item.challenge) state.challenge = true;
      if (item.fixture) state.queue.push(item.fixture);
      const result = await provider.testConnection(context());
      expect(result.ok).toBe(false);
      expect(result.message ?? "").toMatch(item.pattern);
      expect(result.message ?? "").not.toContain(API_KEY);
      expect(result.message ?? "").not.toContain(API_SECRET);
    }
  });

  it("paginates /domains with status=all and does not request per-domain details", async () => {
    const now = new Date("2026-12-25T00:00:00.000Z");
    state.queue.push(
      ok({
        domain_info_list: [
          domainRecord("Alpha.COM", {
            expiration_date: Date.parse("2027-12-25T00:00:00.000Z"),
          }),
          domainRecord("beta.com", {
            expiration_date: Date.parse("2026-12-30T00:00:00.000Z"),
            privacy: "off",
            renew_option: "donot",
          }),
        ],
        pagination_result: { page: 1, page_size: 100, total: 3, has_next_page: true },
      }),
      ok({
        domain_info_list: [
          domainRecord("gamma.com", {
            expiration_date: Date.parse("2027-06-01T00:00:00.000Z"),
            status: "expired",
            glue_info: undefined,
          }),
        ],
        pagination_result: { page: 2, page_size: 100, total: 3, has_next_page: false },
      }),
    );

    const provider = new DynadotProvider();
    const progress: Array<Record<string, unknown>> = [];
    const domains: ProviderDomain[] = [];
    for await (const domain of provider.listDomains(
      context({ now, onProgress: (item) => progress.push({ ...item }) }),
    )) {
      domains.push(domain);
    }

    expect(domains.map((domain) => domain.name)).toEqual(["alpha.com", "beta.com", "gamma.com"]);
    expect(domains[0]).toMatchObject({
      statusNorm: "active",
      autoRenew: true,
      locked: true,
      privacy: true,
      nameservers: [
        { host: "ns1.example.net", provider: "dynadot" },
        { host: "ns2.example.net", provider: "dynadot" },
      ],
    });
    expect(domains[1]).toMatchObject({
      statusNorm: "expiring",
      autoRenew: false,
      privacy: false,
    });
    expect(domains[2]).toMatchObject({
      statusNorm: "expired",
      nameservers: [],
      detailSyncedAt: now.toISOString(),
    });
    expect(domains[2]?.flags).toMatchObject({ nameserversKnown: false });

    expect(state.calls).toHaveLength(2);
    expect(state.calls.map((call) => call.path)).toEqual([
      "/restful/v2/domains",
      "/restful/v2/domains",
    ]);
    expect(state.calls.map((call) => call.query)).toEqual([
      { page: "1", page_size: "100", status: "all" },
      { page: "2", page_size: "100", status: "all" },
    ]);
    expect(state.calls.every((call) => call.signatureValid)).toBe(true);
    expect(progress.at(-1)).toMatchObject({
      phase: "listing",
      processed: 3,
      total: 3,
      stats: { pages: 2, listRequests: 2, detailRequests: 0 },
    });
  });

  it("stops on empty list data and rejects a non-advancing full page", async () => {
    state.queue.push(ok({}));
    const provider = new DynadotProvider();
    const empty: ProviderDomain[] = [];
    for await (const domain of provider.listDomains(context())) empty.push(domain);
    expect(empty).toEqual([]);
    expect(state.calls).toHaveLength(1);

    state = resetState();
    const repeated = Array.from({ length: 100 }, (_, index) => domainRecord(`repeat-${index}.com`));
    state.queue.push(
      ok({
        domain_info_list: repeated,
        pagination_result: { page: 1, page_size: 100, total: 200, has_next_page: true },
      }),
      ok({
        domain_info_list: repeated,
        pagination_result: { page: 2, page_size: 100, total: 200, has_next_page: true },
      }),
    );
    await expect(async () => {
      for await (const _domain of provider.listDomains(context())) {
        // consume
      }
    }).rejects.toThrow(/分页未前进/);
    expect(state.calls).toHaveLength(2);
  });

  it("gets one domain and maps HTTP 200 business 404 to DOMAIN_NOT_FOUND", async () => {
    state.queue.push(ok({ domain_info: domainRecord("Example.COM") }));
    const provider = new DynadotProvider();
    const mapped = await provider.getDomain(context(), "Example.COM.");
    expect(mapped.name).toBe("example.com");
    expect(state.calls[0]).toMatchObject({
      method: "GET",
      path: "/restful/v2/domains/example.com",
      signatureValid: true,
    });

    state.queue.push({
      status: 200,
      body: {
        code: 404,
        message: "Not Found",
        error: { description: "Can not find the domain in the account." },
      },
    });
    await expect(provider.getDomain(context(), "missing.com")).rejects.toMatchObject({
      code: "DOMAIN_NOT_FOUND",
      message: expect.stringContaining("Can not find the domain"),
    });
  });

  it("updates nameservers with PUT and verifies via domain readback", async () => {
    state.queue.push(
      { status: 200, body: { code: 200, message: "Success" } },
      ok({
        domain_info: domainRecord("example.com", {
          glue_info: {
            glue_type: "name_servers",
            nameserver_list: [
              { server_name: "ns1.example.net" },
              { server_name: "ns2.example.net" },
            ],
          },
        }),
      }),
    );
    const provider = new DynadotProvider();
    const connectedDomain: ProviderDomain = {
      name: "example.com",
      unicodeName: null,
      tld: "com",
      statusRaw: "active",
      statusNorm: "active",
      lifecycle: "active",
      expiresAt: null,
      renewalAt: null,
      autoRenew: false,
      locked: false,
      privacy: false,
      nameservers: [
        { host: "old1.example.net", provider: "dynadot" },
        { host: "old2.example.net", provider: "dynadot" },
      ],
      flags: {},
      raw: {},
      lastSyncedAt: "2026-12-25T00:00:00.000Z",
      detailSyncedAt: null,
      syncError: null,
    };
    const result = await provider.updateNameservers(context(), connectedDomain, [
      "NS1.Example.NET.",
      "ns2.example.net",
    ]);
    expect(result).toEqual({
      ok: true,
      nameservers: ["ns1.example.net", "ns2.example.net"],
    });
    const writeCall = state.calls.at(-2);
    const readbackCall = state.calls.at(-1);
    expect(writeCall).toMatchObject({
      method: "PUT",
      path: "/restful/v2/domains/example.com/nameservers",
      signatureValid: true,
      bodyText: JSON.stringify({
        nameserver_list: ["ns1.example.net", "ns2.example.net"],
      }),
    });
    expect(writeCall?.signature).toBe(
      dynadotSignature({
        apiKey: API_KEY,
        apiSecret: API_SECRET,
        pathAndQuery: "/restful/v2/domains/example.com/nameservers",
        requestId: writeCall?.requestId ?? "",
        body: writeCall?.bodyText ?? "",
      }),
    );
    expect(readbackCall).toMatchObject({
      method: "GET",
      path: "/restful/v2/domains/example.com",
      signatureValid: true,
    });
  });

  it("rejects invalid target nameservers before sending any request", async () => {
    const provider = new DynadotProvider();
    const domain: ProviderDomain = {
      name: "example.com",
      unicodeName: null,
      tld: "com",
      statusRaw: "active",
      statusNorm: "active",
      lifecycle: "active",
      expiresAt: null,
      renewalAt: null,
      autoRenew: false,
      locked: false,
      privacy: false,
      nameservers: [],
      flags: {},
      raw: {},
      lastSyncedAt: "2026-12-25T00:00:00.000Z",
      detailSyncedAt: null,
      syncError: null,
    };
    const tooFew = await provider.updateNameservers(context(), domain, ["ns1.example.net"]);
    expect(tooFew).toMatchObject({ ok: false, errorCode: "TOO_FEW_NAMESERVERS" });
    const tooMany = await provider.updateNameservers(
      context(),
      domain,
      Array.from({ length: 7 }, (_, index) => `ns${index + 1}.example.net`),
    );
    expect(tooMany).toMatchObject({ ok: false, errorCode: "TOO_MANY_NAMESERVERS" });
    const duplicate = await provider.updateNameservers(context(), domain, [
      "ns1.example.net",
      "NS1.example.net",
    ]);
    expect(duplicate).toMatchObject({ ok: false, errorCode: "PROVIDER_REJECTED" });
    const invalid = await provider.updateNameservers(context(), domain, [
      "ns1.example.net",
      "not a host",
    ]);
    expect(invalid).toMatchObject({ ok: false, errorCode: "PROVIDER_REJECTED" });
    expect(state.calls).toHaveLength(0);
  });

  it("records unverified success when readback fails and failure on write rejection", async () => {
    const domain: ProviderDomain = {
      name: "example.com",
      unicodeName: null,
      tld: "com",
      statusRaw: "active",
      statusNorm: "active",
      lifecycle: "active",
      expiresAt: null,
      renewalAt: null,
      autoRenew: false,
      locked: false,
      privacy: false,
      nameservers: [],
      flags: {},
      raw: {},
      lastSyncedAt: "2026-12-25T00:00:00.000Z",
      detailSyncedAt: null,
      syncError: null,
    };
    const provider = new DynadotProvider();
    state.queue.push(
      { status: 200, body: { code: 200, message: "Success" } },
      fail(500, 500, "Internal Server Error"),
    );
    const unverified = await provider.updateNameservers(context(), domain, [
      "ns1.example.net",
      "ns2.example.net",
    ]);
    expect(unverified).toMatchObject({ ok: true, nameservers: [] });
    expect(unverified.unverifiedMessage).toContain("推测成功");
    expect(JSON.stringify(unverified)).not.toContain(API_SECRET);

    state.queue.push(
      fail(409, 409, "Conflict", "Can not set nameserver to domain. Try again later."),
    );
    const rejected = await provider.updateNameservers(context(), domain, [
      "ns1.example.net",
      "ns2.example.net",
    ]);
    expect(rejected).toMatchObject({
      ok: false,
      errorCode: "PROVIDER_REJECTED",
      errorMessage: expect.stringContaining("Can not set nameserver"),
    });
  });

  it("terminates sync on authentication, rate limit and challenge errors", async () => {
    const provider = new DynadotProvider();
    const cases: Array<{ setup: () => void; code: string }> = [
      {
        setup: () => state.queue.push(fail(401, 401, "Unauthorized")),
        code: "PROVIDER_AUTH",
      },
      {
        setup: () => state.queue.push(fail(429, 429, "Too many requests")),
        code: "PROVIDER_RATE_LIMITED",
      },
      {
        setup: () => {
          state.challenge = true;
        },
        code: "PROVIDER_EGRESS_BLOCKED",
      },
    ];
    for (const item of cases) {
      state = resetState();
      item.setup();
      let caught: unknown = null;
      try {
        for await (const _domain of provider.listDomains(context())) {
          // consume
        }
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(DynadotApiError);
      expect((caught as DynadotApiError).code).toBe(item.code);
      expect((caught as DynadotApiError).message).not.toContain(API_KEY);
      expect((caught as DynadotApiError).message).not.toContain(API_SECRET);
    }
  });
});
