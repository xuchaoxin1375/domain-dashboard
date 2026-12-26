import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type {
  NamesiloDomainInfoReply,
  NamesiloDomainListReply,
} from "../src/providers/namesilo/api.js";
import { getBillingOverview } from "../src/providers/namesilo/billing.js";
import { NamesiloProvider } from "../src/providers/namesilo/namesilo.js";
import type { ProviderContext } from "../src/providers/types.js";

interface DetailFixture {
  status?: number;
  reply: NamesiloDomainInfoReply;
}

interface State {
  listPages: Array<{ domains: NamesiloDomainListReply["domains"]; total: number }>;
  listError?: { status: number; reply: Record<string, unknown> };
  details: Record<string, DetailFixture>;
  changeResult: { status?: number; reply: Record<string, unknown> };
  readbackFailsAfterChange?: boolean;
  calls: string[];
  callTimes: Array<{ label: string; at: number }>;
  lastChangeParams: Record<string, string>;
}

let server: Server;
let baseUrl = "";
let state: State;

function resetState(): State {
  return {
    listPages: [],
    details: {},
    changeResult: { reply: { code: 300, detail: "success" } },
    calls: [],
    callTimes: [],
    lastChangeParams: {},
  };
}

function detail(
  name: string,
  overrides: Partial<NamesiloDomainInfoReply> = {},
): NamesiloDomainInfoReply {
  return {
    code: 300,
    detail: "success",
    created: "2026-12-15",
    expires: "2027-12-16",
    status: "Active",
    locked: "Yes",
    private: "Yes",
    auto_renew: "No",
    traffic_type: "Parked",
    email_verification_required: "No",
    portfolio: "N/A",
    forward_url: "N/A",
    forward_type: "N/A",
    nameservers: { nameserver: [`NS1.${name}`, `NS2.${name}`] },
    ...overrides,
  };
}

beforeAll(async () => {
  server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    const params = url.searchParams;
    const operation = url.pathname.replace(/^\/+/, "");
    const label =
      operation === "listDomains"
        ? `${operation}:${params.get("page") ?? "1"}`
        : operation === "getDomainInfo" || operation === "changeNameServers"
          ? `${operation}:${params.get("domain") ?? ""}`
          : operation;
    state.calls.push(label);
    state.callTimes.push({ label, at: Date.now() });
    response.setHeader("content-type", "application/json");

    if (operation === "listDomains") {
      if (state.listError) {
        response.statusCode = state.listError.status;
        response.end(JSON.stringify({ request: { operation }, reply: state.listError.reply }));
        return;
      }
      const page = Number(params.get("page") ?? "1");
      const fixture = state.listPages[page - 1];
      const body: NamesiloDomainListReply = {
        code: 300,
        detail: "success",
        domains: fixture?.domains ?? [],
        pager: {
          page,
          pageSize: Number(params.get("pageSize") ?? 1000),
          total: fixture?.total ?? 0,
        },
      };
      response.end(JSON.stringify({ request: { operation }, reply: body }));
      return;
    }

    if (operation === "getDomainInfo") {
      const name = params.get("domain") ?? "";
      const fixture = state.details[name];
      if (!fixture) {
        response.statusCode = 404;
        response.end(JSON.stringify({ reply: { code: 200, detail: "not found" } }));
        return;
      }
      response.statusCode = fixture.status ?? 200;
      response.end(JSON.stringify({ request: { operation }, reply: fixture.reply }));
      return;
    }

    if (operation === "getAccountBalance") {
      response.end(
        JSON.stringify({
          request: { operation },
          reply: { code: 300, detail: "success", balance: "12.00" },
        }),
      );
      return;
    }

    if (operation === "listOrders") {
      response.end(
        JSON.stringify({
          request: { operation },
          reply: { code: 300, detail: "success", order: [] },
        }),
      );
      return;
    }

    if (operation === "changeNameServers") {
      state.lastChangeParams = Object.fromEntries(params.entries());
      const domain = params.get("domain") ?? "";
      const status = state.changeResult.status ?? 200;
      response.statusCode = status;
      response.end(JSON.stringify({ request: { operation }, reply: state.changeResult.reply }));
      if (state.changeResult.reply.code === 300) {
        if (state.readbackFailsAfterChange) {
          state.details[domain] = {
            reply: { code: 200, detail: "Domain is not active, or does not belong to this user" },
          };
        } else {
          const nameservers = [...params.entries()]
            .filter(([name]) => /^ns\d+$/.test(name))
            .map(([, value]) => value);
          state.details[domain] = {
            reply: detail(domain, { nameservers: { nameserver: nameservers } }),
          };
        }
      }
      return;
    }

    response.statusCode = 404;
    response.end(JSON.stringify({ reply: { code: 400, detail: "unknown operation" } }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No test server address");
  baseUrl = `http://127.0.0.1:${address.port}`;
  process.env.NAMESILO_API_BASE = baseUrl;
  process.env.NAMESILO_DETAIL_DELAY_MS = "0";
});

beforeEach(() => {
  state = resetState();
});

afterAll(async () => {
  delete process.env.NAMESILO_API_BASE;
  delete process.env.NAMESILO_DETAIL_DELAY_MS;
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
});

function context(): ProviderContext {
  return {
    accountId: "test",
    provider: "namesilo",
    credentials: { apiKey: "test-key", apiSecret: "" },
    now: new Date("2026-12-17T00:00:00.000Z"),
  };
}

describe("NamesiloProvider", () => {
  it("tests the connection with a single list request", async () => {
    state.listPages = [{ domains: [{ domain: "example.com" }], total: 1 }];
    const provider = new NamesiloProvider();
    const result = await provider.testConnection(context());
    expect(result).toEqual({
      ok: true,
      message: "凭据有效，账号下共 1 个域名。",
      total: 1,
    });
  });

  it("maps HTTP 401 with code 110 to a readable auth failure", async () => {
    state.listError = { status: 401, reply: { code: 110, detail: "Invalid API key" } };
    const provider = new NamesiloProvider();
    const result = await provider.testConnection(context());
    expect(result.ok).toBe(false);
    expect(result.message).toContain("API Key");
    expect(result.message).not.toContain("test-key");
  });

  it("paginates the list and fetches detail for every domain", async () => {
    state.listPages = [
      {
        domains: [{ domain: "a.example", created: "2020-01-01", expires: "2027-01-01" }],
        total: 2,
      },
      {
        domains: [{ domain: "b.example", created: "2020-01-01", expires: "2027-02-01" }],
        total: 2,
      },
    ];
    state.details["a.example"] = { reply: detail("a.example", { auto_renew: "Yes" }) };
    state.details["b.example"] = {
      reply: detail("b.example", { status: "Expired (grace period)" }),
    };
    const provider = new NamesiloProvider();
    const domains = [];
    for await (const domain of provider.listDomains(context())) domains.push(domain);

    expect(domains.map((domain) => domain.name)).toEqual(["a.example", "b.example"]);
    expect(domains[0]?.autoRenew).toBe(true);
    expect(domains[1]?.statusNorm).toBe("grace");
    expect(state.calls).toEqual([
      "listDomains:1",
      "listDomains:2",
      "getDomainInfo:a.example",
      "getDomainInfo:b.example",
    ]);
  });

  it("keeps list fields when a detail returns code 200", async () => {
    state.listPages = [
      {
        domains: [{ domain: "broken.example", created: "2020-01-01", expires: "2027-01-01" }],
        total: 1,
      },
    ];
    state.details["broken.example"] = {
      reply: { code: 200, detail: "Domain is not active, or does not belong to this user" },
    };
    const provider = new NamesiloProvider();
    const domains = [];
    for await (const domain of provider.listDomains(context())) domains.push(domain);
    expect(domains).toHaveLength(1);
    expect(domains[0]?.flags.detailMissing).toBe(true);
    expect(domains[0]?.syncError).toContain("Domain is not active");
  });

  it("aborts the sync on fatal detail errors", async () => {
    state.listPages = [{ domains: [{ domain: "auth.example" }], total: 1 }];
    state.details["auth.example"] = {
      status: 401,
      reply: { code: 110, detail: "Invalid API key" },
    };
    const provider = new NamesiloProvider();
    await expect(async () => {
      for await (const _domain of provider.listDomains(context())) {
        /* noop */
      }
    }).rejects.toMatchObject({ code: "PROVIDER_AUTH" });
  });

  it("writes nameservers and reads them back", async () => {
    state.details["example.com"] = { reply: detail("example.com") };
    const provider = new NamesiloProvider();
    const domain = await provider.getDomain(context(), "example.com");
    const target = ["NS1.New.Example.", "NS2.New.Example"];
    const result = await provider.updateNameservers(context(), domain, target);

    expect(result).toEqual({
      ok: true,
      nameservers: ["ns1.new.example", "ns2.new.example"],
    });
    expect(state.lastChangeParams).toMatchObject({
      version: "1",
      type: "json",
      key: "test-key",
      domain: "example.com",
      ns1: target[0],
      ns2: target[1],
    });
    expect(state.lastChangeParams.ns3).toBeUndefined();
    expect(state.calls).toEqual([
      "getDomainInfo:example.com",
      "changeNameServers:example.com",
      "getDomainInfo:example.com",
    ]);
  });

  it("returns empty nameservers when readback fails so the caller marks unknown", async () => {
    state.details["example.com"] = { reply: detail("example.com") };
    state.readbackFailsAfterChange = true;
    const provider = new NamesiloProvider();
    const domain = await provider.getDomain(context(), "example.com");
    const result = await provider.updateNameservers(context(), domain, ["ns1.a", "ns2.a"]);
    expect(result).toEqual({ ok: true, nameservers: [] });
  });

  it("rejects out-of-range nameserver counts before calling the API", async () => {
    state.details["example.com"] = { reply: detail("example.com") };
    const provider = new NamesiloProvider();
    const domain = await provider.getDomain(context(), "example.com");
    const tooFew = await provider.updateNameservers(context(), domain, ["ns1.a"]);
    expect(tooFew.ok).toBe(false);
    expect(tooFew.errorCode).toBe("TOO_FEW_NAMESERVERS");
    const tooMany = await provider.updateNameservers(
      context(),
      domain,
      Array.from({ length: 14 }, (_, index) => `ns${index + 1}.a`),
    );
    expect(tooMany.ok).toBe(false);
    expect(tooMany.errorCode).toBe("TOO_MANY_NAMESERVERS");
    expect(state.calls).toEqual(["getDomainInfo:example.com"]);
  });

  it("returns write failures without retrying", async () => {
    state.details["example.com"] = { reply: detail("example.com") };
    state.changeResult = { reply: { code: 108, detail: "Missing parameters" } };
    const provider = new NamesiloProvider();
    const domain = await provider.getDomain(context(), "example.com");
    const result = await provider.updateNameservers(context(), domain, ["ns1.a", "ns2.a"]);
    expect(result).toEqual({
      ok: false,
      errorCode: "PROVIDER_REJECTED",
      errorMessage: "Missing parameters",
    });
    expect(state.calls.filter((call) => call.startsWith("changeNameServers"))).toHaveLength(1);
  });

  it("paces list and detail requests by request start interval", async () => {
    process.env.NAMESILO_DETAIL_DELAY_MS = "40";
    state.listPages = [
      {
        domains: [{ domain: "a.example" }, { domain: "b.example" }],
        total: 2,
      },
    ];
    state.details["a.example"] = { reply: detail("a.example") };
    state.details["b.example"] = { reply: detail("b.example") };
    try {
      const provider = new NamesiloProvider();
      const domains = [];
      for await (const domain of provider.listDomains(context())) domains.push(domain);
      expect(domains).toHaveLength(2);
    } finally {
      process.env.NAMESILO_DETAIL_DELAY_MS = "0";
    }
    const times = state.callTimes.map((entry) => entry.at);
    expect(state.callTimes.map((entry) => entry.label)).toEqual([
      "listDomains:1",
      "getDomainInfo:a.example",
      "getDomainInfo:b.example",
    ]);
    expect(times).toHaveLength(3);
    expect((times[1] ?? 0) - (times[0] ?? 0)).toBeGreaterThanOrEqual(32);
    expect((times[2] ?? 0) - (times[1] ?? 0)).toBeGreaterThanOrEqual(32);
  });

  it("shares the global namesilo:ip pacing queue between sync and billing requests", async () => {
    process.env.NAMESILO_DETAIL_DELAY_MS = "40";
    state.listPages = [
      {
        domains: [{ domain: "shared.example" }],
        total: 1,
      },
    ];
    state.details["shared.example"] = { reply: detail("shared.example") };
    try {
      const provider = new NamesiloProvider();
      const sync = (async () => {
        const domains = [];
        for await (const domain of provider.listDomains(context())) domains.push(domain);
        return domains;
      })();
      const billing = getBillingOverview("account-1", context().credentials);
      const [domains, overview] = await Promise.all([sync, billing]);
      expect(domains).toHaveLength(1);
      expect(overview.balance).toBe("12.00");
    } finally {
      process.env.NAMESILO_DETAIL_DELAY_MS = "0";
    }
    const times = state.callTimes.map((entry) => entry.at);
    expect(state.callTimes.map((entry) => entry.label).sort()).toEqual([
      "getAccountBalance",
      "getDomainInfo:shared.example",
      "listDomains:1",
      "listOrders",
    ]);
    expect(times).toHaveLength(4);
    for (const [index, time] of times.entries()) {
      if (index === 0) continue;
      expect(time - (times[index - 1] ?? 0)).toBeGreaterThanOrEqual(32);
    }
  });
});
