import { createServer, type IncomingMessage, type Server } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { ProviderContext, ProviderDomain } from "../src/providers/types.js";
import {
  listUltahostDomains,
  resolveUltahostProxy,
  UltahostApiError,
} from "../src/providers/ultahost/api.js";
import { UltahostProvider } from "../src/providers/ultahost/ultahost.js";

interface FixtureResponse {
  status: number;
  headers?: Record<string, string>;
  body: unknown;
}

interface State {
  listPages: Record<number, FixtureResponse>;
  details: Record<string, FixtureResponse>;
  listOverride: FixtureResponse | null;
  writeResult: FixtureResponse | null;
  calls: Array<{
    method: string;
    action: string;
    query: Record<string, string>;
    apiKey: string;
    body: unknown;
    contentType: string;
    at: number;
  }>;
}

let server: Server;
let baseUrl = "";
let state: State;

function resetState(): State {
  return {
    listPages: {},
    details: {},
    listOverride: null,
    writeResult: null,
    calls: [],
  };
}

function domainListItem(
  id: number,
  domain: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id,
    domain,
    firstpaymentamount: "11.99",
    recurringamount: "16.99",
    registrationperiod: 1,
    registrationdate: "2026-12-18",
    nextduedate: "2027-12-18",
    status: "Active",
    registrar: "gransy",
    ...overrides,
  };
}

function domainDetail(
  id: number,
  domain: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id,
    userid: 305767,
    orderid: 365485,
    type: "Register",
    domain,
    firstpaymentamount: "11.99",
    recurringamount: "16.99",
    registrationperiod: 1,
    registrationdate: "2026-12-18",
    expirydate: "2027-12-18",
    nextduedate: "2027-12-18",
    nextinvoicedate: "2027-12-18",
    status: "Active",
    registrar: "gransy",
    subscriptionid: "sub-secret",
    promoid: 0,
    additionalnotes: "private note",
    paymentmethod: "banktransfer",
    dnsmanagement: 0,
    emailforwarding: 0,
    idprotection: 0,
    is_premium: 0,
    donotrenew: 0,
    reminders: "",
    synced: 0,
    created_at: "0000-00-00 00:00:00",
    updated_at: "0000-00-00 00:00:00",
    ...overrides,
  };
}

function ok(data: unknown, meta?: unknown): FixtureResponse {
  return {
    status: 200,
    body: { status: 200, message: "OK", ...(meta ? { meta } : {}), data },
  };
}

function context(overrides: Partial<ProviderContext> = {}): ProviderContext {
  return {
    accountId: "account-1",
    provider: "ultahost",
    credentials: { apiKey: "sk_live_secret_key", apiSecret: "" },
    now: new Date("2026-12-18T00:00:00.000Z"),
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
    const query = Object.fromEntries(url.searchParams.entries());
    const rawBody = await readBody(request);
    let parsedBody: unknown = null;
    if (rawBody.trim()) {
      try {
        parsedBody = JSON.parse(rawBody);
      } catch {
        parsedBody = rawBody;
      }
    }
    const action =
      request.method === "POST"
        ? String((parsedBody as { action?: unknown } | null)?.action ?? "")
        : (query.action ?? "");
    state.calls.push({
      method: request.method ?? "GET",
      action,
      query,
      apiKey: String(request.headers["x-api-key"] ?? ""),
      body: parsedBody,
      contentType: String(request.headers["content-type"] ?? ""),
      at: Date.now(),
    });

    const send = (fixture: FixtureResponse) => {
      response.statusCode = fixture.status;
      for (const [key, value] of Object.entries(fixture.headers ?? {})) {
        response.setHeader(key, value);
      }
      if (!response.getHeader("content-type"))
        response.setHeader("content-type", "application/json");
      response.end(typeof fixture.body === "string" ? fixture.body : JSON.stringify(fixture.body));
    };

    if (request.method === "GET" && action === "get_domains") {
      if (state.listOverride) {
        send(state.listOverride);
        return;
      }
      const offset = Number(query.offset ?? "0");
      const fixture = state.listPages[offset];
      if (fixture) {
        send(fixture);
        return;
      }
      const page = Object.values(state.listPages)[0];
      if (page) {
        send(page);
        return;
      }
      send(ok([], { total_records: 0, limit: 1, current_offset: 0, has_more: false }));
      return;
    }

    if (request.method === "GET" && action === "get_domain") {
      const id = query.domainid ?? query.domain ?? "";
      const fixture = state.details[id];
      if (!fixture) {
        send({
          status: 404,
          body: { status: 404, message: "Domain not found" },
        });
        return;
      }
      send(fixture);
      return;
    }

    if (request.method === "POST" && action === "update_nameservers") {
      if (state.writeResult) {
        send(state.writeResult);
        return;
      }
      const body = (parsedBody ?? {}) as Record<string, unknown>;
      send(
        ok({
          domainid: body.domainid,
          ns1: body.ns1,
          ns2: body.ns2,
          ...(body.ns3 ? { ns3: body.ns3 } : {}),
          ...(body.ns4 ? { ns4: body.ns4 } : {}),
          ...(body.ns5 ? { ns5: body.ns5 } : {}),
        }),
      );
      return;
    }

    send({ status: 404, body: { status: 404, message: "Not found" } });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No test server address");
  baseUrl = `http://127.0.0.1:${address.port}`;
});

beforeEach(() => {
  state = resetState();
  process.env.ULTAHOST_API_BASE = baseUrl;
  process.env.ULTAHOST_DETAIL_DELAY_MS = "0";
  delete process.env.ULTAHOST_PROXY;
  delete process.env.HTTPS_PROXY;
  delete process.env.https_proxy;
  delete process.env.HTTP_PROXY;
  delete process.env.http_proxy;
});

afterAll(async () => {
  delete process.env.ULTAHOST_API_BASE;
  delete process.env.ULTAHOST_DETAIL_DELAY_MS;
  delete process.env.ULTAHOST_PROXY;
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe("Ultahost provider connection and sync", () => {
  it("tests connection with get_domains limit=1 and reports the total count", async () => {
    state.listOverride = ok([domainListItem(1, "example.com")], {
      total_records: 12,
      limit: 1,
      current_offset: 0,
      has_more: true,
      next_offset: 1,
    });
    const provider = new UltahostProvider();
    const result = await provider.testConnection(context());
    expect(result).toEqual({
      ok: true,
      message: "凭据有效，账号下共 12 个域名。",
      total: 12,
    });
    expect(state.calls[0]).toMatchObject({
      method: "GET",
      action: "get_domains",
      query: { action: "get_domains", limit: "1", offset: "0" },
      apiKey: "sk_live_secret_key",
    });
  });

  it("paginates get_domains with meta offsets and reads details serially with placeholders", async () => {
    state.listPages = {
      0: ok([domainListItem(101, "Alpha.COM")], {
        total_records: 3,
        limit: 100,
        current_offset: 0,
        has_more: true,
        next_offset: 1,
      }),
      1: ok([domainListItem(102, "beta.com")], {
        total_records: 3,
        limit: 100,
        current_offset: 1,
        has_more: true,
        next_offset: 2,
      }),
      2: ok([domainListItem(103, "gamma.com")], {
        total_records: 3,
        limit: 100,
        current_offset: 2,
        has_more: false,
        next_offset: null,
      }),
    };
    state.details["101"] = ok(
      domainDetail(101, "Alpha.COM", { idprotection: 1, is_premium: 1, donotrenew: 0 }),
    );
    state.details["102"] = {
      status: 404,
      body: { status: 404, message: "Domain not found" },
    };
    state.details["103"] = ok(domainDetail(103, "gamma.com", { donotrenew: 1 }));

    const provider = new UltahostProvider();
    const events: Array<{ level: string; message: string }> = [];
    const domains: ProviderDomain[] = [];
    for await (const domain of provider.listDomains(
      context({ onEvent: (event) => events.push(event) }),
    )) {
      domains.push(domain);
    }
    expect(domains).toHaveLength(3);
    expect(domains.map((domain) => domain.name)).toEqual(["alpha.com", "beta.com", "gamma.com"]);
    expect(domains[0]).toMatchObject({
      tld: "com",
      statusNorm: "active",
      privacy: true,
      autoRenew: true,
      locked: false,
      nameservers: [],
    });
    expect(domains[1]).toMatchObject({
      name: "beta.com",
      detailSyncedAt: null,
      syncError: "域名不存在或不属于该 Ultahost 账号。",
    });
    expect(domains[1]?.flags).toMatchObject({ detailMissing: true, ultahostDomainId: 102 });
    expect(domains[2]?.autoRenew).toBe(false);
    expect(events).toHaveLength(1);
    expect(events[0]?.message).toContain("beta.com");
    expect(JSON.stringify(domains)).not.toContain("sub-secret");
    expect(JSON.stringify(domains)).not.toContain("private note");

    const listCalls = state.calls.filter((call) => call.action === "get_domains");
    expect(listCalls.map((call) => call.query.offset)).toEqual(["0", "1", "2"]);
    const detailCalls = state.calls.filter((call) => call.action === "get_domain");
    expect(detailCalls.map((call) => call.query.domainid)).toEqual(["101", "102", "103"]);
    expect(state.calls.every((call) => call.apiKey === "sk_live_secret_key")).toBe(true);
  });

  it("terminates sync on fatal detail errors such as rate limiting", async () => {
    state.listPages = {
      0: ok([domainListItem(201, "one.com")], {
        total_records: 1,
        current_offset: 0,
        has_more: false,
      }),
    };
    state.details["201"] = {
      status: 429,
      body: { status: 429, message: "Too many requests", retry_after: 12 },
    };
    const provider = new UltahostProvider();
    const iterate = async () => {
      for await (const _domain of provider.listDomains(context())) {
        /* consume */
      }
    };
    await expect(iterate()).rejects.toMatchObject({
      name: "UltahostApiError",
      code: "PROVIDER_RATE_LIMITED",
      message: expect.stringContaining("12"),
    });
  });

  it("maps auth, challenge, and non-JSON failures safely", async () => {
    const provider = new UltahostProvider();

    state.listOverride = {
      status: 401,
      body: { status: 401, message: "Invalid API key sk_live_secret_key" },
    };
    const auth = await provider.testConnection(context());
    expect(auth).toEqual({ ok: false, message: "Ultahost API Key 无效或无权访问。" });

    state.listOverride = {
      status: 403,
      headers: {
        "content-type": "text/html; charset=UTF-8",
        "cf-mitigated": "challenge",
      },
      body: "<!DOCTYPE html><html><head><title>Just a moment...</title></head></html>",
    };
    const challenge = await provider.testConnection(context());
    expect(challenge.ok).toBe(false);
    expect(challenge.message).toContain("Cloudflare 挑战");
    expect(challenge.message).toContain("ULTAHOST_PROXY");
    expect(challenge.message).not.toContain("sk_live_secret_key");

    state.listOverride = {
      status: 200,
      headers: { "content-type": "text/html" },
      body: "<html>not json</html>",
    };
    await expect(
      listUltahostDomains(context().credentials, { limit: 1, offset: 0 }),
    ).rejects.toMatchObject({
      code: "PROVIDER_ERROR",
      message: expect.stringContaining("ULTAHOST_PROXY"),
    });

    state.listOverride = {
      status: 403,
      body: { status: 403, message: "Key does not have access" },
    };
    await expect(
      listUltahostDomains(context().credentials, { limit: 1, offset: 0 }),
    ).rejects.toMatchObject({ code: "PROVIDER_AUTH" });

    delete process.env.ULTAHOST_PROXY;
    state.listOverride = {
      status: 429,
      body: { status: 429, message: "Too many requests", retry_after: 12 },
    };
    await expect(
      listUltahostDomains(context().credentials, { limit: 1, offset: 0 }),
    ).rejects.toMatchObject({
      code: "PROVIDER_RATE_LIMITED",
      message: expect.stringContaining("12 秒"),
    });
  });

  it("uses the get_domain details for single-domain lookup", async () => {
    state.details["example.org"] = ok(domainDetail(301, "Example.ORG"));
    const provider = new UltahostProvider();
    const mapped = await provider.getDomain(context(), "example.org");
    expect(mapped).toMatchObject({ name: "example.org", tld: "org", statusNorm: "active" });
    expect(state.calls[0]?.query).toMatchObject({ action: "get_domain", domain: "example.org" });
  });

  it("paces list and detail request starts for the same API key", async () => {
    state.listPages = {
      0: ok([domainListItem(101, "alpha.com"), domainListItem(102, "beta.com")], {
        total_records: 2,
        limit: 100,
        current_offset: 0,
        has_more: false,
      }),
    };
    state.details["101"] = ok(domainDetail(101, "alpha.com"));
    state.details["102"] = ok(domainDetail(102, "beta.com"));
    process.env.ULTAHOST_DETAIL_DELAY_MS = "40";
    try {
      const provider = new UltahostProvider();
      const domains: ProviderDomain[] = [];
      for await (const domain of provider.listDomains(context())) domains.push(domain);
      expect(domains).toHaveLength(2);
    } finally {
      process.env.ULTAHOST_DETAIL_DELAY_MS = "0";
    }
    const times = state.calls.map((call) => call.at);
    expect(state.calls.map((call) => call.action)).toEqual([
      "get_domains",
      "get_domain",
      "get_domain",
    ]);
    expect((times[1] ?? 0) - (times[0] ?? 0)).toBeGreaterThanOrEqual(32);
    expect((times[2] ?? 0) - (times[1] ?? 0)).toBeGreaterThanOrEqual(32);
  });

  it("runs different API keys in parallel while same-key requests wait", async () => {
    state.listOverride = ok([domainListItem(401, "shared.com")], {
      total_records: 1,
      limit: 1,
      current_offset: 0,
      has_more: false,
    });
    process.env.ULTAHOST_DETAIL_DELAY_MS = "60";
    try {
      const [a, b] = await Promise.all([
        listUltahostDomains({ apiKey: "key-a", apiSecret: "" }, { limit: 1, offset: 0 }),
        listUltahostDomains({ apiKey: "key-b", apiSecret: "" }, { limit: 1, offset: 0 }),
      ]);
      expect(a.data).toHaveLength(1);
      expect(b.data).toHaveLength(1);
      const parallelTimes = state.calls.map((call) => call.at);
      expect(parallelTimes).toHaveLength(2);
      expect(Math.max(...parallelTimes) - Math.min(...parallelTimes)).toBeLessThan(45);

      state = resetState();
      state.listOverride = ok([domainListItem(402, "same.com")], {
        total_records: 1,
        limit: 1,
        current_offset: 0,
        has_more: false,
      });
      await listUltahostDomains({ apiKey: "key-a", apiSecret: "" }, { limit: 1, offset: 0 });
      await listUltahostDomains({ apiKey: "key-a", apiSecret: "" }, { limit: 1, offset: 0 });
      const sameKeyTimes = state.calls.map((call) => call.at);
      expect(sameKeyTimes).toHaveLength(2);
      expect((sameKeyTimes[1] ?? 0) - (sameKeyTimes[0] ?? 0)).toBeGreaterThanOrEqual(48);
    } finally {
      process.env.ULTAHOST_DETAIL_DELAY_MS = "0";
    }
  });
});

describe("Ultahost nameserver writes and proxy resolution", () => {
  function domain(overrides: Partial<ProviderDomain> = {}): ProviderDomain {
    return {
      name: "example.com",
      unicodeName: null,
      tld: "com",
      statusRaw: "Active",
      statusNorm: "active",
      lifecycle: "Active",
      expiresAt: "2027-12-18T00:00:00.000Z",
      renewalAt: "2027-12-18T00:00:00.000Z",
      autoRenew: true,
      locked: false,
      privacy: false,
      nameservers: [],
      flags: { ultahostDomainId: 117404, nameserversKnown: false, lockKnown: false },
      raw: { id: 117404, domain: "example.com" },
      lastSyncedAt: "2026-12-18T00:00:00.000Z",
      detailSyncedAt: "2026-12-18T00:00:00.000Z",
      syncError: null,
      ...overrides,
    };
  }

  it("posts update_nameservers with ns1..ns5 and returns no readback", async () => {
    const provider = new UltahostProvider();
    const target = [
      "ns1.example.net",
      "ns2.example.net",
      "ns3.example.net",
      "ns4.example.net",
      "ns5.example.net",
    ];
    const result = await provider.updateNameservers(context(), domain(), target);
    expect(result).toEqual({
      ok: true,
      nameservers: [],
      unverifiedMessage:
        "Ultahost API 已接受名称服务器更新请求（响应回显与目标一致），但无回读接口；是否生效需到 Ultahost 控制台核对。",
    });
    const write = state.calls.find((call) => call.action === "update_nameservers");
    expect(write).toMatchObject({
      method: "POST",
      contentType: "application/json",
      apiKey: "sk_live_secret_key",
      body: {
        action: "update_nameservers",
        domainid: 117404,
        ns1: "ns1.example.net",
        ns2: "ns2.example.net",
        ns3: "ns3.example.net",
        ns4: "ns4.example.net",
        ns5: "ns5.example.net",
      },
    });
    expect(state.calls.some((call) => call.action === "get_domain")).toBe(false);
  });

  it("keeps writes unverified when the success response echo does not match the target", async () => {
    const provider = new UltahostProvider();
    const target = ["ns1.example.net", "ns2.example.net"];
    const mismatchMessage =
      "Ultahost API 返回成功，但响应回显与目标不一致，无法确认是否已提交目标名称服务器；请到 Ultahost 控制台核对。";

    state.writeResult = {
      status: 200,
      body: {
        status: 200,
        data: {
          domainid: 117404,
          ns1: "ns1.example.net",
          ns2: "ns9.example.net",
        },
      },
    };
    const nsMismatch = await provider.updateNameservers(context(), domain(), target);
    expect(nsMismatch).toEqual({
      ok: true,
      nameservers: [],
      unverifiedMessage: mismatchMessage,
    });

    state.writeResult = {
      status: 200,
      body: {
        status: 200,
        data: {
          domainid: 999,
          ns1: "ns1.example.net",
          ns2: "ns2.example.net",
        },
      },
    };
    const idMismatch = await provider.updateNameservers(context(), domain(), target);
    expect(idMismatch).toEqual({
      ok: true,
      nameservers: [],
      unverifiedMessage: mismatchMessage,
    });
    expect(state.calls.filter((call) => call.action === "update_nameservers")).toHaveLength(2);
  });

  it("validates 2–5 unique nameservers and domain id before calling the API", async () => {
    const provider = new UltahostProvider();
    expect(
      await provider.updateNameservers(context(), domain(), ["ns1.example.net"]),
    ).toMatchObject({ ok: false, errorCode: "TOO_FEW_NAMESERVERS" });
    expect(
      await provider.updateNameservers(context(), domain(), [
        "ns1.example.net",
        "ns2.example.net",
        "ns3.example.net",
        "ns4.example.net",
        "ns5.example.net",
        "ns6.example.net",
      ]),
    ).toMatchObject({ ok: false, errorCode: "TOO_MANY_NAMESERVERS" });
    expect(
      await provider.updateNameservers(context(), domain(), ["ns1.example.net", "ns1.example.net"]),
    ).toMatchObject({ ok: false, errorCode: "PROVIDER_REJECTED" });
    expect(
      await provider.updateNameservers(
        context(),
        domain({ flags: { nameserversKnown: false }, raw: {} }),
        ["ns1.example.net", "ns2.example.net"],
      ),
    ).toMatchObject({ ok: false, errorCode: "PROVIDER_REJECTED" });
    expect(state.calls).toHaveLength(0);
  });

  it("returns write failures without retrying", async () => {
    state.writeResult = {
      status: 403,
      body: { status: 403, message: "Key does not have access to this resource" },
    };
    const provider = new UltahostProvider();
    const denied = await provider.updateNameservers(context(), domain(), [
      "ns1.example.net",
      "ns2.example.net",
    ]);
    expect(denied).toMatchObject({
      ok: false,
      errorCode: "PROVIDER_AUTH",
      errorMessage: "Ultahost API Key 无效、只读或无权访问该资源。",
    });
    expect(state.calls).toHaveLength(1);

    state.writeResult = {
      status: 429,
      body: { status: 429, message: "Too many requests", retry_after: 4 },
    };
    const limited = await provider.updateNameservers(context(), domain(), [
      "ns1.example.net",
      "ns2.example.net",
    ]);
    expect(limited).toMatchObject({ ok: false, errorCode: "PROVIDER_RATE_LIMITED" });
    expect(state.calls).toHaveLength(2);
  });

  it("resolves ULTAHOST_PROXY before HTTPS_PROXY and HTTP_PROXY", () => {
    expect(
      resolveUltahostProxy({
        ULTAHOST_PROXY: "http://ultahost-proxy:1",
        HTTPS_PROXY: "http://https-proxy:2",
        HTTP_PROXY: "http://http-proxy:3",
      }),
    ).toBe("http://ultahost-proxy:1");
    expect(resolveUltahostProxy({ HTTPS_PROXY: "http://https-proxy:2" })).toBe(
      "http://https-proxy:2",
    );
    expect(resolveUltahostProxy({ https_proxy: "http://lower-https:2" })).toBe(
      "http://lower-https:2",
    );
    expect(resolveUltahostProxy({ HTTP_PROXY: "http://http-proxy:3" })).toBe("http://http-proxy:3");
    expect(resolveUltahostProxy({ ULTAHOST_PROXY: "   " })).toBeNull();
    expect(resolveUltahostProxy({})).toBeNull();
  });

  it("rejects invalid ULTAHOST_PROXY without echoing the proxy URL", async () => {
    process.env.ULTAHOST_PROXY = "socks5://user:pass@127.0.0.1:1080";
    state.listOverride = ok([], { total_records: 0 });
    let caught: unknown;
    try {
      await listUltahostDomains(context().credentials, { limit: 1, offset: 0 });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(UltahostApiError);
    expect(caught).toMatchObject({ code: "PROVIDER_ERROR" });
    expect((caught as Error).message).toContain("ULTAHOST_PROXY");
    expect((caught as Error).message).not.toContain("user:pass");
    expect((caught as Error).message).not.toContain("127.0.0.1:1080");
    expect(state.calls).toHaveLength(0);
  });
});
