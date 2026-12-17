import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type IncomingMessage, type Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createImportedLiveAccount } from "../src/accounts/live.js";
import { getAccountRow } from "../src/accounts/repository.js";
import { buildApp } from "../src/app.js";
import type { AppConfig } from "../src/config.js";
import { type AppDatabase, closeDatabase, openDatabase } from "../src/db/client.js";
import {
  clearOpenProviderTokenCache,
  OpenProviderApiError,
} from "../src/providers/openprovider/api.js";
import {
  getBillingSummary,
  listInvoices,
  listPayments,
  listTransactions,
} from "../src/providers/openprovider/billing.js";
import { createMockAccount } from "../src/services/seed.js";

interface FakeCall {
  method: string;
  path: string;
  query: Record<string, string>;
  authorization: string;
}

interface FakeReply {
  status: number;
  body?: unknown;
  raw?: string;
  destroy?: boolean;
}

interface FakeState {
  calls: FakeCall[];
  logins: Array<Record<string, string>>;
  tokenSeq: number;
  requiredToken: string | null;
  summary: FakeReply;
  transactions: FakeReply;
  payments: FakeReply;
  invoices: FakeReply;
}

let server: Server;
let state: FakeState;

const credentials = { apiKey: "reseller@example.com", apiSecret: "billing-password" };
const tokenCredentials = { apiKey: "billing-token", apiSecret: "" };

function resetState(): FakeState {
  return {
    calls: [],
    logins: [],
    tokenSeq: 0,
    requiredToken: null,
    summary: {
      status: 200,
      body: {
        code: 0,
        desc: "",
        data: {
          id: 332115,
          balance: 4.26,
          reserved_balance: 0,
          settings: { currency: "USD" },
        },
      },
    },
    transactions: {
      status: 200,
      body: {
        code: 0,
        desc: "",
        data: {
          total: 73,
          results: [
            {
              type: "transaction",
              reference_id: 85976043,
              creation_date: "2026-12-11 10:12:51",
              action: "NEW",
              subject: "The 3% Credit Card transaction cost",
              quantity: 1,
              total: {
                product: { price: 3, currency: "USD" },
                reseller: { price: 3.2, currency: "USD" },
              },
              object_type: "Other",
            },
            {
              type: "transaction",
              reference_id: 85976044,
              creation_date: "2026-12-12 01:02:03",
              action: "RENEW",
              subject: "example.com renewal",
              quantity: "2",
              total: { product: { price: 17.98, currency: "EUR" } },
              object_type: "Domain",
            },
          ],
        },
      },
    },
    payments: {
      status: 200,
      body: {
        code: 0,
        desc: "",
        data: {
          total: 15,
          results: [
            {
              id: 1660972,
              type: "online",
              method: "credit_card",
              creation_date: "2026-12-11 10:09:37",
              amount: {
                product: { price: 103, currency: "USD" },
                reseller: { price: 103.5, currency: "USD" },
              },
              payment_date: "2026-12-11 10:12:51",
              confirmation_date: "2026-12-11 10:12:51",
              is_processed: true,
              status: "processed",
            },
            {
              id: 1660973,
              type: "manual",
              method: "bank",
              creation_date: "2026-12-10 09:00:00",
              amount: { product: { price: 50, currency: "USD" } },
              status: "pending",
            },
          ],
        },
      },
    },
    invoices: {
      status: 200,
      body: { code: 0, desc: "", data: { total: 0 } },
    },
  };
}

async function readJson(request: IncomingMessage): Promise<unknown> {
  let body = "";
  for await (const chunk of request) body += chunk;
  return body ? JSON.parse(body) : null;
}

function sendReply(
  response: import("node:http").ServerResponse,
  reply: FakeReply,
  request: IncomingMessage,
) {
  if (reply.destroy) {
    request.socket.destroy();
    return;
  }
  response.statusCode = reply.status;
  if (reply.raw !== undefined) {
    response.setHeader("content-type", "text/plain");
    response.end(reply.raw);
    return;
  }
  response.setHeader("content-type", "application/json");
  response.end(JSON.stringify(reply.body));
}

beforeAll(async () => {
  server = createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    if (request.method === "POST" && url.pathname === "/auth/login") {
      const body = await readJson(request);
      state.logins.push(typeof body === "object" && body ? (body as Record<string, string>) : {});
      state.tokenSeq += 1;
      response.setHeader("content-type", "application/json");
      response.end(
        JSON.stringify({
          code: 0,
          desc: "",
          data: { token: `login-${state.tokenSeq}`, reseller_id: 332115 },
        }),
      );
      return;
    }

    const authorization = request.headers.authorization ?? "";
    state.calls.push({
      method: request.method ?? "",
      path: url.pathname,
      query: Object.fromEntries(url.searchParams.entries()),
      authorization,
    });

    if (state.requiredToken && authorization !== `Bearer ${state.requiredToken}`) {
      response.statusCode = 401;
      response.setHeader("content-type", "application/json");
      response.end(JSON.stringify({ code: 10000, desc: "Invalid token.", data: null }));
      return;
    }

    const reply =
      url.pathname === "/resellers"
        ? state.summary
        : url.pathname === "/transactions"
          ? state.transactions
          : url.pathname === "/payments"
            ? state.payments
            : url.pathname === "/invoices"
              ? state.invoices
              : { status: 404, body: { code: 404, desc: "Not found.", data: null } };
    sendReply(response, reply, request);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No test server address");
  process.env.OPENPROVIDER_API_BASE = `http://127.0.0.1:${address.port}`;
});

beforeEach(() => {
  state = resetState();
  clearOpenProviderTokenCache();
});

afterAll(async () => {
  delete process.env.OPENPROVIDER_API_BASE;
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
});

describe("OpenProvider billing provider", () => {
  it("queries the reseller summary with settings and reuses the cached login token", async () => {
    const summary = await getBillingSummary("account-1", credentials);

    expect(summary).toMatchObject({
      accountId: "account-1",
      provider: "openprovider",
      currency: "USD",
      balance: "4.26",
      reservedBalance: "0",
    });
    expect(Number.isNaN(Date.parse(summary.fetchedAt))).toBe(false);
    expect(state.logins).toHaveLength(1);
    expect(state.calls).toHaveLength(1);
    expect(state.calls[0]).toMatchObject({
      method: "GET",
      path: "/resellers",
      query: { with_settings: "true" },
      authorization: "Bearer login-1",
    });
    expect(JSON.stringify(summary)).not.toContain("billing-password");
    expect(JSON.stringify(summary)).not.toContain("reseller@example.com");

    await getBillingSummary("account-1", credentials);
    expect(state.logins).toHaveLength(1);
    expect(state.calls).toHaveLength(2);
  });

  it("accepts zero balance, reserved balance and an uppercase-normalized currency", async () => {
    state.summary.body = {
      code: 0,
      desc: "",
      data: { balance: "0", reserved_balance: 10.5, settings: { currency: "eur" } },
    };
    const summary = await getBillingSummary("account-1", credentials);
    expect(summary).toMatchObject({
      currency: "EUR",
      balance: "0",
      reservedBalance: "10.5",
    });
  });

  it("normalizes transaction and payment pages with reseller-first amounts and product fallback", async () => {
    const transactions = await listTransactions("account-1", credentials, {
      limit: 10,
      offset: 5,
    });
    expect(state.calls[0]).toMatchObject({
      method: "GET",
      path: "/transactions",
      query: { limit: "10", offset: "5" },
    });
    expect(state.calls[0]?.query).not.toHaveProperty("order");
    expect(state.calls[0]?.query).not.toHaveProperty("order_by");
    expect(transactions).toMatchObject({
      accountId: "account-1",
      provider: "openprovider",
      resource: "transactions",
      total: 73,
      limit: 10,
      offset: 5,
    });
    expect(transactions.items).toEqual([
      {
        referenceId: 85976043,
        creationDate: "2026-12-11 10:12:51",
        action: "NEW",
        subject: "The 3% Credit Card transaction cost",
        objectType: "Other",
        quantity: 1,
        total: "3.2",
        currency: "USD",
      },
      {
        referenceId: 85976044,
        creationDate: "2026-12-12 01:02:03",
        action: "RENEW",
        subject: "example.com renewal",
        objectType: "Domain",
        quantity: 2,
        total: "17.98",
        currency: "EUR",
      },
    ]);

    const payments = await listPayments("account-1", credentials, { limit: 20, offset: 0 });
    expect(state.calls[1]).toMatchObject({
      method: "GET",
      path: "/payments",
      query: { limit: "20", offset: "0" },
    });
    expect(payments).toMatchObject({ resource: "payments", total: 15, limit: 20, offset: 0 });
    expect(payments.items).toEqual([
      {
        id: 1660972,
        creationDate: "2026-12-11 10:09:37",
        method: "credit_card",
        status: "processed",
        amount: "103.5",
        currency: "USD",
      },
      {
        id: 1660973,
        creationDate: "2026-12-10 09:00:00",
        method: "bank",
        status: "pending",
        amount: "50",
        currency: "USD",
      },
    ]);
  });

  it("treats a missing results field as an empty invoice list and filters invoice URLs", async () => {
    const empty = await listInvoices("account-1", credentials, { limit: 10, offset: 0 });
    expect(empty).toMatchObject({
      resource: "invoices",
      total: 0,
      limit: 10,
      offset: 0,
      items: [],
    });
    expect(state.calls[0]?.query).toEqual({ limit: "10", offset: "0" });

    state.invoices.body = {
      code: 0,
      desc: "",
      data: {
        total: 2,
        results: [
          {
            id: 555,
            invoice_number: "INV-2026-001",
            creation_date: "2026-12-01 00:00:00",
            amount: {
              product: { price: 10, currency: "USD" },
              reseller: { price: 9.5, currency: "USD" },
            },
            invoice_url: "https://cp.openprovider.eu/invoices/555",
            attachment_url: "javascript:alert(1)",
          },
          {
            id: 556,
            invoice_number: "",
            creation_date: "2026-12-02 00:00:00",
            amount: { product: { price: "4.20", currency: "usd" } },
            attachment_url: "https://cp.openprovider.eu/invoices/556.pdf",
          },
        ],
      },
    };
    const invoices = await listInvoices("account-1", credentials, { limit: 10, offset: 0 });
    expect(invoices.items).toEqual([
      {
        id: 555,
        invoiceNumber: "INV-2026-001",
        creationDate: "2026-12-01 00:00:00",
        amount: "9.5",
        currency: "USD",
        invoiceUrl: "https://cp.openprovider.eu/invoices/555",
        attachmentUrl: null,
      },
      {
        id: 556,
        invoiceNumber: "",
        creationDate: "2026-12-02 00:00:00",
        amount: "4.20",
        currency: "USD",
        invoiceUrl: null,
        attachmentUrl: "https://cp.openprovider.eu/invoices/556.pdf",
      },
    ]);
  });

  it("rejects malformed summaries, list envelopes and records as PROVIDER_ERROR", async () => {
    state.summary.body = { code: 0, desc: "", data: { balance: 4.26, reserved_balance: 0 } };
    await expect(getBillingSummary("account-1", credentials)).rejects.toMatchObject({
      code: "PROVIDER_ERROR",
      message: "OpenProvider 返回了无法识别的账户余额。",
    });
    expect(state.calls).toHaveLength(1);

    state = resetState();
    clearOpenProviderTokenCache();
    state.transactions.body = { code: 0, desc: "", data: { total: 5 } };
    await expect(
      listTransactions("account-1", credentials, { limit: 10, offset: 0 }),
    ).rejects.toMatchObject({
      code: "PROVIDER_ERROR",
      message: "OpenProvider 返回了无法识别的交易列表。",
    });

    state = resetState();
    clearOpenProviderTokenCache();
    state.payments.body = { code: 0, desc: "", data: { total: 1, results: "bad" } };
    await expect(
      listPayments("account-1", credentials, { limit: 10, offset: 0 }),
    ).rejects.toMatchObject({
      code: "PROVIDER_ERROR",
      message: "OpenProvider 返回了无法识别的支付列表。",
    });

    state = resetState();
    clearOpenProviderTokenCache();
    state.invoices.body = {
      code: 0,
      desc: "",
      data: { total: 1, results: [{ id: 1, creation_date: "2026-01-01 00:00:00" }] },
    };
    await expect(
      listInvoices("account-1", credentials, { limit: 10, offset: 0 }),
    ).rejects.toMatchObject({
      code: "PROVIDER_ERROR",
      message: "OpenProvider 返回了无法识别的发票记录。",
    });
  });

  it("maps auth, rate limit, rejection, 5xx, network and malformed responses without extra retries", async () => {
    state.summary = {
      status: 401,
      body: { code: 10005, desc: "Access denied", data: null },
    };
    const authError = await getBillingSummary("account-1", tokenCredentials).catch(
      (error) => error,
    );
    expect(authError).toBeInstanceOf(OpenProviderApiError);
    expect(authError).toMatchObject({ code: "PROVIDER_AUTH" });
    expect(authError.message).not.toContain("billing-token");
    expect(state.calls).toHaveLength(1);
    expect(state.logins).toHaveLength(0);

    state = resetState();
    clearOpenProviderTokenCache();
    state.payments = {
      status: 429,
      body: { code: 0, desc: "Calls limit has been reached", data: null },
    };
    await expect(
      listPayments("account-1", tokenCredentials, { limit: 10, offset: 0 }),
    ).rejects.toMatchObject({ code: "PROVIDER_RATE_LIMITED" });
    expect(state.calls).toHaveLength(1);

    state = resetState();
    clearOpenProviderTokenCache();
    state.invoices = {
      status: 422,
      body: { code: 422, desc: "Rejected by provider", data: null },
    };
    await expect(
      listInvoices("account-1", tokenCredentials, { limit: 10, offset: 0 }),
    ).rejects.toMatchObject({
      code: "PROVIDER_REJECTED",
      message: "Rejected by provider",
    });

    state = resetState();
    clearOpenProviderTokenCache();
    state.transactions = {
      status: 503,
      body: { code: 0, desc: "Temporarily unavailable", data: null },
    };
    await expect(
      listTransactions("account-1", tokenCredentials, { limit: 10, offset: 0 }),
    ).rejects.toMatchObject({ code: "PROVIDER_ERROR", message: "Temporarily unavailable" });
    expect(state.calls).toHaveLength(1);

    state = resetState();
    clearOpenProviderTokenCache();
    state.summary = { status: 0, destroy: true };
    await expect(getBillingSummary("account-1", tokenCredentials)).rejects.toMatchObject({
      code: "PROVIDER_UNAVAILABLE",
      message: "无法连接 OpenProvider API，请检查网络或代理。",
    });
    expect(state.calls).toHaveLength(1);

    state = resetState();
    clearOpenProviderTokenCache();
    state.payments = { status: 200, raw: "not-json" };
    await expect(
      listPayments("account-1", tokenCredentials, { limit: 10, offset: 0 }),
    ).rejects.toMatchObject({
      code: "PROVIDER_ERROR",
      message: "OpenProvider API 返回了无法解析的响应。",
    });
    expect(state.calls).toHaveLength(1);
  });

  it("refreshes a cached login token once after a 401 in username/password mode", async () => {
    state.requiredToken = "login-2";
    const summary = await getBillingSummary("account-1", credentials);
    expect(summary.balance).toBe("4.26");
    expect(state.logins).toHaveLength(2);
    expect(state.calls.map((call) => call.authorization)).toEqual([
      "Bearer login-1",
      "Bearer login-2",
    ]);
  });

  it("redacts echoed credentials in upstream error messages", async () => {
    state.summary = {
      status: 400,
      body: {
        code: 400,
        desc: "rejected reseller@example.com / billing-password",
        data: null,
      },
    };
    const error = await getBillingSummary("account-1", credentials).catch((caught) => caught);
    expect(error).toBeInstanceOf(OpenProviderApiError);
    expect(error).toMatchObject({ code: "PROVIDER_ERROR" });
    expect(error.message).toBe("rejected [redacted] / [redacted]");
    expect(error.message).not.toContain("billing-password");
    expect(state.calls).toHaveLength(1);

    state = resetState();
    clearOpenProviderTokenCache();
    state.summary = {
      status: 400,
      body: { code: 400, desc: "bad token billing-token", data: null },
    };
    const tokenError = await getBillingSummary("account-1", tokenCredentials).catch(
      (caught) => caught,
    );
    expect(tokenError.message).toBe("bad token [redacted]");
    expect(tokenError.message).not.toContain("billing-token");
  });
});

describe("OpenProvider billing routes", () => {
  const routeDir = mkdtempSync(path.join(tmpdir(), "domain-dashboard-openprovider-billing-"));
  const routeConfig: AppConfig = {
    host: "127.0.0.1",
    port: 0,
    portAuto: true,
    dataDir: routeDir,
    dbPath: path.join(routeDir, "test.sqlite"),
    sessionSecret: "test-session-secret-test-session-secret",
    masterKey: Buffer.alloc(32, 9),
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
  let openproviderAccountId = "";
  let spaceshipAccountId = "";
  let mockAccountId = "";

  beforeAll(async () => {
    database = openDatabase(routeConfig.dbPath);
    app = await buildApp({ config: routeConfig, database, staticRoot: null, seed: false });
    openproviderAccountId = createImportedLiveAccount(database, routeConfig, {
      provider: "openprovider",
      label: "Billing OpenProvider",
      mode: "read_write",
      credentials: { apiKey: "route-user@example.com", apiSecret: "route-pass" },
    }).id;
    spaceshipAccountId = createImportedLiveAccount(database, routeConfig, {
      provider: "spaceship",
      label: "Spaceship Live",
      mode: "read_write",
      credentials: { apiKey: "space-key", apiSecret: "space-secret" },
    }).id;
    mockAccountId = createMockAccount(database, {
      provider: "openprovider",
      label: "Mock OpenProvider",
      mode: "read_only",
      masterKey: routeConfig.masterKey,
      credentials: { apiKey: "mock-user", apiSecret: "mock-pass" },
    }).id;
  });

  afterAll(async () => {
    await app.close();
    closeDatabase(database);
    rmSync(routeDir, { recursive: true, force: true });
  });

  it("requires authentication for all four OpenProvider billing routes", async () => {
    const authDir = mkdtempSync(path.join(tmpdir(), "domain-dashboard-openprovider-billing-auth-"));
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
      const base = `/api/v1/accounts/${openproviderAccountId}/billing/openprovider`;
      for (const url of [base, `${base}/transactions`, `${base}/payments`, `${base}/invoices`]) {
        const response = await authApp.inject({ method: "GET", url });
        expect(response.statusCode).toBe(401);
      }
    } finally {
      await authApp.close();
      closeDatabase(authDatabase);
      rmSync(authDir, { recursive: true, force: true });
    }
  });

  it("returns no-store summary and paginated lists without credentials", async () => {
    const summary = await app.inject({
      method: "GET",
      url: `/api/v1/accounts/${openproviderAccountId}/billing/openprovider`,
    });
    expect(summary.statusCode).toBe(200);
    expect(summary.headers["cache-control"]).toBe("no-store");
    expect(summary.json()).toMatchObject({
      accountId: openproviderAccountId,
      provider: "openprovider",
      currency: "USD",
      balance: "4.26",
      reservedBalance: "0",
    });
    expect(summary.body).not.toContain("route-pass");
    expect(summary.body).not.toContain("route-user");
    expect(state.logins).toHaveLength(1);
    expect(state.calls[0]).toMatchObject({
      method: "GET",
      path: "/resellers",
      query: { with_settings: "true" },
    });

    const transactions = await app.inject({
      method: "GET",
      url: `/api/v1/accounts/${openproviderAccountId}/billing/openprovider/transactions?limit=10&offset=5`,
    });
    expect(transactions.statusCode).toBe(200);
    expect(transactions.headers["cache-control"]).toBe("no-store");
    expect(transactions.json()).toMatchObject({
      resource: "transactions",
      total: 73,
      limit: 10,
      offset: 5,
    });
    expect(transactions.json().items).toHaveLength(2);
    expect(state.calls[1]).toMatchObject({
      method: "GET",
      path: "/transactions",
      query: { limit: "10", offset: "5" },
    });

    const payments = await app.inject({
      method: "GET",
      url: `/api/v1/accounts/${openproviderAccountId}/billing/openprovider/payments`,
    });
    expect(payments.statusCode).toBe(200);
    expect(payments.json()).toMatchObject({
      resource: "payments",
      total: 15,
      limit: 10,
      offset: 0,
    });
    expect(state.calls[2]).toMatchObject({
      path: "/payments",
      query: { limit: "10", offset: "0" },
    });

    const invoices = await app.inject({
      method: "GET",
      url: `/api/v1/accounts/${openproviderAccountId}/billing/openprovider/invoices`,
    });
    expect(invoices.statusCode).toBe(200);
    expect(invoices.json()).toMatchObject({
      resource: "invoices",
      total: 0,
      limit: 10,
      offset: 0,
      items: [],
    });
    expect(state.calls.every((call) => call.method === "GET")).toBe(true);
    expect(
      state.calls.every((call) => !("order" in call.query) && !("order_by" in call.query)),
    ).toBe(true);
  });

  it("rejects invalid pagination parameters locally with 400 without calling upstream", async () => {
    const callsBefore = state.calls.length;
    for (const query of [
      "limit=0",
      "limit=101",
      "limit=abc",
      "limit=",
      "limit=1.5",
      "offset=-1",
      "offset=1000001",
      "offset=abc",
    ]) {
      const response = await app.inject({
        method: "GET",
        url: `/api/v1/accounts/${openproviderAccountId}/billing/openprovider/payments?${query}`,
      });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toMatchObject({ error: { code: "VALIDATION_ERROR" } });
    }
    expect(state.calls.length).toBe(callsBefore);
  });

  it("returns 404 and 422 BILLING_UNSUPPORTED for unknown, mock and other-provider accounts", async () => {
    const unknown = await app.inject({
      method: "GET",
      url: "/api/v1/accounts/missing-account/billing/openprovider",
    });
    expect(unknown.statusCode).toBe(404);
    expect(unknown.json()).toMatchObject({ error: { code: "NOT_FOUND" } });

    for (const accountId of [mockAccountId, spaceshipAccountId]) {
      for (const suffix of ["", "/transactions", "/payments", "/invoices"]) {
        const response = await app.inject({
          method: "GET",
          url: `/api/v1/accounts/${accountId}/billing/openprovider${suffix}`,
        });
        expect(response.statusCode).toBe(422);
        expect(response.json()).toMatchObject({
          error: {
            code: "BILLING_UNSUPPORTED",
            message: "仅 OpenProvider 真实账号支持账单查询。",
          },
        });
      }
    }
    expect(state.calls).toHaveLength(0);
  });

  it("maps upstream errors without leaking credentials or mutating the local account", async () => {
    const before = getAccountRow(database, openproviderAccountId);
    expect(before).toBeTruthy();

    state.summary = { status: 429, body: { code: 0, desc: "Too many requests.", data: null } };
    const rateLimited = await app.inject({
      method: "GET",
      url: `/api/v1/accounts/${openproviderAccountId}/billing/openprovider`,
    });
    expect(rateLimited.statusCode).toBe(422);
    expect(rateLimited.headers["cache-control"]).toBe("no-store");
    expect(rateLimited.json()).toMatchObject({ error: { code: "PROVIDER_RATE_LIMITED" } });
    expect(rateLimited.body).not.toContain("route-pass");
    expect(state.calls).toHaveLength(1);

    state = resetState();
    clearOpenProviderTokenCache();
    state.payments = {
      status: 503,
      body: { code: 0, desc: "Temporarily unavailable", data: null },
    };
    const unavailable = await app.inject({
      method: "GET",
      url: `/api/v1/accounts/${openproviderAccountId}/billing/openprovider/payments`,
    });
    expect(unavailable.statusCode).toBe(502);
    expect(unavailable.headers["cache-control"]).toBe("no-store");
    expect(unavailable.json()).toMatchObject({
      error: { code: "PROVIDER_ERROR", message: "Temporarily unavailable" },
    });
    expect(state.calls).toHaveLength(1);

    state = resetState();
    clearOpenProviderTokenCache();
    state.summary = {
      status: 400,
      body: {
        code: 400,
        desc: "rejected route-user@example.com / route-pass",
        data: null,
      },
    };
    const redacted = await app.inject({
      method: "GET",
      url: `/api/v1/accounts/${openproviderAccountId}/billing/openprovider`,
    });
    expect(redacted.statusCode).toBe(502);
    expect(redacted.json()).toMatchObject({
      error: {
        code: "PROVIDER_ERROR",
        message: "rejected [redacted] / [redacted]",
      },
    });
    expect(redacted.body).not.toContain("route-pass");
    expect(redacted.body).not.toContain("route-user");

    state = resetState();
    clearOpenProviderTokenCache();
    state.summary = {
      status: 401,
      body: { code: 10005, desc: "Access denied", data: null },
    };
    const auth = await app.inject({
      method: "GET",
      url: `/api/v1/accounts/${openproviderAccountId}/billing/openprovider`,
    });
    expect(auth.statusCode).toBe(422);
    expect(auth.json()).toMatchObject({ error: { code: "PROVIDER_AUTH" } });
    expect(state.logins).toHaveLength(2);
    expect(state.calls).toHaveLength(2);
    expect(auth.body).not.toContain("route-pass");

    state = resetState();
    clearOpenProviderTokenCache();
    state.invoices = {
      status: 200,
      body: { code: 0, desc: "", data: { total: 3, results: "bad" } },
    };
    const malformed = await app.inject({
      method: "GET",
      url: `/api/v1/accounts/${openproviderAccountId}/billing/openprovider/invoices`,
    });
    expect(malformed.statusCode).toBe(502);
    expect(malformed.json()).toMatchObject({
      error: {
        code: "PROVIDER_ERROR",
        message: "OpenProvider 返回了无法识别的发票列表。",
      },
    });

    const after = getAccountRow(database, openproviderAccountId);
    expect(after).toMatchObject({
      status: before?.status,
      lastErrorCode: before?.lastErrorCode ?? null,
      lastCheckedAt: before?.lastCheckedAt ?? null,
      lastListSyncAt: before?.lastListSyncAt ?? null,
    });
  });
});
