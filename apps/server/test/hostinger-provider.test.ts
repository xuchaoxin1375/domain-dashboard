import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hostingerDelayMs } from "../src/providers/hostinger/api.js";
import { HostingerProvider } from "../src/providers/hostinger/hostinger.js";
import type { ProviderContext } from "../src/providers/types.js";

let server: Server;
let baseUrl = "";
let lastPutBody: unknown = null;
let updatedNameservers = ["byte.dns-parking.com", "pixel.dns-parking.com"];
const requestTimes: number[] = [];

function listItem(domain: string, status: string, type = "domain") {
  return {
    id: 1,
    domain,
    type,
    status,
    created_at: "2020-01-01T00:00:00Z",
    expires_at: status === "active" ? "2027-12-14T00:00:00Z" : null,
    verification: null,
    folders: [],
  };
}

function detail(domain: string) {
  return {
    domain,
    status: "active",
    message: null,
    is_privacy_protection_allowed: true,
    is_privacy_protected: true,
    is_lockable: true,
    is_locked: true,
    name_servers: {
      ns1: updatedNameservers[0],
      ns2: updatedNameservers[1],
      ns3: updatedNameservers[2],
    },
    child_name_servers: null,
    domain_contacts: {},
    created_at: "2020-01-01T00:00:00Z",
    updated_at: "2026-12-14T00:00:00Z",
    expires_at: "2027-12-14T00:00:00Z",
    registered_at: "2020-01-01T00:00:00Z",
    contact_verification: null,
    "60_days_lock_expires_at": null,
  };
}

beforeAll(async () => {
  process.env.HOSTINGER_DETAIL_DELAY_MS = "0";
  server = createServer((request, response) => {
    requestTimes.push(Date.now());
    const url = new URL(request.url ?? "/", "http://localhost");
    response.setHeader("content-type", "application/json");
    if (request.method === "GET" && url.pathname === "/api/domains/v1/portfolio") {
      response.end(
        JSON.stringify([
          listItem("example.com", "active"),
          listItem("pending.com", "pending_verification", "domain_transfer"),
        ]),
      );
      return;
    }
    if (request.method === "GET" && url.pathname === "/api/domains/v1/portfolio/example.com") {
      response.end(JSON.stringify(detail("example.com")));
      return;
    }
    if (
      request.method === "PUT" &&
      url.pathname === "/api/domains/v1/portfolio/example.com/nameservers"
    ) {
      let body = "";
      request.on("data", (chunk) => {
        body += chunk;
      });
      request.on("end", () => {
        lastPutBody = JSON.parse(body);
        const parsed = lastPutBody as { ns1: string; ns2: string; ns3?: string; ns4?: string };
        updatedNameservers = [parsed.ns1, parsed.ns2, parsed.ns3 ?? "", parsed.ns4 ?? ""].filter(
          Boolean,
        );
        response.end(JSON.stringify({ message: "success" }));
      });
      return;
    }
    response.statusCode = 401;
    response.end(JSON.stringify({ message: "unauthorized", correlation_id: "test" }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No test server address");
  baseUrl = `http://127.0.0.1:${address.port}`;
  process.env.HOSTINGER_API_BASE = baseUrl;
});

afterAll(async () => {
  delete process.env.HOSTINGER_API_BASE;
  delete process.env.HOSTINGER_DETAIL_DELAY_MS;
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
});

function context(): ProviderContext {
  return {
    accountId: "test",
    provider: "hostinger",
    credentials: { apiKey: "token", apiSecret: "" },
    now: new Date("2026-12-14T00:00:00.000Z"),
  };
}

describe("HostingerProvider", () => {
  it("tests the connection and lists domains with details", async () => {
    const provider = new HostingerProvider();
    const test = await provider.testConnection(context());
    expect(test.ok).toBe(true);
    expect(test.total).toBe(2);

    const domains = [];
    for await (const domain of provider.listDomains(context())) domains.push(domain);
    expect(domains).toHaveLength(2);
    const active = domains.find((domain) => domain.name === "example.com");
    const pending = domains.find((domain) => domain.name === "pending.com");
    expect(active?.nameservers).toHaveLength(2);
    expect(active?.locked).toBe(true);
    expect(pending?.statusNorm).toBe("pending_verification");
    expect(pending?.flags.detailMissing).toBe(true);
  });

  it("writes nameservers and verifies via readback", async () => {
    const provider = new HostingerProvider();
    const domain = await provider.getDomain(context(), "example.com");
    const target = ["ns1.new.example", "ns2.new.example", "ns3.new.example"];
    const result = await provider.updateNameservers(context(), domain, target);
    expect(result.ok).toBe(true);
    expect(result.nameservers).toEqual(target);
    expect(lastPutBody).toEqual({
      ns1: "ns1.new.example",
      ns2: "ns2.new.example",
      ns3: "ns3.new.example",
    });
  });

  it("rejects more than four nameservers", async () => {
    const provider = new HostingerProvider();
    const domain = await provider.getDomain(context(), "example.com");
    const result = await provider.updateNameservers(context(), domain, [
      "ns1.example.com",
      "ns2.example.com",
      "ns3.example.com",
      "ns4.example.com",
      "ns5.example.com",
    ]);
    expect(result.ok).toBe(false);
    expect(result.errorCode).toBe("TOO_MANY_NAMESERVERS");
  });

  it("maps unauthorized errors to a readable message", async () => {
    process.env.HOSTINGER_API_BASE = "http://127.0.0.1:1";
    const provider = new HostingerProvider();
    const test = await provider.testConnection(context());
    expect(test.ok).toBe(false);
    expect(test.message).toBeTruthy();
    process.env.HOSTINGER_API_BASE = baseUrl;
  });

  it("paces detail requests from the previous request start and defaults to 700ms", async () => {
    requestTimes.length = 0;
    process.env.HOSTINGER_DETAIL_DELAY_MS = "40";
    try {
      const provider = new HostingerProvider();
      const domains = [];
      for await (const domain of provider.listDomains(context())) domains.push(domain);
      expect(domains).toHaveLength(2);
    } finally {
      process.env.HOSTINGER_DETAIL_DELAY_MS = "0";
    }
    expect(requestTimes).toHaveLength(2);
    expect((requestTimes[1] ?? 0) - (requestTimes[0] ?? 0)).toBeGreaterThanOrEqual(32);
    delete process.env.HOSTINGER_DETAIL_DELAY_MS;
    expect(hostingerDelayMs()).toBe(700);
    process.env.HOSTINGER_DETAIL_DELAY_MS = "0";
  });
});
