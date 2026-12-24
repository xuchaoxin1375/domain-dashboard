import { createServer, type IncomingMessage, type Server } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { ProviderContext, ProviderDomain } from "../src/providers/types.js";
import { WixProvider } from "../src/providers/wix/wix.js";

interface Fixture {
  status: number;
  body: unknown;
}

interface State {
  premiumPages: Fixture[];
  premiumPageIndex: number;
  details: Record<string, Fixture>;
  patchResult: Fixture | null;
  readbackFailsAfterPatch: boolean;
  calls: Array<{
    method: string;
    path: string;
    authorization: string;
    accountId: string;
    targetAccountId: string;
    body: unknown;
  }>;
}

let server: Server;
let baseUrl = "";
let state: State;

function resetState(): State {
  return {
    premiumPages: [],
    premiumPageIndex: 0,
    details: {},
    patchResult: null,
    readbackFailsAfterPatch: false,
    calls: [],
  };
}

function premiumAsset(
  domain: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  const { domainsData, ...rest } = overrides;
  return {
    id: "asset-secret-id",
    status: "ACTIVE",
    renewalType: "AUTO_RENEW_ON",
    billingCycle: { cycleType: "RECURRING", cycleDuration: { unit: "YEAR", count: 1 } },
    createdDate: "2026-12-17T09:19:18.000Z",
    updatedDate: "2026-12-18T08:41:52.000Z",
    wixBillingDetails: { lastInvoiceDetails: { amount: "999.99", cardLast4: "4242" } },
    billingReference: { providerName: "secret-billing" },
    accountOwnerId: "owner-secret",
    premiumId: "premium-secret",
    domainsData: {
      domain,
      primary: false,
      privacy: "NOT_PURCHASED",
      expirationDate: "2027-12-17T09:19:16.000Z",
      validExtendPeriod: {
        startTime: "2026-12-17T09:19:16.000Z",
        endTime: "2028-01-26T09:19:16.000Z",
      },
      validInRegistrar: true,
      redemptionPeriod: {
        startTime: "2028-01-26T09:19:16.000Z",
        endTime: "2028-02-25T09:19:16.000Z",
      },
      dnssecSupported: false,
      insuranceSupported: false,
      insuranceActivated: false,
      ...(domainsData && typeof domainsData === "object" ? domainsData : {}),
    },
    ...rest,
  };
}

function premiumPage(
  assets: unknown[],
  options: { hasNext?: boolean; nextCursor?: string | null } = {},
): Fixture {
  const hasNext = options.hasNext === true;
  const nextCursor = options.nextCursor ?? null;
  return {
    status: 200,
    body: {
      premiumAssets: assets,
      pagingMetadata: {
        hasNext,
        cursors: nextCursor ? { next: nextCursor } : {},
      },
    },
  };
}

function registeredDomainBody(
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
      targetAccountId: String(request.headers.targetaccountid ?? ""),
      body: parsedBody,
    });
    response.setHeader("content-type", "application/json");

    if (request.method === "POST" && url.pathname === "/premium-assets/v2/premium-assets/query") {
      const page = state.premiumPages[state.premiumPageIndex] ?? premiumPage([]);
      state.premiumPageIndex += 1;
      response.statusCode = page.status;
      response.end(JSON.stringify(page.body));
      return;
    }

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
          body: registeredDomainBody(domain, { nameServers }),
        };
      }
      response.statusCode = 200;
      response.end(JSON.stringify(registeredDomainBody(domain, { nameServers })));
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
    credentials: { apiKey: "wix-secret-key", apiSecret: "", accountId: "wix-account-guid" },
    domainInventory: ["legacy-inventory-only.com"],
    now: new Date("2026-12-24T00:00:00.000Z"),
    ...overrides,
  };
}

function providerDomain(): ProviderDomain {
  return {
    name: "example.com",
    unicodeName: null,
    tld: "com",
    statusRaw: "ACTIVE",
    statusNorm: "active",
    lifecycle: null,
    expiresAt: "2027-12-17T09:19:16.000Z",
    renewalAt: null,
    autoRenew: true,
    locked: false,
    privacy: false,
    nameservers: [],
    flags: { nameserversKnown: false, autoRenewKnown: true },
    raw: {},
    lastSyncedAt: "2026-12-24T00:00:00.000Z",
    detailSyncedAt: "2026-12-24T00:00:00.000Z",
    syncError: null,
  };
}

describe("WixProvider", () => {
  it("tests connection through premium assets without requiring a domain inventory", async () => {
    const provider = new WixProvider();
    expect(provider.capabilities.readNameservers).toBe(false);
    state.premiumPages = [premiumPage([premiumAsset("example.com"), premiumAsset("second.com")])];
    const result = await provider.testConnection(context({ domainInventory: undefined }));
    expect(result).toEqual({
      ok: true,
      message: "凭据有效，已自动发现 2 个 Wix 域名资产。",
      total: 2,
    });
    expect(state.calls).toHaveLength(1);
    expect(state.calls[0]).toMatchObject({
      method: "POST",
      path: "/premium-assets/v2/premium-assets/query",
      authorization: "wix-secret-key",
      accountId: "wix-account-guid",
      targetAccountId: "wix-account-guid",
    });
    expect(state.calls[0]?.body).toEqual({
      cursorQuery: {
        filter: { status: { $in: ["ACTIVE", "NOT_ACTIVE"] } },
        cursorPaging: { limit: 100 },
      },
      includePermitted: false,
    });
  });

  it("reports missing premium permission and empty domain assets without leaking credentials", async () => {
    const provider = new WixProvider();
    state.premiumPages = [
      {
        status: 403,
        body: errorBody("PERMISSION_DENIED", "missing scope"),
      },
    ];
    const denied = await provider.testConnection(context());
    expect(denied.ok).toBe(false);
    expect(denied.message).toContain("Premium Subscriptions");
    expect(JSON.stringify(denied)).not.toContain("wix-secret-key");
    expect(JSON.stringify(denied)).not.toContain("wix-account-guid");
    expect(state.calls[0]?.path).toBe("/premium-assets/v2/premium-assets/query");

    state.premiumPageIndex = 0;
    state.premiumPages = [premiumPage([])];
    const empty = await provider.testConnection(context());
    expect(empty).toEqual({
      ok: true,
      message: "凭据有效，但该 Wix 账号未发现域名资产。",
      total: 0,
    });
  });

  it("paginates assets, ignores non-domain entries, dedupes domains and reports list stats", async () => {
    const provider = new WixProvider();
    state.premiumPages = [
      premiumPage(
        [
          premiumAsset("Example.COM.", {
            status: "NOT_ACTIVE",
            updatedDate: "2026-12-20T00:00:00.000Z",
            domainsData: { expirationDate: "2026-12-30T00:00:00.000Z" },
          }),
          { status: "ACTIVE", productData: { productTypeName: "Business Email" } },
          premiumAsset("second.com"),
        ],
        { hasNext: true, nextCursor: "cursor-2" },
      ),
      premiumPage([
        premiumAsset("example.com", {
          status: "ACTIVE",
          updatedDate: "2026-12-18T00:00:00.000Z",
        }),
      ]),
    ];
    const progress: Array<{ phase: string; processed: number; stats?: unknown }> = [];
    const items: ProviderDomain[] = [];
    for await (const item of provider.listDomains(
      context({
        onProgress: (event) =>
          progress.push({ phase: event.phase, processed: event.processed, stats: event.stats }),
      }),
    )) {
      items.push(item);
    }

    expect(items.map((item) => item.name)).toEqual(["example.com", "second.com"]);
    expect(items[0]).toMatchObject({
      name: "example.com",
      statusNorm: "active",
      expiresAt: "2027-12-17T09:19:16.000Z",
      autoRenew: true,
      locked: false,
      privacy: false,
      nameservers: [],
    });
    expect(items[0]?.flags).toMatchObject({
      autoRenewKnown: true,
      renewalTypeRaw: "AUTO_RENEW_ON",
      privacyRaw: "NOT_PURCHASED",
      validInRegistrar: true,
      nameserversKnown: false,
    });
    const serialized = JSON.stringify(items);
    expect(serialized).not.toContain("asset-secret-id");
    expect(serialized).not.toContain("owner-secret");
    expect(serialized).not.toContain("premium-secret");
    expect(serialized).not.toContain("secret-billing");
    expect(serialized).not.toContain("4242");
    expect(state.calls.filter((call) => call.path.includes("registered-domains"))).toHaveLength(0);
    expect(state.calls).toHaveLength(2);
    expect(state.calls[1]?.body).toEqual({
      cursorQuery: { cursorPaging: { limit: 100, cursor: "cursor-2" } },
      includePermitted: false,
    });
    expect(progress.at(-1)?.stats).toEqual({
      pages: 2,
      listRequests: 2,
      detailRequests: 0,
      detailTargets: 0,
      detailFailures: 0,
      listOnly: 0,
    });
  });

  it("aborts sync on auth, rate-limit and server errors", async () => {
    const provider = new WixProvider();
    const cases: Array<{ fixture: Fixture; code: string }> = [
      {
        fixture: {
          status: 403,
          body: errorBody("PERMISSION_DENIED", "missing scope"),
        },
        code: "PROVIDER_AUTH",
      },
      {
        fixture: { status: 429, body: errorBody("RATE_LIMITED", "slow down") },
        code: "PROVIDER_RATE_LIMITED",
      },
      {
        fixture: { status: 503, body: errorBody("UNAVAILABLE", "try later") },
        code: "PROVIDER_ERROR",
      },
    ];
    for (const testCase of cases) {
      state.premiumPages = [testCase.fixture];
      state.premiumPageIndex = 0;
      await expect(
        (async () => {
          for await (const _item of provider.listDomains(context())) {
            /* consume */
          }
        })(),
      ).rejects.toMatchObject({ code: testCase.code });
    }
  });

  it("rejects incomplete, repeated and oversized pagination", async () => {
    const provider = new WixProvider();
    const consume = async () => {
      for await (const _item of provider.listDomains(context())) {
        /* consume */
      }
    };

    state.premiumPages = [premiumPage([premiumAsset("example.com")], { hasNext: true })];
    await expect(consume()).rejects.toMatchObject({
      code: "PROVIDER_ERROR",
      message: expect.stringContaining("游标缺失或重复"),
    });

    state.premiumPages = [
      premiumPage([premiumAsset("example.com")], { hasNext: true, nextCursor: "c1" }),
      premiumPage([premiumAsset("second.com")], { hasNext: true, nextCursor: "c1" }),
    ];
    state.premiumPageIndex = 0;
    state.calls = [];
    await expect(consume()).rejects.toMatchObject({
      code: "PROVIDER_ERROR",
      message: expect.stringContaining("游标缺失或重复"),
    });

    state.premiumPages = Array.from({ length: 20 }, (_, index) =>
      premiumPage([premiumAsset(`domain-${index}.com`)], {
        hasNext: true,
        nextCursor: `c${index + 1}`,
      }),
    );
    state.premiumPageIndex = 0;
    state.calls = [];
    await expect(consume()).rejects.toMatchObject({
      code: "PROVIDER_ERROR",
      message: expect.stringContaining("2000"),
    });
    expect(state.calls).toHaveLength(20);
  });

  it("reads one domain from assets and returns DOMAIN_NOT_FOUND when absent", async () => {
    const provider = new WixProvider();
    state.premiumPages = [premiumPage([premiumAsset("example.com")])];
    const found = await provider.getDomain(context(), " EXAMPLE.COM. ");
    expect(found.name).toBe("example.com");
    expect(found.expiresAt).toBe("2027-12-17T09:19:16.000Z");

    state.premiumPages = [premiumPage([premiumAsset("second.com")])];
    state.premiumPageIndex = 0;
    await expect(provider.getDomain(context(), "missing.com")).rejects.toMatchObject({
      code: "DOMAIN_NOT_FOUND",
      httpStatus: 404,
    });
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
    state.details["example.com"] = {
      status: 200,
      body: registeredDomainBody("example.com"),
    };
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

  it("returns empty readback with presumed-success message on failure and maps write errors", async () => {
    const provider = new WixProvider();
    state.details["example.com"] = {
      status: 200,
      body: registeredDomainBody("example.com"),
    };
    state.readbackFailsAfterPatch = true;
    const readbackFailed = await provider.updateNameservers(context(), providerDomain(), [
      "ns1.example.net",
      "ns2.example.net",
    ]);
    expect(readbackFailed).toEqual({
      ok: true,
      nameservers: [],
      unverifiedMessage:
        "Wix API 已接受名称服务器更新请求（未报错），但注册商回读接口当前不可用；按推测成功处理，请用详情“注册局参考”或到 Wix 后台核对。",
    });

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
    expect(JSON.stringify([rejected, denied, limited])).not.toContain("wix-secret-key");
  });
});
