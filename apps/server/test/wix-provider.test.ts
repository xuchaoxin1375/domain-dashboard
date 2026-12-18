import { createServer, type IncomingMessage, type Server } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { ProviderContext, ProviderDomain } from "../src/providers/types.js";
import { WixApiError } from "../src/providers/wix/api.js";
import { WixProvider } from "../src/providers/wix/wix.js";

interface Fixture {
  status: number;
  body: unknown;
}

interface State {
  details: Record<string, Fixture>;
  patchResult: Fixture | null;
  readbackFailsAfterPatch: boolean;
  calls: Array<{
    method: string;
    path: string;
    authorization: string;
    accountId: string;
    body: unknown;
  }>;
}

let server: Server;
let baseUrl = "";
let state: State;

function resetState(): State {
  return {
    details: {},
    patchResult: null,
    readbackFailsAfterPatch: false,
    calls: [],
  };
}

function domainBody(
  domain: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    registeredDomain: {
      id: domain,
      domain,
      createdDate: "2026-12-15T10:20:30.000Z",
      updatedDate: "2026-12-16T11:22:33.000Z",
      nameServers: ["ns1.wixdns.net", "ns2.wixdns.net"],
      icannVerification: { status: "VERIFIED" },
      addons: {
        privacy: { enabled: true },
        dnssec: { enabled: false },
        insurance: { enabled: false, activated: false },
      },
      registrantContact: { email: "secret@example.com" },
      ...overrides,
    },
  };
}

function errorBody(
  code: string,
  description: string,
  message = "request failed",
): Record<string, unknown> {
  return {
    message,
    details: { applicationError: { code, description } },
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
    let parsedBody: unknown = null;
    if (rawBody.trim()) {
      try {
        parsedBody = JSON.parse(rawBody);
      } catch {
        parsedBody = rawBody;
      }
    }
    state.calls.push({
      method: request.method ?? "GET",
      path: url.pathname,
      authorization: String(request.headers.authorization ?? ""),
      accountId: String(request.headers["wix-account-id"] ?? ""),
      body: parsedBody,
    });
    response.setHeader("content-type", "application/json");

    const prefix = "/domains/v1/registered-domains/";
    if (!url.pathname.startsWith(prefix)) {
      response.statusCode = 404;
      response.end("");
      return;
    }
    const domain = decodeURIComponent(url.pathname.slice(prefix.length));

    if (request.method === "GET") {
      const fixture = state.details[domain];
      if (!fixture) {
        response.statusCode = 404;
        response.end(
          JSON.stringify(
            errorBody("DOMAINS_NOT_FOUND", "Couldn't find the registered domain.", "not found"),
          ),
        );
        return;
      }
      response.statusCode = fixture.status;
      response.end(JSON.stringify(fixture.body));
      return;
    }

    if (request.method === "PATCH") {
      if (state.patchResult) {
        response.statusCode = state.patchResult.status;
        response.end(JSON.stringify(state.patchResult.body));
        return;
      }
      const body = parsedBody as {
        registeredDomain?: { nameServers?: string[] };
      } | null;
      const nameServers = body?.registeredDomain?.nameServers ?? [];
      if (state.readbackFailsAfterPatch) {
        delete state.details[domain];
      } else {
        state.details[domain] = {
          status: 200,
          body: domainBody(domain, { nameServers }),
        };
      }
      response.statusCode = 200;
      response.end(JSON.stringify(domainBody(domain, { nameServers })));
      return;
    }

    response.statusCode = 405;
    response.end("");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No test server address");
  baseUrl = `http://127.0.0.1:${address.port}`;
  process.env.WIX_API_BASE = baseUrl;
  process.env.WIX_DETAIL_DELAY_MS = "0";
});

beforeEach(() => {
  state = resetState();
});

afterAll(async () => {
  delete process.env.WIX_API_BASE;
  delete process.env.WIX_DETAIL_DELAY_MS;
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

function context(overrides: Partial<ProviderContext> = {}): ProviderContext {
  return {
    accountId: "account-1",
    provider: "wix",
    mode: "read_write",
    credentials: { apiKey: "wix-secret-key", apiSecret: "", accountId: "wix-account-guid" },
    domainInventory: ["Example.COM", "second.com"],
    now: new Date("2026-12-18T00:00:00.000Z"),
    ...overrides,
  };
}

function providerDomain(): ProviderDomain {
  return {
    name: "example.com",
    unicodeName: null,
    tld: "com",
    statusRaw: "VERIFIED",
    statusNorm: "unknown",
    lifecycle: null,
    expiresAt: null,
    renewalAt: null,
    autoRenew: false,
    locked: false,
    privacy: true,
    nameservers: [],
    flags: {},
    raw: {},
    lastSyncedAt: "2026-12-18T00:00:00.000Z",
    detailSyncedAt: "2026-12-18T00:00:00.000Z",
    syncError: null,
  };
}

describe("WixProvider", () => {
  it("requires inventory and validates connection through the first domain", async () => {
    const provider = new WixProvider();
    const empty = await provider.testConnection(context({ domainInventory: [] }));
    expect(empty.ok).toBe(false);
    expect(empty.message).toContain("至少填写一个域名");
    expect(state.calls).toHaveLength(0);

    state.details["example.com"] = { status: 200, body: domainBody("example.com") };
    const ok = await provider.testConnection(context());
    expect(ok).toEqual({
      ok: true,
      message: "凭据有效，已通过 example.com 验证；域名清单共 2 个域名。",
      total: 2,
    });
    expect(state.calls[0]).toMatchObject({
      method: "GET",
      path: "/domains/v1/registered-domains/example.com",
      authorization: "wix-secret-key",
      accountId: "wix-account-guid",
    });
  });

  it("maps permission and domain-not-found failures without leaking credentials", async () => {
    const provider = new WixProvider();
    state.details["example.com"] = {
      status: 403,
      body: errorBody("DOMAINS_PERMISSION_DENIED", "Permission denied 'registered_domain:get'"),
    };
    const denied = await provider.testConnection(context());
    expect(denied.ok).toBe(false);
    expect(denied.message).toContain("Manage Domains");
    expect(JSON.stringify(denied)).not.toContain("wix-secret-key");
    expect(JSON.stringify(denied)).not.toContain("wix-account-guid");

    state.details["example.com"] = {
      status: 404,
      body: errorBody("DOMAINS_NOT_FOUND", "not found"),
    };
    const missing = await provider.testConnection(context());
    expect(missing.ok).toBe(false);
    expect(missing.message).toContain("example.com");
    expect(missing.message).toContain("不存在");
  });

  it("iterates the inventory sequentially and keeps placeholders for domain-level failures", async () => {
    const provider = new WixProvider();
    state.details["example.com"] = {
      status: 200,
      body: domainBody("example.com", {
        nameServers: ["NS1.WIXDNS.NET.", "ns2.wixdns.net"],
        icannVerification: { status: "PENDING" },
      }),
    };
    state.details["second.com"] = {
      status: 422,
      body: errorBody("DOMAIN_REJECTED", "Domain is not active"),
    };
    const progress: Array<{ phase: string; processed: number; stats?: unknown }> = [];
    const events: string[] = [];
    const items: ProviderDomain[] = [];
    for await (const item of provider.listDomains(
      context({
        onProgress: (event) =>
          progress.push({ phase: event.phase, processed: event.processed, stats: event.stats }),
        onEvent: (event) => events.push(`${event.level}:${event.message}`),
      }),
    )) {
      items.push(item);
    }

    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      name: "example.com",
      statusNorm: "pending_verification",
      privacy: true,
      autoRenew: false,
      locked: false,
      expiresAt: null,
      syncError: null,
    });
    expect(items[0]?.nameservers).toEqual([
      { host: "ns1.wixdns.net", provider: "wix" },
      { host: "ns2.wixdns.net", provider: "wix" },
    ]);
    expect(items[1]).toMatchObject({
      name: "second.com",
      statusNorm: "unknown",
      detailSyncedAt: null,
    });
    expect(items[1]?.flags.detailMissing).toBe(true);
    expect(items[1]?.syncError).toContain("Domain is not active");
    expect(state.calls.map((call) => call.path)).toEqual([
      "/domains/v1/registered-domains/example.com",
      "/domains/v1/registered-domains/second.com",
    ]);
    expect(events.some((event) => event.startsWith("warn:详情读取失败：second.com"))).toBe(true);
    const lastProgress = progress.at(-1);
    expect(lastProgress?.stats).toEqual({
      pages: 0,
      listRequests: 0,
      detailRequests: 2,
      detailTargets: 2,
      detailFailures: 1,
      listOnly: 1,
    });
  });

  it("aborts sync on auth, rate-limit and server errors", async () => {
    const provider = new WixProvider();
    state.details["example.com"] = {
      status: 403,
      body: errorBody("DOMAINS_PERMISSION_DENIED", "permission denied"),
    };
    await expect(
      (async () => {
        for await (const _item of provider.listDomains(context())) {
          /* consume */
        }
      })(),
    ).rejects.toMatchObject({ code: "PROVIDER_AUTH" });

    state.details["example.com"] = {
      status: 429,
      body: errorBody("RATE_LIMITED", "slow down"),
    };
    await expect(
      (async () => {
        for await (const _item of provider.listDomains(context())) {
          /* consume */
        }
      })(),
    ).rejects.toMatchObject({ code: "PROVIDER_RATE_LIMITED" });

    state.details["example.com"] = {
      status: 503,
      body: errorBody("UNAVAILABLE", "try later"),
    };
    await expect(
      (async () => {
        for await (const _item of provider.listDomains(context())) {
          /* consume */
        }
      })(),
    ).rejects.toBeInstanceOf(WixApiError);
  });

  it("rejects nameserver counts other than exactly two without sending a request", async () => {
    const provider = new WixProvider();
    const tooMany = await provider.updateNameservers(context(), providerDomain(), [
      "ns1.example.net",
      "ns2.example.net",
      "ns3.example.net",
    ]);
    expect(tooMany).toMatchObject({ ok: false, errorCode: "TOO_MANY_NAMESERVERS" });
    const tooFew = await provider.updateNameservers(context(), providerDomain(), [
      "ns1.example.net",
    ]);
    expect(tooFew).toMatchObject({ ok: false, errorCode: "TOO_FEW_NAMESERVERS" });
    const duplicate = await provider.updateNameservers(context(), providerDomain(), [
      "ns1.example.net.",
      "NS1.EXAMPLE.NET",
    ]);
    expect(duplicate).toMatchObject({ ok: false, errorCode: "PROVIDER_REJECTED" });
    expect(state.calls).toHaveLength(0);
  });

  it("patches exactly two nameservers with the documented body and reads back", async () => {
    const provider = new WixProvider();
    state.details["example.com"] = { status: 200, body: domainBody("example.com") };
    const result = await provider.updateNameservers(context(), providerDomain(), [
      " NS1.Example.NET. ",
      "ns2.example.net",
    ]);
    expect(result).toEqual({
      ok: true,
      nameservers: ["ns1.example.net", "ns2.example.net"],
    });
    expect(state.calls[0]).toMatchObject({
      method: "PATCH",
      path: "/domains/v1/registered-domains/example.com",
      authorization: "wix-secret-key",
      accountId: "wix-account-guid",
      body: {
        registeredDomain: {
          domain: "example.com",
          nameServers: ["ns1.example.net", "ns2.example.net"],
        },
        fieldMask: "nameServers",
      },
    });
    expect(state.calls[1]).toMatchObject({
      method: "GET",
      path: "/domains/v1/registered-domains/example.com",
    });
  });

  it("returns empty readback on failure and maps write errors", async () => {
    const provider = new WixProvider();
    state.details["example.com"] = { status: 200, body: domainBody("example.com") };
    state.readbackFailsAfterPatch = true;
    const readbackFailed = await provider.updateNameservers(context(), providerDomain(), [
      "ns1.example.net",
      "ns2.example.net",
    ]);
    expect(readbackFailed).toEqual({ ok: true, nameservers: [] });

    state.patchResult = {
      status: 422,
      body: { message: "", details: { applicationError: { code: "CANNOT_UPDATE" } } },
    };
    const rejected = await provider.updateNameservers(context(), providerDomain(), [
      "ns1.example.net",
      "ns2.example.net",
    ]);
    expect(rejected.ok).toBe(false);
    expect(rejected.errorCode).toBe("PROVIDER_REJECTED");
    expect(rejected.errorMessage).toContain("停放");

    state.patchResult = {
      status: 403,
      body: errorBody("DOMAINS_PERMISSION_DENIED", "permission denied"),
    };
    const denied = await provider.updateNameservers(context(), providerDomain(), [
      "ns1.example.net",
      "ns2.example.net",
    ]);
    expect(denied).toMatchObject({ ok: false, errorCode: "PROVIDER_AUTH" });

    state.patchResult = {
      status: 429,
      body: { message: "slow down" },
    };
    const limited = await provider.updateNameservers(context(), providerDomain(), [
      "ns1.example.net",
      "ns2.example.net",
    ]);
    expect(limited).toMatchObject({ ok: false, errorCode: "PROVIDER_RATE_LIMITED" });
  });
});
