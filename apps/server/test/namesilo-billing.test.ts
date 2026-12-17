import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createImportedLiveAccount } from "../src/accounts/live.js";
import { getAccountRow } from "../src/accounts/repository.js";
import { buildApp } from "../src/app.js";
import type { AppConfig } from "../src/config.js";
import { type AppDatabase, closeDatabase, openDatabase } from "../src/db/client.js";
import { NamesiloApiError } from "../src/providers/namesilo/api.js";
import { getBillingOverview, getOrderDetail } from "../src/providers/namesilo/billing.js";
import { createMockAccount } from "../src/services/seed.js";

interface FakeCall {
  operation: string;
  method: string;
  params: Record<string, string>;
  at: number;
}

interface FakeResponse {
  status: number;
  reply: unknown;
}

interface FakeState {
  calls: FakeCall[];
  balance: FakeResponse;
  orders: FakeResponse;
  details: Record<string, FakeResponse>;
  failNetwork?: boolean;
}

let server: Server;
let state: FakeState;

const credentials = { apiKey: "billing-key", apiSecret: "" };

function resetState(): FakeState {
  return {
    calls: [],
    balance: {
      status: 200,
      reply: { code: 300, detail: "success", balance: "38.00" },
    },
    orders: {
      status: 200,
      reply: {
        code: 300,
        detail: "success",
        order: [
          {
            order_number: "1001",
            order_date: "2026-12-16 03:05:08",
            method: "Credit Card",
            total: 26.97,
          },
          {
            order_number: "1002",
            order_date: "2026-12-16 03:39:33",
            method: "PayPal",
            total: 8.99,
          },
        ],
      },
    },
    details: {
      "1002": {
        status: 200,
        reply: {
          code: 300,
          detail: "success",
          order_number: "1002",
          order_date: "2026-12-16 03:39:33",
          method: "PayPal",
          total: 8.99,
          order_details: [
            {
              description: "Domain Renewal - example.com",
              years_qty: 1,
              price: 8.99,
              subtotal: 8.99,
              status: "Completed",
            },
          ],
        },
      },
    },
  };
}

function fakeResponse(response: import("node:http").ServerResponse, fixture: FakeResponse) {
  response.statusCode = fixture.status;
  response.setHeader("content-type", "application/json");
  response.end(JSON.stringify({ request: { operation: "fake" }, reply: fixture.reply }));
}

beforeAll(async () => {
  server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    const operation = url.pathname.replace(/^\/apibatch\//, "");
    const params = Object.fromEntries(url.searchParams.entries());
    state.calls.push({ operation, method: request.method ?? "", params, at: Date.now() });

    if (state.failNetwork && operation === "getAccountBalance") {
      request.socket.destroy();
      return;
    }

    if (operation === "getAccountBalance") {
      fakeResponse(response, state.balance);
      return;
    }
    if (operation === "listOrders") {
      fakeResponse(response, state.orders);
      return;
    }
    if (operation === "orderDetails") {
      const fixture = state.details[params.order_number ?? ""];
      if (fixture) {
        fakeResponse(response, fixture);
        return;
      }
      fakeResponse(response, {
        status: 200,
        reply: {
          code: 210,
          detail: "The provided order number is not associated with your account",
        },
      });
      return;
    }
    fakeResponse(response, { status: 404, reply: { code: 400, detail: "unknown operation" } });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No test server address");
  process.env.NAMESILO_API_BASE = `http://127.0.0.1:${address.port}/apibatch`;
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

describe("NameSilo billing provider", () => {
  it("queries balance then orders and normalizes sorted orders", async () => {
    const overview = await getBillingOverview("account-1", credentials);

    expect(state.calls.map((call) => call.operation)).toEqual(["getAccountBalance", "listOrders"]);
    expect(state.calls.every((call) => call.method === "GET")).toBe(true);
    expect(state.calls[0]?.params).toMatchObject({
      version: "1",
      type: "json",
      key: "billing-key",
    });
    expect(overview).toMatchObject({
      accountId: "account-1",
      provider: "namesilo",
      currency: "USD",
      balance: "38.00",
    });
    expect(overview.orders).toEqual([
      {
        orderNumber: "1002",
        orderDate: "2026-12-16 03:39:33",
        method: "PayPal",
        total: "8.99",
      },
      {
        orderNumber: "1001",
        orderDate: "2026-12-16 03:05:08",
        method: "Credit Card",
        total: "26.97",
      },
    ]);
    expect(Number.isNaN(Date.parse(overview.fetchedAt))).toBe(false);
    expect(JSON.stringify(overview)).not.toContain("billing-key");
  });

  it("accepts zero balance, empty orders and a single order object", async () => {
    state.balance.reply = { code: 300, detail: "success", balance: "0" };
    state.orders.reply = { code: 300, detail: "success", order: [] };
    const empty = await getBillingOverview("account-1", credentials);
    expect(empty.balance).toBe("0");
    expect(empty.orders).toEqual([]);

    state.orders.reply = {
      code: 300,
      detail: "success",
      order: {
        order_number: 77,
        order_date: "2026-12-17 01:02:03",
        method: "Bitcoin",
        total: 12,
      },
    };
    const single = await getBillingOverview("account-1", credentials);
    expect(single.orders).toEqual([
      {
        orderNumber: "77",
        orderDate: "2026-12-17 01:02:03",
        method: "Bitcoin",
        total: "12",
      },
    ]);
  });

  it("paces billing requests by the configured interval", async () => {
    process.env.NAMESILO_DETAIL_DELAY_MS = "40";
    try {
      await getBillingOverview("account-1", credentials);
    } finally {
      process.env.NAMESILO_DETAIL_DELAY_MS = "0";
    }
    expect(state.calls).toHaveLength(2);
    expect((state.calls[1]?.at ?? 0) - (state.calls[0]?.at ?? 0)).toBeGreaterThanOrEqual(30);
  });

  it("rejects malformed balance or order payloads as PROVIDER_ERROR", async () => {
    state.balance.reply = { code: 300, detail: "success" };
    await expect(getBillingOverview("account-1", credentials)).rejects.toMatchObject({
      code: "PROVIDER_ERROR",
      message: "NameSilo 返回了无法识别的账户余额。",
    });
    expect(state.calls.map((call) => call.operation)).toEqual(["getAccountBalance"]);

    state = resetState();
    state.orders.reply = { code: 300, detail: "success", order: "not-a-list" };
    await expect(getBillingOverview("account-1", credentials)).rejects.toMatchObject({
      code: "PROVIDER_ERROR",
      message: "NameSilo 返回了无法识别的订单列表。",
    });

    state = resetState();
    state.orders.reply = {
      code: 300,
      detail: "success",
      order: [{ order_number: "1001", total: 8.99 }],
    };
    await expect(getBillingOverview("account-1", credentials)).rejects.toMatchObject({
      code: "PROVIDER_ERROR",
      message: "NameSilo 返回了无法识别的订单数据。",
    });
  });

  it("maps auth and rate limit errors without retrying or leaking the key", async () => {
    state.balance = {
      status: 401,
      reply: { code: 110, detail: "Invalid API key" },
    };
    const authError = await getBillingOverview("account-1", credentials).catch((error) => error);
    expect(authError).toBeInstanceOf(NamesiloApiError);
    expect(authError).toMatchObject({ code: "PROVIDER_AUTH" });
    expect(authError.message).not.toContain("billing-key");
    expect(state.calls).toHaveLength(1);

    state = resetState();
    state.orders = { status: 429, reply: { code: 300, detail: "Too many requests" } };
    await expect(getBillingOverview("account-1", credentials)).rejects.toMatchObject({
      code: "PROVIDER_RATE_LIMITED",
    });
    expect(state.calls.map((call) => call.operation)).toEqual(["getAccountBalance", "listOrders"]);
  });

  it("queries order details and normalizes line items", async () => {
    const detail = await getOrderDetail("account-1", credentials, "1002");
    expect(state.calls).toHaveLength(1);
    expect(state.calls[0]).toMatchObject({
      operation: "orderDetails",
      method: "GET",
      params: { order_number: "1002", version: "1", type: "json", key: "billing-key" },
    });
    expect(detail).toMatchObject({
      accountId: "account-1",
      provider: "namesilo",
      currency: "USD",
      orderNumber: "1002",
      orderDate: "2026-12-16 03:39:33",
      method: "PayPal",
      total: "8.99",
      items: [
        {
          description: "Domain Renewal - example.com",
          yearsQty: 1,
          price: "8.99",
          subtotal: "8.99",
          status: "Completed",
        },
      ],
    });
    expect(JSON.stringify(detail)).not.toContain("billing-key");
  });

  it("accepts empty or partial detail line items", async () => {
    state.details["1002"] = {
      status: 200,
      reply: {
        code: 300,
        detail: "success",
        order_number: "1002",
        order_date: "2026-12-16 03:39:33",
        method: "PayPal",
        total: 8.99,
        order_details: { description: "Single item", years_qty: "2", status: 1 },
      },
    };
    const single = await getOrderDetail("account-1", credentials, "1002");
    expect(single.items).toEqual([
      { description: "Single item", yearsQty: 2, price: null, subtotal: null, status: "1" },
    ]);

    state.details["1002"].reply = {
      code: 300,
      detail: "success",
      order_number: "1002",
      order_date: "2026-12-16 03:39:33",
      method: "PayPal",
      total: 8.99,
      order_details: [],
    };
    const empty = await getOrderDetail("account-1", credentials, "1002");
    expect(empty.items).toEqual([]);
  });

  it("maps unknown orders to readable rejection and rejects invalid order numbers locally", async () => {
    const unknown = await getOrderDetail("account-1", credentials, "9999").catch((error) => error);
    expect(unknown).toBeInstanceOf(NamesiloApiError);
    expect(unknown).toMatchObject({
      code: "PROVIDER_REJECTED",
      apiCode: 210,
      message: "订单不存在，或不属于当前 NameSilo 账号。",
    });
    expect(state.calls).toHaveLength(1);

    state.calls = [];
    await expect(getOrderDetail("account-1", credentials, "abc")).rejects.toMatchObject({
      code: "PROVIDER_REJECTED",
      message: "订单号格式无效。",
    });
    expect(state.calls).toHaveLength(0);
  });

  it("redacts an echoed API key from upstream business errors", async () => {
    state.balance = {
      status: 400,
      reply: { code: 400, detail: "rejected key billing-key" },
    };
    const error = await getBillingOverview("account-1", credentials).catch((caught) => caught);
    expect(error).toBeInstanceOf(NamesiloApiError);
    expect(error).toMatchObject({ code: "PROVIDER_REJECTED" });
    expect(error.message).toBe("rejected key [redacted]");
    expect(error.message).not.toContain("billing-key");
  });

  it("maps network failures to PROVIDER_UNAVAILABLE without retrying", async () => {
    state.failNetwork = true;
    await expect(getBillingOverview("account-1", credentials)).rejects.toMatchObject({
      code: "PROVIDER_UNAVAILABLE",
      message: "无法连接 NameSilo API，请检查网络或代理。",
    });
    expect(state.calls.map((call) => call.operation)).toEqual(["getAccountBalance"]);
  });

  it("maps upstream HTTP 5xx on detail to PROVIDER_ERROR without retry", async () => {
    state.details["1002"] = {
      status: 503,
      reply: { code: 300, detail: "Temporarily unavailable" },
    };
    await expect(getOrderDetail("account-1", credentials, "1002")).rejects.toMatchObject({
      code: "PROVIDER_ERROR",
      message: "Temporarily unavailable",
    });
    expect(state.calls).toHaveLength(1);
  });
});

describe("NameSilo billing routes", () => {
  const routeDir = mkdtempSync(path.join(tmpdir(), "domain-dashboard-namesilo-billing-"));
  const routeConfig: AppConfig = {
    host: "127.0.0.1",
    port: 0,
    portAuto: true,
    dataDir: routeDir,
    dbPath: path.join(routeDir, "test.sqlite"),
    sessionSecret: "test-session-secret-test-session-secret",
    masterKey: Buffer.alloc(32, 7),
    staticRoot: "",
    logger: false,
    authMode: "off",
    lanAccess: false,
    appShell: "browser",
    lifecycleControl: "off",
    mockEnabled: true,
    accountsDirectory: path.join(routeDir, "domain_accounts"),
  };
  let app: FastifyInstance;
  let database: AppDatabase;
  let namesiloAccountId = "";
  let spaceshipAccountId = "";
  let mockAccountId = "";

  beforeAll(async () => {
    database = openDatabase(routeConfig.dbPath);
    app = await buildApp({ config: routeConfig, database, staticRoot: null, seed: false });
    namesiloAccountId = createImportedLiveAccount(database, routeConfig, {
      provider: "namesilo",
      label: "Billing NameSilo",
      mode: "read_write",
      credentials: { apiKey: "route-secret-key", apiSecret: "" },
    }).id;
    spaceshipAccountId = createImportedLiveAccount(database, routeConfig, {
      provider: "spaceship",
      label: "Spaceship Live",
      mode: "read_write",
      credentials: { apiKey: "space-key", apiSecret: "space-secret" },
    }).id;
    mockAccountId = createMockAccount(database, {
      provider: "namesilo",
      label: "Mock NameSilo",
      mode: "read_only",
      masterKey: routeConfig.masterKey,
      credentials: { apiKey: "mock-key", apiSecret: "mock-secret" },
    }).id;
  });

  afterAll(async () => {
    await app.close();
    closeDatabase(database);
    rmSync(routeDir, { recursive: true, force: true });
  });

  it("requires authentication for both billing routes", async () => {
    const authDir = mkdtempSync(path.join(tmpdir(), "domain-dashboard-namesilo-billing-auth-"));
    const authConfig: AppConfig = {
      ...routeConfig,
      dataDir: authDir,
      dbPath: path.join(authDir, "auth.sqlite"),
      accountsDirectory: path.join(authDir, "domain_accounts"),
      authMode: "password",
    };
    const authDatabase = openDatabase(authConfig.dbPath);
    const authApp = await buildApp({
      config: authConfig,
      database: authDatabase,
      staticRoot: null,
      seed: false,
    });
    try {
      const overview = await authApp.inject({
        method: "GET",
        url: `/api/v1/accounts/${namesiloAccountId}/billing`,
      });
      const detail = await authApp.inject({
        method: "GET",
        url: `/api/v1/accounts/${namesiloAccountId}/billing/orders/1002`,
      });
      expect(overview.statusCode).toBe(401);
      expect(detail.statusCode).toBe(401);
    } finally {
      await authApp.close();
      closeDatabase(authDatabase);
      rmSync(authDir, { recursive: true, force: true });
    }
  });

  it("returns a no-store billing overview without credentials", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/accounts/${namesiloAccountId}/billing`,
    });
    expect(response.statusCode).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    const body = response.json();
    expect(body).toMatchObject({
      accountId: namesiloAccountId,
      provider: "namesilo",
      currency: "USD",
      balance: "38.00",
    });
    expect(body.orders.map((order: { orderNumber: string }) => order.orderNumber)).toEqual([
      "1002",
      "1001",
    ]);
    expect(response.body).not.toContain("route-secret-key");
    expect(response.body).not.toContain("credentials");
  });

  it("returns 404 and 422 BILLING_UNSUPPORTED for unknown, mock and other-provider accounts", async () => {
    const unknown = await app.inject({
      method: "GET",
      url: "/api/v1/accounts/missing/billing",
    });
    expect(unknown.statusCode).toBe(404);
    expect(unknown.json().error.code).toBe("NOT_FOUND");
    expect(unknown.headers["cache-control"]).toBe("no-store");

    state.calls = [];
    const spaceship = await app.inject({
      method: "GET",
      url: `/api/v1/accounts/${spaceshipAccountId}/billing`,
    });
    expect(spaceship.statusCode).toBe(422);
    expect(spaceship.json().error.code).toBe("BILLING_UNSUPPORTED");

    const mock = await app.inject({
      method: "GET",
      url: `/api/v1/accounts/${mockAccountId}/billing`,
    });
    expect(mock.statusCode).toBe(422);
    expect(mock.json().error.code).toBe("BILLING_UNSUPPORTED");
    expect(state.calls).toHaveLength(0);
  });

  it("maps provider auth errors to 422 without mutating the local account", async () => {
    const before = getAccountRow(database, namesiloAccountId);
    const domainsBefore = database.sqlite
      .prepare("SELECT COUNT(*) AS count FROM domains")
      .get() as { count: number };
    state.balance = { status: 401, reply: { code: 110, detail: "Invalid API key" } };
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/accounts/${namesiloAccountId}/billing`,
    });
    expect(response.statusCode).toBe(422);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.json().error).toMatchObject({
      code: "PROVIDER_AUTH",
      message: "NameSilo API Key 无效或已失效。",
    });
    expect(response.body).not.toContain("route-secret-key");
    expect(state.calls).toHaveLength(1);

    const after = getAccountRow(database, namesiloAccountId);
    expect(after?.status).toBe(before?.status);
    expect(after?.lastCheckedAt).toEqual(before?.lastCheckedAt);
    expect(after?.lastErrorCode).toBe(before?.lastErrorCode);
    expect(after?.updatedAt).toEqual(before?.updatedAt);
    const domainsAfter = database.sqlite.prepare("SELECT COUNT(*) AS count FROM domains").get() as {
      count: number;
    };
    expect(domainsAfter.count).toBe(domainsBefore.count);
  });

  it("redacts echoed credentials in billing error responses", async () => {
    state.balance = {
      status: 400,
      reply: { code: 400, detail: "rejected route-secret-key" },
    };
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/accounts/${namesiloAccountId}/billing`,
    });
    expect(response.statusCode).toBe(422);
    expect(response.json().error.message).toBe("rejected [redacted]");
    expect(response.body).not.toContain("route-secret-key");
  });

  it("maps malformed upstream payloads to 502 PROVIDER_ERROR", async () => {
    state.balance.reply = { code: 300, detail: "success" };
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/accounts/${namesiloAccountId}/billing`,
    });
    expect(response.statusCode).toBe(502);
    expect(response.json().error).toMatchObject({
      code: "PROVIDER_ERROR",
      message: "NameSilo 返回了无法识别的账户余额。",
    });
  });

  it("returns order detail and validates or maps invalid order numbers", async () => {
    const ok = await app.inject({
      method: "GET",
      url: `/api/v1/accounts/${namesiloAccountId}/billing/orders/1002`,
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.headers["cache-control"]).toBe("no-store");
    expect(ok.json()).toMatchObject({
      accountId: namesiloAccountId,
      orderNumber: "1002",
      orderDate: "2026-12-16 03:39:33",
      total: "8.99",
      items: [{ description: "Domain Renewal - example.com", yearsQty: 1, status: "Completed" }],
    });
    expect(ok.body).not.toContain("route-secret-key");

    state.calls = [];
    const invalid = await app.inject({
      method: "GET",
      url: `/api/v1/accounts/${namesiloAccountId}/billing/orders/abc`,
    });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json().error.code).toBe("VALIDATION_ERROR");
    expect(state.calls).toHaveLength(0);

    const unknownOrder = await app.inject({
      method: "GET",
      url: `/api/v1/accounts/${namesiloAccountId}/billing/orders/9999`,
    });
    expect(unknownOrder.statusCode).toBe(422);
    expect(unknownOrder.json().error).toMatchObject({
      code: "PROVIDER_REJECTED",
      message: "订单不存在，或不属于当前 NameSilo 账号。",
    });
    expect(state.calls).toHaveLength(1);
  });
});
