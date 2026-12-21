import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type IncomingMessage, type Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import type { AppConfig } from "../src/config.js";

const dir = mkdtempSync(path.join(tmpdir(), "domain-dashboard-ultahost-api-"));
const config: AppConfig = {
  host: "127.0.0.1",
  port: 0,
  portAuto: true,
  dataDir: dir,
  dbPath: path.join(dir, "test.sqlite"),
  sessionSecret: "test-session-secret-test-session-secret",
  masterKey: Buffer.alloc(32, 11),
  staticRoot: "",
  logger: false,
  authMode: "password",
  lanAccess: false,
  appShell: "browser",
  lifecycleControl: "off",
  mockEnabled: false,
  accountsDirectory: path.join(dir, "accounts"),
};

let app: FastifyInstance;
let server: Server;
let cookie = "";
let csrf = "";
let accountId = "";
let lastWriteBody: unknown = null;
let challenge = false;
let apiKeyHeader = "";

function authHeaders() {
  return { cookie, "x-csrf-token": csrf };
}

function futureDate(days: number): string {
  const date = new Date(Date.now() + days * 86_400_000);
  return date.toISOString().slice(0, 10);
}

const expiryActive = futureDate(365);
const expiryExpiring = futureDate(10);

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
    apiKeyHeader = String(request.headers["x-api-key"] ?? "");
    if (challenge) {
      response.statusCode = 403;
      response.setHeader("content-type", "text/html; charset=UTF-8");
      response.setHeader("cf-mitigated", "challenge");
      response.end("<!DOCTYPE html><html><head><title>Just a moment...</title></head></html>");
      return;
    }
    response.setHeader("content-type", "application/json");
    const action =
      request.method === "POST"
        ? String((JSON.parse(rawBody || "{}") as { action?: string }).action ?? "")
        : (url.searchParams.get("action") ?? "");
    if (action === "get_domains") {
      const offset = Number(url.searchParams.get("offset") ?? "0");
      const limit = Number(url.searchParams.get("limit") ?? "100");
      if (offset === 0 && limit === 1) {
        response.end(
          JSON.stringify({
            status: 200,
            message: "Domains retrieved successfully",
            meta: { total_records: 2, limit: 1, current_offset: 0, has_more: true, next_offset: 1 },
            data: [
              {
                id: 102,
                domain: "beta.com",
                registrationdate: futureDate(0),
                nextduedate: expiryExpiring,
                status: "Active",
                registrar: "gransy",
              },
            ],
          }),
        );
        return;
      }
      if (offset === 0) {
        response.end(
          JSON.stringify({
            status: 200,
            message: "Domains retrieved successfully",
            meta: {
              total_records: 2,
              limit: 100,
              current_offset: 0,
              has_more: true,
              next_offset: 1,
              total_pages: 2,
            },
            data: [
              {
                id: 101,
                domain: "alpha.com",
                registrationdate: futureDate(0),
                nextduedate: expiryActive,
                status: "Active",
                registrar: "gransy",
              },
            ],
          }),
        );
        return;
      }
      if (offset === 1) {
        response.end(
          JSON.stringify({
            status: 200,
            message: "Domains retrieved successfully",
            meta: {
              total_records: 2,
              limit: 100,
              current_offset: 1,
              has_more: false,
              next_offset: null,
              total_pages: 2,
            },
            data: [
              {
                id: 102,
                domain: "beta.com",
                registrationdate: futureDate(0),
                nextduedate: expiryExpiring,
                status: "Active",
                registrar: "gransy",
              },
            ],
          }),
        );
        return;
      }
      response.end(
        JSON.stringify({ status: 200, message: "OK", meta: { total_records: 2 }, data: [] }),
      );
      return;
    }
    if (action === "get_domain") {
      const id = Number(url.searchParams.get("domainid") ?? "0");
      const isBeta = id === 102;
      const domain = isBeta ? "beta.com" : "alpha.com";
      response.end(
        JSON.stringify({
          status: 200,
          message: "Domain retrieved successfully",
          data: {
            id,
            userid: 305767,
            orderid: 365485,
            type: "Register",
            domain,
            firstpaymentamount: "11.99",
            recurringamount: "16.99",
            registrationperiod: 1,
            registrationdate: futureDate(0),
            expirydate: isBeta ? expiryExpiring : expiryActive,
            nextduedate: isBeta ? expiryExpiring : expiryActive,
            nextinvoicedate: isBeta ? expiryExpiring : expiryActive,
            status: "Active",
            registrar: "gransy",
            subscriptionid: "sub-secret-guid",
            promoid: 0,
            additionalnotes: "private note only",
            paymentmethod: "banktransfer",
            dnsmanagement: 0,
            emailforwarding: 0,
            idprotection: isBeta ? 0 : 1,
            is_premium: isBeta ? 0 : 1,
            donotrenew: isBeta ? 1 : 0,
            reminders: "secret reminder",
            synced: 0,
            created_at: "0000-00-00 00:00:00",
            updated_at: "0000-00-00 00:00:00",
          },
        }),
      );
      return;
    }
    if (request.method === "POST" && action === "update_nameservers") {
      lastWriteBody = JSON.parse(rawBody || "{}");
      const body = lastWriteBody as Record<string, unknown>;
      const echo: Record<string, unknown> = { domainid: body.domainid };
      for (let index = 1; index <= 5; index += 1) {
        if (body[`ns${index}`] !== undefined) echo[`ns${index}`] = body[`ns${index}`];
      }
      response.end(
        JSON.stringify({
          status: 200,
          message: "Nameservers updated successfully at the registrar.",
          data: echo,
        }),
      );
      return;
    }
    response.statusCode = 404;
    response.end(JSON.stringify({ status: 404, message: "Not found" }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No test server address");
  process.env.ULTAHOST_API_BASE = `http://127.0.0.1:${address.port}`;
  process.env.ULTAHOST_DETAIL_DELAY_MS = "0";
  delete process.env.ULTAHOST_PROXY;
  delete process.env.HTTPS_PROXY;
  delete process.env.HTTP_PROXY;

  app = await buildApp({ config, seed: false, staticRoot: null });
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

afterAll(async () => {
  delete process.env.ULTAHOST_API_BASE;
  delete process.env.ULTAHOST_DETAIL_DELAY_MS;
  await app.close();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  rmSync(dir, { recursive: true, force: true });
});

async function waitForOperation(id: string): Promise<{
  status: string;
  summary: { succeeded: number; failed: number; unknown: number; total: number };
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
    if (["succeeded", "partial", "failed", "interrupted"].includes(operation.status)) {
      return operation;
    }
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
  throw new Error(`Operation ${id} did not finish.`);
}

describe("Ultahost account integration", () => {
  it("requires an API Key and reports challenge/proxy failures on connection test", async () => {
    const missing = await app.inject({
      method: "POST",
      url: "/api/v1/accounts/test-connection",
      headers: authHeaders(),
      payload: { provider: "ultahost" },
    });
    expect(missing.statusCode).toBe(200);
    expect(missing.json().ok).toBe(false);
    expect(missing.json().message).toContain("API Key");

    const ok = await app.inject({
      method: "POST",
      url: "/api/v1/accounts/test-connection",
      headers: authHeaders(),
      payload: {
        provider: "ultahost",
        credentials: { apiKey: "sk_live_secret", apiSecret: "" },
      },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toMatchObject({ ok: true });
    expect(ok.json().message).toContain("2 个域名");
    expect(JSON.stringify(ok.json())).not.toContain("sk_live_secret");
    expect(apiKeyHeader).toBe("sk_live_secret");

    challenge = true;
    const blocked = await app.inject({
      method: "POST",
      url: "/api/v1/accounts/test-connection",
      headers: authHeaders(),
      payload: {
        provider: "ultahost",
        credentials: { apiKey: "sk_live_secret", apiSecret: "" },
      },
    });
    challenge = false;
    expect(blocked.statusCode).toBe(200);
    expect(blocked.json().ok).toBe(false);
    expect(blocked.json().message).toContain("Cloudflare 挑战");
    expect(blocked.json().message).toContain("ULTAHOST_PROXY");
    expect(JSON.stringify(blocked.json())).not.toContain("sk_live_secret");
  });

  it("creates an account, syncs domains, maps fields and strips private data", async () => {
    const created = await app.inject({
      method: "POST",
      url: "/api/v1/accounts",
      headers: authHeaders(),
      payload: {
        provider: "ultahost",
        label: "Ultahost Demo",
        mode: "read_write",
        credentials: { apiKey: "sk_live_secret", apiSecret: "" },
      },
    });
    expect(created.statusCode).toBe(201);
    const account = created.json();
    accountId = account.id;
    expect(account).toMatchObject({
      provider: "ultahost",
      kind: "live",
      domainCount: 2,
      status: "connected",
      mode: "read_write",
    });
    expect(JSON.stringify(account)).not.toContain("sk_live_secret");

    const list = await app.inject({
      method: "GET",
      url: `/api/v1/domains?accountId=${accountId}&bucket=all&sort=name&order=asc`,
      headers: { cookie },
    });
    expect(list.statusCode).toBe(200);
    const items = list.json().items as Array<Record<string, unknown>>;
    expect(items).toHaveLength(2);
    const alpha = items[0];
    const beta = items[1];
    expect(alpha).toMatchObject({
      name: "alpha.com",
      provider: "ultahost",
      statusRaw: "Active",
      statusNorm: "active",
      autoRenew: true,
      locked: false,
      privacy: true,
      nameservers: [],
    });
    expect(alpha?.expiresAt).toContain(expiryActive);
    expect(beta).toMatchObject({
      name: "beta.com",
      statusNorm: "expiring",
      autoRenew: false,
      locked: false,
      privacy: false,
      nameservers: [],
    });
    expect(beta?.expiresAt).toContain(expiryExpiring);

    const detailDomainId = beta?.id as string;
    const detail = await app.inject({
      method: "GET",
      url: `/api/v1/domains/${detailDomainId}`,
      headers: { cookie },
    });
    expect(detail.statusCode).toBe(200);
    const detailBody = detail.json();
    expect(detailBody.flags).toMatchObject({
      ultahostDomainId: 102,
      detailMissing: false,
      nameserversKnown: false,
      lockKnown: false,
      autoRenewRaw: 1,
      idProtection: 0,
      isPremium: 0,
    });
    const serializedDetail = JSON.stringify(detailBody);
    expect(serializedDetail).not.toContain("sub-secret-guid");
    expect(serializedDetail).not.toContain("private note only");
    expect(serializedDetail).not.toContain("secret reminder");
    expect(serializedDetail).not.toContain("banktransfer");
    expect(serializedDetail).not.toContain("305767");
    expect(serializedDetail).not.toContain("365485");
    expect(serializedDetail).not.toContain("sk_live_secret");

    const stats = await app.inject({
      method: "GET",
      url: `/api/v1/stats/summary?accountId=${accountId}&bucket=all`,
      headers: { cookie },
    });
    expect(stats.statusCode).toBe(200);
    expect(stats.json()).toMatchObject({
      total: 2,
      autoRenewOff: 1,
      lockOff: 0,
      privacyOff: 1,
    });

    const csv = await app.inject({
      method: "GET",
      url: `/api/v1/export/domains.csv?accountId=${accountId}&bucket=all&sort=name&order=asc`,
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
    expect(cell(alphaRow, "provider")).toBe("ultahost");
    expect(cell(alphaRow, "auto_renew")).toBe("true");
    expect(cell(alphaRow, "locked")).toBe("");
    expect(cell(alphaRow, "privacy")).toBe("true");
    expect(cell(alphaRow, "registration_date")).toBe(futureDate(0));
    expect(cell(alphaRow, "is_premium")).toBe("true");
    expect(cell(alphaRow, "ns_provider")).toBe("");
    expect(cell(betaRow, "auto_renew")).toBe("false");
    expect(cell(betaRow, "locked")).toBe("");
    expect(cell(betaRow, "is_premium")).toBe("false");
    expect(csv.body).not.toContain("sk_live_secret");
  });

  it("blocks >5 nameservers and marks accepted writes as unknown without readback", async () => {
    const domains = await app.inject({
      method: "GET",
      url: `/api/v1/domains?accountId=${accountId}&bucket=all&sort=name&order=asc`,
      headers: { cookie },
    });
    const domainId = domains.json().items[0].id as string;

    const tooMany = await app.inject({
      method: "POST",
      url: "/api/v1/nameservers/preview",
      headers: authHeaders(),
      payload: {
        domainIds: [domainId],
        targetNameservers: [
          "ns1.example.net",
          "ns2.example.net",
          "ns3.example.net",
          "ns4.example.net",
          "ns5.example.net",
          "ns6.example.net",
        ],
      },
    });
    expect(tooMany.statusCode).toBe(201);
    const tooManyBody = tooMany.json();
    expect(tooManyBody.items[0]).toMatchObject({
      eligible: false,
      riskCodes: expect.arrayContaining(["PROVIDER_NAMESERVER_LIMIT"]),
    });
    expect(
      tooManyBody.risks.some((risk: { code: string }) => risk.code === "PROVIDER_NAMESERVER_LIMIT"),
    ).toBe(true);
    const rejected = await app.inject({
      method: "POST",
      url: "/api/v1/nameservers/apply",
      headers: { ...authHeaders(), "idempotency-key": "ultahost-ineligible-1" },
      payload: { previewId: tooManyBody.id, confirmed: true },
    });
    expect(rejected.statusCode).toBe(409);
    expect(rejected.json().error.code).toBe("INELIGIBLE_DOMAIN");

    const preview = await app.inject({
      method: "POST",
      url: "/api/v1/nameservers/preview",
      headers: authHeaders(),
      payload: {
        domainIds: [domainId],
        targetNameservers: ["ns1.example.net", "ns2.example.net", "ns3.example.net"],
      },
    });
    expect(preview.statusCode).toBe(201);
    const previewBody = preview.json();
    expect(previewBody.items[0]).toMatchObject({
      eligible: true,
      currentNameservers: [],
      changes: { added: 3, removed: 0, unchanged: 0 },
      riskCodes: expect.arrayContaining(["CURRENT_NAMESERVERS_UNKNOWN"]),
    });
    expect(
      previewBody.risks.some(
        (risk: { code: string }) => risk.code === "CURRENT_NAMESERVERS_UNKNOWN",
      ),
    ).toBe(true);

    const applied = await app.inject({
      method: "POST",
      url: "/api/v1/nameservers/apply",
      headers: { ...authHeaders(), "idempotency-key": "ultahost-apply-1" },
      payload: {
        previewId: previewBody.id,
        confirmed: true,
        acknowledgedRiskCodes: ["DNSSEC_STATUS_UNKNOWN"],
      },
    });
    expect(applied.statusCode).toBe(202);
    const operation = await waitForOperation(applied.json().operationId as string);
    expect(operation.items[0]).toMatchObject({
      status: "unknown",
      errorCode: "READBACK_UNVERIFIED",
      errorMessage:
        "Ultahost API 已接受名称服务器更新请求（响应回显与目标一致），但无回读接口；是否生效需到 Ultahost 控制台核对。",
      readback: { verified: false, nameservers: [] },
    });
    expect(operation.summary).toMatchObject({ succeeded: 0, failed: 0, unknown: 1, total: 1 });
    expect(operation.status).not.toBe("succeeded");
    expect(lastWriteBody).toEqual({
      action: "update_nameservers",
      domainid: 101,
      ns1: "ns1.example.net",
      ns2: "ns2.example.net",
      ns3: "ns3.example.net",
    });

    const after = await app.inject({
      method: "GET",
      url: `/api/v1/domains/${domainId}`,
      headers: { cookie },
    });
    expect(after.json().nameservers).toEqual([]);
    expect(JSON.stringify(after.json())).not.toContain("sk_live_secret");
  });

  it("reports Cloudflare challenge sync failures as non-auth errors and recovers", async () => {
    challenge = true;
    const failed = await app.inject({
      method: "POST",
      url: `/api/v1/accounts/${accountId}/sync`,
      headers: authHeaders(),
    });
    challenge = false;
    expect(failed.statusCode).toBe(502);
    const accounts = await app.inject({
      method: "GET",
      url: "/api/v1/accounts",
      headers: { cookie },
    });
    const account = accounts.json().items.find((item: { id: string }) => item.id === accountId);
    expect(account).toMatchObject({
      status: "error",
      lastErrorCode: "PROVIDER_EGRESS_BLOCKED",
    });
    expect(account.lastErrorMessage).toContain("ULTAHOST_PROXY");
    expect(JSON.stringify(account)).not.toContain("sk_live_secret");

    const recovered = await app.inject({
      method: "POST",
      url: `/api/v1/accounts/${accountId}/sync`,
      headers: authHeaders(),
    });
    expect(recovered.statusCode).toBe(200);
    expect(recovered.json()).toMatchObject({ status: "connected", domainCount: 2 });
  });

  it("blocks read-only accounts from nameserver changes", async () => {
    const patched = await app.inject({
      method: "PATCH",
      url: `/api/v1/accounts/${accountId}`,
      headers: authHeaders(),
      payload: { mode: "read_only" },
    });
    expect(patched.statusCode).toBe(200);
    const domains = await app.inject({
      method: "GET",
      url: `/api/v1/domains?accountId=${accountId}&bucket=all&sort=name&order=asc`,
      headers: { cookie },
    });
    const domainId = domains.json().items[0].id as string;
    const preview = await app.inject({
      method: "POST",
      url: "/api/v1/nameservers/preview",
      headers: authHeaders(),
      payload: {
        domainIds: [domainId],
        targetNameservers: ["ns1.example.net", "ns2.example.net"],
      },
    });
    expect(preview.statusCode).toBe(201);
    expect(preview.json().items[0]).toMatchObject({
      eligible: false,
      riskCodes: expect.arrayContaining(["READ_ONLY_ACCOUNT"]),
    });
    const apply = await app.inject({
      method: "POST",
      url: "/api/v1/nameservers/apply",
      headers: { ...authHeaders(), "idempotency-key": "ultahost-readonly-1" },
      payload: { previewId: preview.json().id, confirmed: true },
    });
    expect(apply.statusCode).toBe(409);
  });
});
