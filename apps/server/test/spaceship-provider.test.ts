import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SpaceshipProvider } from "../src/providers/spaceship/spaceship.js";
import type { ProviderContext } from "../src/providers/types.js";

let server: Server;
let baseUrl = "";
let lastPutBody: unknown = null;
let listCalls = 0;
let readbackCalls = 0;
let updated = false;

function item(hosts: string[]) {
  return {
    name: "example.com",
    unicodeName: null,
    isPremium: false,
    autoRenew: true,
    registrationDate: "2020-01-01T00:00:00.000Z",
    expirationDate: "2027-12-14T00:00:00.000Z",
    lifecycleStatus: "registered",
    verificationStatus: "success",
    eppStatuses: [],
    suspensions: [],
    privacyProtection: { level: "high", contactForm: true },
    nameservers: { provider: "custom", hosts },
  };
}

beforeAll(async () => {
  server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    response.setHeader("content-type", "application/json");
    if (request.method === "GET" && url.pathname === "/domains") {
      listCalls += 1;
      response.end(
        JSON.stringify({ items: [item(["ns1.old.example", "ns2.old.example"])], total: 1 }),
      );
      return;
    }
    if (request.method === "GET" && url.pathname === "/domains/example.com") {
      readbackCalls += 1;
      response.end(
        JSON.stringify({
          ...item(
            updated
              ? ["ns1.new.example", "ns2.new.example"]
              : ["ns1.old.example", "ns2.old.example"],
          ),
          name: "example.com",
        }),
      );
      return;
    }
    if (request.method === "PUT" && url.pathname === "/domains/example.com/nameservers") {
      let body = "";
      request.on("data", (chunk) => {
        body += chunk;
      });
      request.on("end", () => {
        lastPutBody = JSON.parse(body);
        updated = true;
        response.end(JSON.stringify({ provider: "custom", hosts: ["ns1.new.example"] }));
      });
      return;
    }
    response.statusCode = 401;
    response.end(JSON.stringify({ detail: "unauthorized" }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No test server address");
  baseUrl = `http://127.0.0.1:${address.port}`;
  process.env.SPACESHIP_API_BASE = baseUrl;
});

afterAll(async () => {
  delete process.env.SPACESHIP_API_BASE;
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
});

function context(): ProviderContext {
  return {
    accountId: "test",
    provider: "spaceship",
    mode: "read_write",
    credentials: { apiKey: "key", apiSecret: "secret" },
    now: new Date("2026-12-14T00:00:00.000Z"),
  };
}

describe("SpaceshipProvider", () => {
  it("tests the connection and lists domains", async () => {
    const provider = new SpaceshipProvider();
    const test = await provider.testConnection(context());
    expect(test.ok).toBe(true);
    expect(test.message).toContain("1");

    const domains = [];
    for await (const domain of provider.listDomains(context())) domains.push(domain);
    expect(domains).toHaveLength(1);
    expect(domains[0]?.name).toBe("example.com");
    expect(listCalls).toBe(2);
  });

  it("writes nameservers and verifies via readback", async () => {
    const provider = new SpaceshipProvider();
    const domain = await provider.getDomain(context(), "example.com");
    const target = ["ns1.new.example", "ns2.new.example"];
    const result = await provider.updateNameservers(context(), domain, target);
    expect(result.ok).toBe(true);
    expect(result.nameservers).toEqual(target);
    expect(lastPutBody).toEqual({ provider: "custom", hosts: target });
    expect(readbackCalls).toBeGreaterThan(0);
  });

  it("maps unauthorized errors to a readable message", async () => {
    process.env.SPACESHIP_API_BASE = "http://127.0.0.1:1";
    const provider = new SpaceshipProvider();
    const test = await provider.testConnection(context());
    expect(test.ok).toBe(false);
    expect(test.message).toBeTruthy();
    process.env.SPACESHIP_API_BASE = baseUrl;
  });
});
