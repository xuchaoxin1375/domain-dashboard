import { createServer, type IncomingMessage, type Server } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { OpenProviderDomainItem } from "../src/providers/openprovider/api.js";
import {
  clearOpenProviderTokenCache,
  OpenProviderApiError,
} from "../src/providers/openprovider/api.js";
import { OpenProviderProvider } from "../src/providers/openprovider/openprovider.js";
import type { ProviderContext } from "../src/providers/types.js";

let server: Server;
let baseUrl = "";
let domains: OpenProviderDomainItem[] = [];
let loginCalls = 0;
let listCalls = 0;
let putCalls = 0;
let putStatus = 200;
let lastLoginBody: unknown = null;
let lastPutBody: unknown = null;
let lastPutPath = "";
let requiredToken: string | null = null;

function domainItem(index: number): OpenProviderDomainItem {
  const name = index === 0 ? "example" : `domain${index}`;
  return {
    id: 30780000 + index,
    domain: { name, extension: "com" },
    status: "ACT",
    type: "NEW",
    autorenew: "off",
    expiration_date: "2027-12-14 00:00:00",
    renewal_date: "2027-12-14 00:00:00",
    name_servers: [
      { seq_nr: 1, name: "ns1.openprovider.nl" },
      { seq_nr: 2, name: "ns2.openprovider.be" },
    ],
    is_locked: true,
    is_private_whois_enabled: false,
  };
}

async function readJson(request: IncomingMessage): Promise<unknown> {
  let body = "";
  for await (const chunk of request) body += chunk;
  return body ? JSON.parse(body) : null;
}

function context(accountId = "test-account", apiSecret = "password"): ProviderContext {
  return {
    accountId,
    provider: "openprovider",
    mode: "read_only",
    credentials: { apiKey: "reseller@example.com", apiSecret },
    now: new Date("2026-12-14T00:00:00.000Z"),
  };
}

beforeAll(async () => {
  server = createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    response.setHeader("content-type", "application/json");

    if (request.method === "POST" && url.pathname === "/auth/login") {
      loginCalls += 1;
      lastLoginBody = await readJson(request);
      response.end(
        JSON.stringify({
          code: 0,
          desc: "",
          data: { token: `token-${loginCalls}`, reseller_id: 332115 },
        }),
      );
      return;
    }

    if (request.method === "GET" && url.pathname === "/domains") {
      listCalls += 1;
      const authorization = request.headers.authorization ?? "";
      if (requiredToken && authorization !== `Bearer ${requiredToken}`) {
        response.statusCode = 401;
        response.end(JSON.stringify({ code: 10000, desc: "Invalid token.", data: null }));
        return;
      }
      if (!authorization.startsWith("Bearer ")) {
        response.statusCode = 401;
        response.end(JSON.stringify({ code: 10000, desc: "Missing token.", data: null }));
        return;
      }
      const limit = Number(url.searchParams.get("limit") ?? "100");
      const offset = Number(url.searchParams.get("offset") ?? "0");
      response.end(
        JSON.stringify({
          code: 0,
          desc: "",
          data: { results: domains.slice(offset, offset + limit), total: domains.length },
        }),
      );
      return;
    }

    if (request.method === "GET" && url.pathname.startsWith("/domains/")) {
      const id = url.pathname.slice("/domains/".length);
      const domain = domains.find((item) => String(item.id) === id);
      if (!domain) {
        response.statusCode = 404;
        response.end(JSON.stringify({ code: 404, desc: "Not found.", data: null }));
        return;
      }
      response.end(JSON.stringify({ code: 0, desc: "", data: domain }));
      return;
    }

    if (request.method === "PUT" && url.pathname.startsWith("/domains/")) {
      putCalls += 1;
      lastPutPath = url.pathname;
      lastPutBody = await readJson(request);
      if (putStatus !== 200) {
        response.statusCode = putStatus;
        response.end(JSON.stringify({ code: 422, desc: "Provider rejected.", data: null }));
        return;
      }
      const id = url.pathname.slice("/domains/".length);
      const index = domains.findIndex((item) => String(item.id) === id);
      if (index === -1) {
        response.statusCode = 404;
        response.end(JSON.stringify({ code: 404, desc: "Not found.", data: null }));
        return;
      }
      const body = lastPutBody as {
        name_servers?: Array<{ name: string; seq_nr?: number }>;
        ns_group?: string;
      };
      const item = domains[index] as OpenProviderDomainItem;
      domains[index] = {
        ...item,
        name_servers: (body.name_servers ?? []).map((ns, position) => ({
          name: ns.name,
          seq_nr: ns.seq_nr ?? position + 1,
        })),
        ...(body.ns_group === "" ? { ns_group: undefined } : {}),
      };
      response.end(JSON.stringify({ code: 0, desc: "", data: { id: item.id, status: "ACT" } }));
      return;
    }

    response.statusCode = 404;
    response.end(JSON.stringify({ code: 404, desc: "Not found.", data: null }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No test server address");
  baseUrl = `http://127.0.0.1:${address.port}`;
  process.env.OPENPROVIDER_API_BASE = baseUrl;
});

beforeEach(() => {
  clearOpenProviderTokenCache();
  loginCalls = 0;
  listCalls = 0;
  putCalls = 0;
  putStatus = 200;
  lastLoginBody = null;
  lastPutBody = null;
  lastPutPath = "";
  requiredToken = null;
  domains = [domainItem(0), { ...domainItem(1), status: "REQ", type: "TRANSFER" }];
});

afterAll(async () => {
  delete process.env.OPENPROVIDER_API_BASE;
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
});

describe("OpenProviderProvider", () => {
  it("logs in with username/password, caches the token and lists domains", async () => {
    const provider = new OpenProviderProvider();
    const ctx = context();

    const first = await provider.testConnection(ctx);
    expect(first.ok).toBe(true);
    expect(first.total).toBe(2);
    expect(loginCalls).toBe(1);
    expect(lastLoginBody).toEqual({
      username: "reseller@example.com",
      password: "password",
    });

    const second = await provider.testConnection(ctx);
    expect(second.ok).toBe(true);
    expect(loginCalls).toBe(1);

    const mapped = [];
    for await (const domain of provider.listDomains(ctx)) mapped.push(domain);
    expect(mapped).toHaveLength(2);
    expect(mapped[0]?.nameservers).toEqual([
      { host: "ns1.openprovider.nl" },
      { host: "ns2.openprovider.be" },
    ]);
    expect(mapped[1]?.statusNorm).toBe("transferring");
  });

  it("uses an API token directly without logging in", async () => {
    const provider = new OpenProviderProvider();
    const ctx = context("token-account", "");

    const result = await provider.testConnection(ctx);
    expect(result.ok).toBe(true);
    expect(result.total).toBe(2);
    expect(loginCalls).toBe(0);
  });

  it("clears the cached token and logs in again after a 401", async () => {
    requiredToken = "token-2";
    const provider = new OpenProviderProvider();
    const ctx = context("retry-account");

    const mapped = [];
    for await (const domain of provider.listDomains(ctx)) mapped.push(domain);
    expect(mapped).toHaveLength(2);
    expect(loginCalls).toBe(2);
  });

  it("pages through more than one page of domains", async () => {
    domains = Array.from({ length: 101 }, (_, index) => domainItem(index));
    const provider = new OpenProviderProvider();
    const ctx = context("paging-account");

    const mapped = [];
    for await (const domain of provider.listDomains(ctx)) mapped.push(domain);
    expect(mapped).toHaveLength(101);
    expect(listCalls).toBe(2);
  });

  it("finds a domain by name and reports missing domains", async () => {
    const provider = new OpenProviderProvider();
    const ctx = context("lookup-account");

    const domain = await provider.getDomain(ctx, "example.com");
    expect(domain.name).toBe("example.com");

    await expect(provider.getDomain(ctx, "missing.com")).rejects.toMatchObject({
      code: "DOMAIN_NOT_FOUND",
    });
    await expect(provider.getDomain(ctx, "missing.com")).rejects.toBeInstanceOf(
      OpenProviderApiError,
    );
  });

  it("updates nameservers and reads them back", async () => {
    const provider = new OpenProviderProvider();
    const ctx = context("write-account");
    const domain = await provider.getDomain(ctx, "example.com");
    const result = await provider.updateNameservers(ctx, domain, [
      "ns1.example.net",
      "ns2.example.net",
    ]);
    expect(result.ok).toBe(true);
    expect(result.nameservers).toEqual(["ns1.example.net", "ns2.example.net"]);
    expect(putCalls).toBe(1);
    expect(lastPutPath).toBe("/domains/30780000");
    expect(lastPutBody).toEqual({
      name_servers: [
        { name: "ns1.example.net", seq_nr: 1 },
        { name: "ns2.example.net", seq_nr: 2 },
      ],
    });
  });

  it("clears an ns_group before switching to custom nameservers", async () => {
    domains = [{ ...domainItem(0), ns_group: "dns-openprovider" }];
    const provider = new OpenProviderProvider();
    const ctx = context("group-account");
    const domain = await provider.getDomain(ctx, "example.com");
    const result = await provider.updateNameservers(ctx, domain, [
      "ns1.example.net",
      "ns2.example.net",
    ]);
    expect(result.ok).toBe(true);
    expect(lastPutBody).toMatchObject({ ns_group: "" });
  });

  it("maps a provider write rejection without claiming success", async () => {
    putStatus = 422;
    const provider = new OpenProviderProvider();
    const ctx = context("reject-account");
    const domain = await provider.getDomain(ctx, "example.com");
    const result = await provider.updateNameservers(ctx, domain, [
      "ns1.example.net",
      "ns2.example.net",
    ]);
    expect(result.ok).toBe(false);
    expect(result.errorCode).toBe("PROVIDER_REJECTED");
    expect(putCalls).toBe(1);
  });
});
