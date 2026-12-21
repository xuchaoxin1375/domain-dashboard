import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createImportedLiveAccount } from "../src/accounts/live.js";
import { buildApp } from "../src/app.js";
import type { AppConfig } from "../src/config.js";
import { type AppDatabase, closeDatabase, openDatabase } from "../src/db/client.js";

const dir = mkdtempSync(path.join(tmpdir(), "domain-dashboard-wix-api-"));
const config: AppConfig = {
  host: "127.0.0.1",
  port: 0,
  portAuto: true,
  dataDir: dir,
  dbPath: path.join(dir, "test.sqlite"),
  sessionSecret: "test-session-secret-test-session-secret",
  masterKey: Buffer.alloc(32, 9),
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
let database: AppDatabase;
let server: Server;
let cookie = "";
let csrf = "";
let accountId = "";
let domainId = "";
let lastPatchBody: unknown = null;

function authHeaders() {
  return { cookie, "x-csrf-token": csrf };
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
      icannVerification: { status: "PENDING" },
      addons: {
        privacy: { enabled: true },
        dnssec: { enabled: false },
        insurance: { enabled: false, activated: false },
      },
      registrantContact: { email: "secret@example.com" },
      adminContact: { email: "admin@example.com" },
      tldData: { tldType: "CA", caOptions: { legalType: { value: "CCT" } } },
      subscriptionId: "sub-secret-guid",
      ...overrides,
    },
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
    response.setHeader("content-type", "application/json");
    const prefix = "/domains/v1/registered-domains/";
    if (!url.pathname.startsWith(prefix)) {
      response.statusCode = 404;
      response.end("");
      return;
    }
    const domain = decodeURIComponent(url.pathname.slice(prefix.length));
    if (request.method === "GET") {
      if (domain === "example.com") {
        response.end(JSON.stringify(domainBody("example.com")));
        return;
      }
      response.statusCode = 404;
      response.end(
        JSON.stringify({
          message: "not found",
          details: { applicationError: { code: "DOMAINS_NOT_FOUND", description: "not found" } },
        }),
      );
      return;
    }
    if (request.method === "PATCH") {
      lastPatchBody = JSON.parse(rawBody);
      const body = lastPatchBody as { registeredDomain?: { nameServers?: string[] } };
      response.end(
        JSON.stringify(
          domainBody(domain, { nameServers: body.registeredDomain?.nameServers ?? [] }),
        ),
      );
      return;
    }
    response.statusCode = 405;
    response.end("");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No test server address");
  process.env.WIX_API_BASE = `http://127.0.0.1:${address.port}`;
  process.env.WIX_DETAIL_DELAY_MS = "0";

  mkdirSync(config.accountsDirectory, { recursive: true });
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

afterAll(async () => {
  delete process.env.WIX_API_BASE;
  delete process.env.WIX_DETAIL_DELAY_MS;
  await app.close();
  closeDatabase(database);
  await new Promise<void>((resolve) => server.close(() => resolve()));
  rmSync(dir, { recursive: true, force: true });
});

describe("Wix account integration", () => {
  it("tests stored Wix inventory through the existing account test endpoint", async () => {
    const missingDomains = createImportedLiveAccount(database, config, {
      provider: "wix",
      label: "Wix Empty",
      credentials: { apiKey: "wix-secret-key", apiSecret: "", accountId: "wix-account" },
      domainInventory: [],
    });
    const blocked = await app.inject({
      method: "POST",
      url: `/api/v1/accounts/${missingDomains.id}/test`,
      headers: authHeaders(),
      payload: {},
    });
    expect(blocked.statusCode).toBe(200);
    expect(blocked.json().ok).toBe(false);
    expect(blocked.json().message).toContain("至少填写一个域名");

    const account = createImportedLiveAccount(database, config, {
      provider: "wix",
      label: "Wix Probe",
      credentials: { apiKey: "wix-secret-key", apiSecret: "", accountId: "wix-account" },
      domainInventory: ["example.com"],
    });
    const ok = await app.inject({
      method: "POST",
      url: `/api/v1/accounts/${account.id}/test`,
      headers: authHeaders(),
      payload: {},
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toMatchObject({ ok: true });
    expect(ok.json().message).toContain("example.com");
    expect(JSON.stringify(ok.json())).not.toContain("wix-secret-key");
  });

  it("syncs an imported Wix account, maps fields and strips contacts", async () => {
    const created = createImportedLiveAccount(database, config, {
      provider: "wix",
      label: "Wix Demo",
      credentials: { apiKey: "wix-secret-key", apiSecret: "", accountId: "wix-account" },
      domainInventory: ["example.com"],
    });
    accountId = created.id;
    const synced = await app.inject({
      method: "POST",
      url: `/api/v1/accounts/${accountId}/sync`,
      headers: authHeaders(),
    });
    expect(synced.statusCode).toBe(200);
    const account = synced.json();
    expect(account).toMatchObject({
      provider: "wix",
      kind: "live",
      domainCount: 1,
      domainInventory: ["example.com"],
      status: "connected",
    });

    const list = await app.inject({
      method: "GET",
      url: "/api/v1/accounts",
      headers: { cookie },
    });
    expect(list.json().items[0].domainInventory).toEqual(["example.com"]);

    const domains = await app.inject({
      method: "GET",
      url: `/api/v1/domains?accountId=${accountId}`,
      headers: { cookie },
    });
    expect(domains.statusCode).toBe(200);
    const item = domains.json().items[0];
    domainId = item.id;
    expect(item).toMatchObject({
      name: "example.com",
      provider: "wix",
      statusRaw: "PENDING",
      statusNorm: "pending_verification",
      expiresAt: null,
      renewalAt: null,
      autoRenew: false,
      locked: false,
      privacy: true,
    });

    const detail = await app.inject({
      method: "GET",
      url: `/api/v1/domains/${domainId}`,
      headers: { cookie },
    });
    expect(detail.statusCode).toBe(200);
    const detailBody = detail.json();
    expect(detailBody.flags).toMatchObject({
      icannVerificationStatus: "PENDING",
      registrationDate: "2026-12-15T10:20:30.000Z",
      privacyEnabled: true,
      dnssecEnabled: false,
      detailMissing: false,
    });
    const serializedDetail = JSON.stringify(detailBody);
    expect(serializedDetail).not.toContain("secret@example.com");
    expect(serializedDetail).not.toContain("admin@example.com");
    expect(serializedDetail).not.toContain("sub-secret-guid");
    expect(serializedDetail).not.toContain("caOptions");

    const stats = await app.inject({
      method: "GET",
      url: "/api/v1/stats/summary",
      headers: { cookie },
    });
    expect(stats.statusCode).toBe(200);
    expect(stats.json()).toMatchObject({ total: 1, autoRenewOff: 0, lockOff: 0 });

    const csv = await app.inject({
      method: "GET",
      url: `/api/v1/export/domains.csv?accountId=${accountId}`,
      headers: { cookie },
    });
    expect(csv.statusCode).toBe(200);
    const lines = csv.body
      .replace(/^\uFEFF/, "")
      .trimEnd()
      .split("\n");
    const header = lines[0]?.split(",") ?? [];
    const row = lines[1]?.split(",") ?? [];
    const value = (name: string) => row[header.indexOf(name)] ?? "";
    expect(value("auto_renew")).toBe("");
    expect(value("locked")).toBe("");
    expect(value("verification_status")).toBe("PENDING");
    expect(value("registration_date")).toBe("2026-12-15");
    expect(value("ns_provider")).toBe("wix");
    expect(csv.body).not.toContain("secret@example.com");
  });

  it("updates inventory through CSV row editing and applying, then syncs", async () => {
    writeFileSync(
      path.join(config.accountsDirectory, "wix.csv"),
      "label,account,api_key,account_id,domains\nWix Demo,account,wix-secret-key,wix-account,example.com\n",
      "utf8",
    );
    const list = await app.inject({
      method: "GET",
      url: "/api/v1/import/accounts",
      headers: { cookie },
    });
    expect(list.statusCode).toBe(200);
    const file = (
      list.json() as {
        files: Array<{ name: string; fileHash: string; rows: Array<{ action: string }> }>;
      }
    ).files.find((item) => item.name === "wix.csv");
    if (!file) throw new Error("wix.csv missing");
    expect(file.rows[0]?.action).toBe("unchanged");

    const invalid = await app.inject({
      method: "PATCH",
      url: "/api/v1/import/accounts/rows",
      headers: authHeaders(),
      payload: {
        file: "wix.csv",
        fileHash: file.fileHash,
        row: 1,
        values: ["Wix Demo", "account", "", "wix-account", "not a domain"],
      },
    });
    expect(invalid.statusCode).toBe(422);
    expect(invalid.json().error.code).toBe("VALIDATION_ERROR");

    const empty = await app.inject({
      method: "PATCH",
      url: "/api/v1/import/accounts/rows",
      headers: authHeaders(),
      payload: {
        file: "wix.csv",
        fileHash: file.fileHash,
        row: 1,
        values: ["Wix Demo", "account", "", "wix-account", ""],
      },
    });
    expect(empty.statusCode).toBe(422);

    const updated = await app.inject({
      method: "PATCH",
      url: "/api/v1/import/accounts/rows",
      headers: authHeaders(),
      payload: {
        file: "wix.csv",
        fileHash: file.fileHash,
        row: 1,
        values: ["Wix Demo", "account", "", "wix-account", "example.com;second.com"],
      },
    });
    expect(updated.statusCode).toBe(200);
    const updatedList = updated.json() as {
      files: Array<{ name: string; fileHash: string; rows: Array<{ action: string }> }>;
    };
    const updatedFile = updatedList.files.find((item) => item.name === "wix.csv");
    if (!updatedFile) throw new Error("updated wix.csv missing");
    expect(updatedFile.rows[0]?.action).toBe("update");

    const applied = await app.inject({
      method: "POST",
      url: "/api/v1/import/accounts/apply",
      headers: authHeaders(),
      payload: { file: "wix.csv", fileHash: updatedFile.fileHash, row: 1 },
    });
    expect(applied.statusCode).toBe(200);
    expect(applied.json()).toMatchObject({
      action: "updated",
      account: { domainInventory: ["example.com", "second.com"] },
    });

    const synced = await app.inject({
      method: "POST",
      url: `/api/v1/accounts/${accountId}/sync`,
      headers: authHeaders(),
    });
    expect(synced.statusCode).toBe(200);
    expect(synced.json()).toMatchObject({ domainCount: 2 });

    const domains = await app.inject({
      method: "GET",
      url: `/api/v1/domains?accountId=${accountId}`,
      headers: { cookie },
    });
    const second = domains
      .json()
      .items.find((item: { name: string }) => item.name === "second.com");
    expect(second).toMatchObject({ statusNorm: "unknown", syncError: expect.any(String) });
    expect(second.detailSyncedAt).toBeNull();
  });

  it("marks Wix domains ineligible for non-2 nameserver previews and rejects apply", async () => {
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
    const body = preview.json();
    expect(body.items[0]).toMatchObject({
      eligible: false,
      riskCodes: expect.arrayContaining(["PROVIDER_NAMESERVER_LIMIT"]),
    });
    expect(body.summary.ineligible).toBe(1);
    expect(
      body.risks.some((risk: { code: string }) => risk.code === "PROVIDER_NAMESERVER_LIMIT"),
    ).toBe(true);

    const applied = await app.inject({
      method: "POST",
      url: "/api/v1/nameservers/apply",
      headers: { ...authHeaders(), "idempotency-key": "wix-ineligible-1" },
      payload: { previewId: body.id, confirmed: true },
    });
    expect(applied.statusCode).toBe(409);
    expect(applied.json().error.code).toBe("INELIGIBLE_DOMAIN");

    const validPreview = await app.inject({
      method: "POST",
      url: "/api/v1/nameservers/preview",
      headers: authHeaders(),
      payload: {
        domainIds: [domainId],
        targetNameservers: ["ns1.example.net", "ns2.example.net"],
      },
    });
    expect(validPreview.json().items[0].eligible).toBe(true);
    expect(lastPatchBody).toBeNull();
  });
});
