import { createHmac } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type IncomingMessage, type Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createImportedLiveAccount } from "../src/accounts/live.js";
import { buildApp } from "../src/app.js";
import type { AppConfig } from "../src/config.js";
import { type AppDatabase, closeDatabase, openDatabase } from "../src/db/client.js";

const dir = mkdtempSync(path.join(tmpdir(), "domain-dashboard-dynadot-api-"));
const config: AppConfig = {
  host: "127.0.0.1",
  port: 0,
  portAuto: true,
  dataDir: dir,
  dbPath: path.join(dir, "test.sqlite"),
  sessionSecret: "test-session-secret-test-session-secret",
  masterKey: Buffer.alloc(32, 23),
  staticRoot: "",
  logger: false,
  authMode: "password",
  lanAccess: false,
  appShell: "browser",
  lifecycleControl: "off",
  mockEnabled: false,
  accountsDirectory: path.join(dir, "accounts"),
};

const API_KEY = "dd_key_sentinel";
const API_SECRET = "dd_secret_sentinel";

interface Call {
  method: string;
  path: string;
  query: Record<string, string>;
  signatureValid: boolean;
  body: unknown;
}

const state = {
  challenge: false,
  failWrite: false,
  mismatchReadback: false,
  calls: [] as Call[],
  nameservers: new Map<string, string[]>([
    ["alpha.com", ["ns1.example.net", "ns2.example.net"]],
    ["beta.com", ["ns3.example.net", "ns4.example.net"]],
  ]),
};

let app: FastifyInstance;
let database: AppDatabase;
let server: Server;
let cookie = "";
let csrf = "";

function authHeaders() {
  return { cookie, "x-csrf-token": csrf };
}

function futureDate(days: number): string {
  const date = new Date(Date.now() + days * 86_400_000);
  return date.toISOString().slice(0, 10);
}

function registerDate(): number {
  return Date.parse(`${futureDate(0)}T00:00:00.000Z`);
}

function expiryDate(days: number): number {
  return Date.parse(`${futureDate(days)}T00:00:00.000Z`);
}

async function readBody(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString("utf8");
}

function domainRecord(name: string): Record<string, unknown> {
  const alpha = name === "alpha.com";
  return {
    domain_name: name,
    status: "active",
    expiration_date: expiryDate(alpha ? 365 : 10),
    registration_date: registerDate(),
    locked: alpha,
    disabled: false,
    hold: false,
    privacy: alpha ? "full" : "off",
    renew_option: alpha ? "auto" : "donot",
    glue_info: {
      glue_type: "name_servers",
      nameserver_list: (state.nameservers.get(name) ?? []).map((server_name) => ({
        server_name,
      })),
    },
    note: "private note only",
    folder_name: "private folder",
    registrant_contact_id: 424242,
  };
}

function writeJson(response: import("node:http").ServerResponse, body: unknown) {
  response.setHeader("content-type", "application/json");
  response.end(JSON.stringify(body));
}

beforeAll(async () => {
  server = createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    const rawBody = await readBody(request);
    const requestId = String(request.headers["x-request-id"] ?? "");
    const expected = createHmac("sha256", API_SECRET)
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
    const call: Call = {
      method: request.method ?? "GET",
      path: url.pathname,
      query: Object.fromEntries(url.searchParams.entries()),
      signatureValid:
        String(request.headers.authorization ?? "") === `Bearer ${API_KEY}` &&
        String(request.headers["x-signature"] ?? "") === expected,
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
      writeJson(response, { code: 401, message: "Invalid signature" });
      return;
    }

    if (request.method === "GET" && url.pathname === "/restful/v2/accounts/info") {
      writeJson(response, {
        code: 200,
        message: "Success",
        data: {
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
        },
      });
      return;
    }

    if (request.method === "GET" && url.pathname === "/restful/v2/domains") {
      const page = Number(url.searchParams.get("page") ?? "1");
      const items = page === 1 ? [domainRecord("alpha.com"), domainRecord("beta.com")] : [];
      writeJson(response, {
        code: 200,
        message: "Success",
        data: {
          domain_info_list: items,
          pagination_result: {
            page,
            page_size: 100,
            total: 2,
            has_next_page: false,
          },
        },
      });
      return;
    }

    const nsMatch = /^\/restful\/v2\/domains\/([^/]+)\/nameservers$/.exec(url.pathname);
    if (request.method === "PUT" && nsMatch) {
      const domain = decodeURIComponent(nsMatch[1] ?? "");
      if (state.failWrite) {
        response.statusCode = 409;
        writeJson(response, {
          code: 409,
          message: "Conflict",
          error: { description: "Can not set nameserver to domain. Try again later." },
        });
        return;
      }
      const body = (parsedBody ?? {}) as { nameserver_list?: unknown };
      const list = Array.isArray(body.nameserver_list)
        ? body.nameserver_list.filter((item): item is string => typeof item === "string")
        : [];
      if (!state.mismatchReadback) state.nameservers.set(domain, list);
      writeJson(response, { code: 200, message: "Success" });
      return;
    }

    const detailMatch = /^\/restful\/v2\/domains\/([^/]+)$/.exec(url.pathname);
    if (request.method === "GET" && detailMatch) {
      const domain = decodeURIComponent(detailMatch[1] ?? "");
      if (!state.nameservers.has(domain) && domain !== "beta.com") {
        response.statusCode = 404;
        writeJson(response, { code: 404, message: "Not Found" });
        return;
      }
      if (state.mismatchReadback) {
        writeJson(response, {
          code: 200,
          message: "Success",
          data: {
            domain_info: {
              ...domainRecord(domain),
              glue_info: {
                glue_type: "name_servers",
                nameserver_list: [
                  { server_name: "stale1.example.net" },
                  { server_name: "stale2.example.net" },
                ],
              },
            },
          },
        });
        return;
      }
      writeJson(response, {
        code: 200,
        message: "Success",
        data: { domain_info: domainRecord(domain) },
      });
      return;
    }

    response.statusCode = 404;
    writeJson(response, { code: 404, message: "Not found" });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No test server address");
  process.env.DYNADOT_API_BASE = `http://127.0.0.1:${address.port}/restful/v2`;
  process.env.DYNADOT_DETAIL_DELAY_MS = "0";

  database = openDatabase(config.dbPath);
  app = await buildApp({ config, seed: false, staticRoot: null, database });
  const setup = await app.inject({
    method: "POST",
    url: "/api/v1/auth/setup",
    payload: { password: "test-password-123" },
  });
  expect(setup.statusCode).toBe(201);
  csrf = (setup.json() as { csrfToken: string }).csrfToken;
  const session = setup.cookies.find((item) => item.name === "dd_session");
  cookie = `dd_session=${session?.value ?? ""}`;
});

beforeEach(() => {
  state.challenge = false;
  state.failWrite = false;
  state.mismatchReadback = false;
  state.calls = [];
  state.nameservers.set("alpha.com", ["ns1.example.net", "ns2.example.net"]);
  state.nameservers.set("beta.com", ["ns3.example.net", "ns4.example.net"]);
});

afterAll(async () => {
  delete process.env.DYNADOT_API_BASE;
  delete process.env.DYNADOT_DETAIL_DELAY_MS;
  await app.close();
  closeDatabase(database);
  await new Promise<void>((resolve) => server.close(() => resolve()));
  rmSync(dir, { recursive: true, force: true });
});

function createAccount(label: string) {
  return createImportedLiveAccount(database, config, {
    provider: "dynadot",
    label,
    credentials: { apiKey: API_KEY, apiSecret: API_SECRET },
  });
}

async function syncAccount(accountId: string) {
  return app.inject({
    method: "POST",
    url: `/api/v1/accounts/${accountId}/sync`,
    headers: authHeaders(),
  });
}

async function waitForOperation(id: string): Promise<{
  status: string;
  items: Array<{
    status: string;
    errorCode: string | null;
    errorMessage: string | null;
    readback: { verified: boolean; nameservers: string[] } | null;
  }>;
}> {
  for (let attempt = 0; attempt < 300; attempt += 1) {
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/operations/${id}`,
      headers: { cookie },
    });
    const operation = response.json();
    if (operation.status !== "queued" && operation.status !== "running") {
      return operation;
    }
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
  throw new Error(`Operation ${id} did not finish.`);
}

describe("Dynadot account integration", () => {
  it("tests connection, refreshes only email/name and reports challenge without leaking secrets", async () => {
    const account = createAccount("Dynadot Connection");
    const tested = await app.inject({
      method: "POST",
      url: `/api/v1/accounts/${account.id}/test`,
      headers: authHeaders(),
      payload: {},
    });
    expect(tested.statusCode).toBe(200);
    expect(tested.json()).toMatchObject({ ok: true });
    expect(tested.json().message).toContain("Dynadot API v2 签名校验通过");
    expect(JSON.stringify(tested.json())).not.toContain(API_KEY);
    expect(JSON.stringify(tested.json())).not.toContain(API_SECRET);

    const accountInfoCalls = state.calls.filter(
      (call) => call.path === "/restful/v2/accounts/info",
    );
    expect(accountInfoCalls).toHaveLength(1);
    expect(accountInfoCalls[0]?.signatureValid).toBe(true);

    const accounts = await app.inject({
      method: "GET",
      url: "/api/v1/accounts",
      headers: { cookie },
    });
    const row = accounts.json().items.find((item: { id: string }) => item.id === account.id);
    expect(row).toMatchObject({
      status: "connected",
      profile: { email: "owner@example.com", name: "Domain Owner" },
    });
    const serialized = JSON.stringify(accounts.json());
    expect(serialized).not.toContain(API_KEY);
    expect(serialized).not.toContain(API_SECRET);
    expect(serialized).not.toContain("private street");
    expect(serialized).not.toContain("555-0100");
    expect(serialized).not.toContain("999.00");

    state.challenge = true;
    const blocked = await app.inject({
      method: "POST",
      url: `/api/v1/accounts/${account.id}/test`,
      headers: authHeaders(),
      payload: {},
    });
    expect(blocked.statusCode).toBe(200);
    expect(blocked.json().ok).toBe(false);
    expect(blocked.json().message).toContain("Cloudflare 挑战");
    expect(JSON.stringify(blocked.json())).not.toContain(API_SECRET);
  });

  it("syncs all-status domains from one list page and maps list/detail/stats/export", async () => {
    const account = createAccount("Dynadot Sync");
    const synced = await syncAccount(account.id);
    expect(synced.statusCode).toBe(200);
    expect(synced.json()).toMatchObject({
      provider: "dynadot",
      kind: "live",
      domainCount: 2,
      status: "connected",
    });
    expect(JSON.stringify(synced.json())).not.toContain(API_SECRET);

    const listCalls = state.calls.filter((call) => call.path === "/restful/v2/domains");
    expect(listCalls).toHaveLength(1);
    expect(listCalls[0]).toMatchObject({
      method: "GET",
      query: { page: "1", page_size: "100", status: "all" },
      signatureValid: true,
    });
    expect(state.calls.some((call) => /^\/restful\/v2\/domains\/[^/]+$/.test(call.path))).toBe(
      false,
    );

    const list = await app.inject({
      method: "GET",
      url: `/api/v1/domains?accountId=${account.id}&bucket=all&sort=name&order=asc`,
      headers: { cookie },
    });
    expect(list.statusCode).toBe(200);
    const items = list.json().items as Array<Record<string, unknown>>;
    expect(items).toHaveLength(2);
    const [alpha, beta] = items;
    expect(alpha).toMatchObject({
      name: "alpha.com",
      provider: "dynadot",
      statusRaw: "active",
      statusNorm: "active",
      autoRenew: true,
      locked: true,
      privacy: true,
      nameservers: [
        { host: "ns1.example.net", provider: "dynadot" },
        { host: "ns2.example.net", provider: "dynadot" },
      ],
    });
    expect(alpha?.expiresAt).toContain(futureDate(365));
    expect(beta).toMatchObject({
      name: "beta.com",
      statusNorm: "expiring",
      autoRenew: false,
      locked: false,
      privacy: false,
    });
    expect(beta?.expiresAt).toContain(futureDate(10));

    const detail = await app.inject({
      method: "GET",
      url: `/api/v1/domains/${alpha?.id as string}`,
      headers: { cookie },
    });
    expect(detail.statusCode).toBe(200);
    const detailBody = detail.json();
    expect(detailBody.flags).toMatchObject({
      registrationDate: `${futureDate(0)}T00:00:00.000Z`,
      autoRenewRaw: "auto",
      autoRenewKnown: true,
      nameserversKnown: true,
      detailMissing: false,
    });
    const serializedDetail = JSON.stringify(detailBody);
    expect(serializedDetail).not.toContain("private note only");
    expect(serializedDetail).not.toContain("private folder");
    expect(serializedDetail).not.toContain("424242");
    expect(serializedDetail).not.toContain(API_KEY);
    expect(serializedDetail).not.toContain(API_SECRET);

    const stats = await app.inject({
      method: "GET",
      url: `/api/v1/stats/summary?accountId=${account.id}&bucket=all`,
      headers: { cookie },
    });
    expect(stats.statusCode).toBe(200);
    expect(stats.json()).toMatchObject({
      total: 2,
      autoRenewOff: 1,
      lockOff: 1,
      privacyOff: 1,
    });

    const csv = await app.inject({
      method: "GET",
      url: `/api/v1/export/domains.csv?accountId=${account.id}&bucket=all&sort=name&order=asc`,
      headers: { cookie },
    });
    expect(csv.statusCode).toBe(200);
    const lines = csv.body
      .replace(/^\uFEFF/, "")
      .trimEnd()
      .split("\n");
    const header = lines[0]?.split(",") ?? [];
    const alphaRow = lines[1]?.split(",") ?? [];
    const betaRow = lines[2]?.split(",") ?? [];
    const cell = (row: string[], name: string) => row[header.indexOf(name)] ?? "";
    expect(cell(alphaRow, "provider")).toBe("dynadot");
    expect(cell(alphaRow, "auto_renew")).toBe("true");
    expect(cell(alphaRow, "locked")).toBe("true");
    expect(cell(alphaRow, "privacy")).toBe("true");
    expect(cell(alphaRow, "registration_date")).toBe(futureDate(0));
    expect(cell(alphaRow, "renewal_at")).toBe("");
    expect(cell(alphaRow, "nameservers")).toBe("ns1.example.net; ns2.example.net");
    expect(cell(alphaRow, "ns_provider")).toBe("dynadot");
    expect(cell(alphaRow, "is_premium")).toBe("");
    expect(cell(betaRow, "auto_renew")).toBe("false");
    expect(cell(betaRow, "locked")).toBe("false");
    expect(cell(betaRow, "privacy")).toBe("false");
    expect(csv.body).not.toContain(API_SECRET);
  });

  it("previews, applies and verifies nameserver updates, and records mismatch as unknown", async () => {
    const account = createAccount("Dynadot NS");
    expect((await syncAccount(account.id)).statusCode).toBe(200);
    const list = await app.inject({
      method: "GET",
      url: `/api/v1/domains?accountId=${account.id}&bucket=all&sort=name&order=asc`,
      headers: { cookie },
    });
    const alphaId = (list.json().items as Array<{ id: string; name: string }>).find(
      (item) => item.name === "alpha.com",
    )?.id as string;

    const preview = await app.inject({
      method: "POST",
      url: "/api/v1/nameservers/preview",
      headers: authHeaders(),
      payload: {
        domainIds: [alphaId],
        targetNameservers: ["ns5.example.net", "ns6.example.net"],
      },
    });
    expect(preview.statusCode).toBe(201);
    const previewBody = preview.json();
    expect(previewBody.items[0]).toMatchObject({
      eligible: true,
      currentNameservers: ["ns1.example.net", "ns2.example.net"],
      changes: { added: 2, removed: 2, unchanged: 0 },
    });

    const applied = await app.inject({
      method: "POST",
      url: "/api/v1/nameservers/apply",
      headers: { ...authHeaders(), "idempotency-key": "dynadot-apply-1" },
      payload: {
        previewId: previewBody.id,
        confirmed: true,
        acknowledgedRiskCodes: ["DNSSEC_STATUS_UNKNOWN"],
      },
    });
    expect(applied.statusCode).toBe(202);
    const operation = await waitForOperation(applied.json().operationId as string);
    expect(operation.items[0]).toMatchObject({
      status: "succeeded",
      errorCode: null,
      readback: {
        verified: true,
        nameservers: ["ns5.example.net", "ns6.example.net"],
      },
    });
    const putCall = state.calls.find((call) => call.method === "PUT");
    expect(putCall).toMatchObject({
      path: "/restful/v2/domains/alpha.com/nameservers",
      signatureValid: true,
      body: { nameserver_list: ["ns5.example.net", "ns6.example.net"] },
    });
    const detail = await app.inject({
      method: "GET",
      url: `/api/v1/domains/${alphaId}`,
      headers: { cookie },
    });
    expect(detail.json().nameservers).toEqual([
      { host: "ns5.example.net", provider: "dynadot" },
      { host: "ns6.example.net", provider: "dynadot" },
    ]);

    state.mismatchReadback = true;
    const mismatchPreview = await app.inject({
      method: "POST",
      url: "/api/v1/nameservers/preview",
      headers: authHeaders(),
      payload: {
        domainIds: [alphaId],
        targetNameservers: ["ns7.example.net", "ns8.example.net"],
      },
    });
    expect(mismatchPreview.statusCode).toBe(201);
    const mismatchApplied = await app.inject({
      method: "POST",
      url: "/api/v1/nameservers/apply",
      headers: { ...authHeaders(), "idempotency-key": "dynadot-apply-mismatch" },
      payload: {
        previewId: mismatchPreview.json().id,
        confirmed: true,
        acknowledgedRiskCodes: ["DNSSEC_STATUS_UNKNOWN"],
      },
    });
    expect(mismatchApplied.statusCode).toBe(202);
    const mismatchOperation = await waitForOperation(mismatchApplied.json().operationId as string);
    expect(mismatchOperation.items[0]).toMatchObject({
      status: "unknown",
      errorCode: "READBACK_UNVERIFIED",
      readback: {
        verified: false,
        nameservers: ["stale1.example.net", "stale2.example.net"],
      },
    });
  });

  it("reports challenge sync failures as non-auth errors and recovers", async () => {
    const account = createAccount("Dynadot Challenge");
    state.challenge = true;
    const failed = await syncAccount(account.id);
    state.challenge = false;
    expect(failed.statusCode).toBe(502);

    const accounts = await app.inject({
      method: "GET",
      url: "/api/v1/accounts",
      headers: { cookie },
    });
    const row = accounts.json().items.find((item: { id: string }) => item.id === account.id);
    expect(row).toMatchObject({
      status: "error",
      lastErrorCode: "PROVIDER_EGRESS_BLOCKED",
    });
    expect(row.lastErrorMessage).toContain("Cloudflare");
    expect(JSON.stringify(row)).not.toContain(API_SECRET);

    const recovered = await syncAccount(account.id);
    expect(recovered.statusCode).toBe(200);
    expect(recovered.json()).toMatchObject({ status: "connected", domainCount: 2 });
  });
});
