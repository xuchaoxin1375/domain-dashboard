import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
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
let forbidRegisteredDomainGet = false;

function authHeaders() {
  return { cookie, "x-csrf-token": csrf };
}

function premiumAsset(
  domain: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  const { domainsData, ...rest } = overrides;
  return {
    id: `asset-${domain}`,
    status: "ACTIVE",
    renewalType: "AUTO_RENEW_ON",
    billingCycle: { cycleType: "RECURRING", cycleDuration: { unit: "YEAR", count: 1 } },
    createdDate: "2026-12-17T09:19:18.497Z",
    updatedDate: "2026-12-18T08:41:52.228Z",
    wixBillingDetails: { lastInvoiceDetails: { amount: "999.99", cardLast4: "4242" } },
    billingReference: { providerName: "secret-billing" },
    accountOwnerId: "owner-secret",
    premiumId: "premium-secret",
    domainsData: {
      domain,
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

const premiumAssets = [
  premiumAsset("example.com"),
  premiumAsset("second.com", {
    renewalType: "MANUAL",
    domainsData: { domain: "second.com", privacy: "PRIVACY_TURNED_ON" },
  }),
];

async function readBody(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function waitForOperation(id: string) {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/operations/${id}`,
      headers: { cookie },
    });
    const operation = response.json();
    if (
      ["succeeded", "presumed_success", "partial", "failed", "interrupted"].includes(
        operation.status,
      )
    ) {
      return operation;
    }
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
  throw new Error(`Operation ${id} did not finish.`);
}

beforeAll(async () => {
  server = createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    const rawBody = await readBody(request);
    response.setHeader("content-type", "application/json");

    if (request.method === "POST" && url.pathname === "/premium-assets/v2/premium-assets/query") {
      response.end(
        JSON.stringify({
          premiumAssets,
          pagingMetadata: { hasNext: false, cursors: {} },
        }),
      );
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
      if (forbidRegisteredDomainGet) {
        response.statusCode = 403;
        response.end(
          JSON.stringify({
            message: "permission denied",
            details: {
              applicationError: {
                code: "DOMAINS_PERMISSION_DENIED",
                description: "permission denied",
              },
            },
          }),
        );
        return;
      }
      if (domain === "example.com") {
        response.end(
          JSON.stringify({
            registeredDomain: {
              id: domain,
              domain,
              createdDate: "2026-12-15T10:20:30.000Z",
              updatedDate: "2026-12-16T11:22:33.000Z",
              nameServers: ["ns1.wixdns.net", "ns2.wixdns.net"],
            },
          }),
        );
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
        JSON.stringify({
          registeredDomain: {
            id: domain,
            domain,
            nameServers: body.registeredDomain?.nameServers ?? [],
          },
        }),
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
  it("tests a Wix account without requiring a domain inventory", async () => {
    const noInventory = createImportedLiveAccount(database, config, {
      provider: "wix",
      label: "Wix No Inventory",
      credentials: { apiKey: "wix-secret-key", apiSecret: "", accountId: "wix-account" },
      domainInventory: [],
    });
    const tested = await app.inject({
      method: "POST",
      url: `/api/v1/accounts/${noInventory.id}/test`,
      headers: authHeaders(),
      payload: {},
    });
    expect(tested.statusCode).toBe(200);
    expect(tested.json()).toMatchObject({
      ok: true,
      message: expect.stringContaining("已自动发现 2 个 Wix 域名资产"),
    });
    expect(JSON.stringify(tested.json())).not.toContain("wix-secret-key");
  });

  it("auto-discovers domains from Premium Assets and ignores legacy inventory", async () => {
    const created = createImportedLiveAccount(database, config, {
      provider: "wix",
      label: "Wix Demo",
      credentials: { apiKey: "wix-secret-key", apiSecret: "", accountId: "wix-account" },
      domainInventory: ["legacy-only.com"],
    });
    accountId = created.id;
    const synced = await app.inject({
      method: "POST",
      url: `/api/v1/accounts/${accountId}/sync`,
      headers: authHeaders(),
    });
    expect(synced.statusCode).toBe(200);
    expect(synced.json()).toMatchObject({
      provider: "wix",
      kind: "live",
      domainCount: 2,
      status: "connected",
    });

    const domains = await app.inject({
      method: "GET",
      url: `/api/v1/domains?accountId=${accountId}`,
      headers: { cookie },
    });
    expect(domains.statusCode).toBe(200);
    const items = domains.json().items as Array<Record<string, unknown>>;
    expect(items.map((item) => item.name).sort()).toEqual(["example.com", "second.com"]);
    const example = items.find((item) => item.name === "example.com");
    if (!example) throw new Error("example.com missing");
    domainId = String(example.id);
    expect(example).toMatchObject({
      name: "example.com",
      provider: "wix",
      statusRaw: "ACTIVE",
      statusNorm: "active",
      expiresAt: "2027-12-17T09:19:16.000Z",
      renewalAt: null,
      autoRenew: true,
      autoRenewKnown: true,
      locked: false,
      privacy: false,
      nameservers: [],
    });
    const second = items.find((item) => item.name === "second.com");
    expect(second).toMatchObject({
      autoRenew: false,
      autoRenewKnown: true,
      privacy: true,
      expiresAt: "2027-12-17T09:19:16.000Z",
    });

    const detail = await app.inject({
      method: "GET",
      url: `/api/v1/domains/${domainId}`,
      headers: { cookie },
    });
    expect(detail.statusCode).toBe(200);
    const detailBody = detail.json();
    expect(detailBody.flags).toMatchObject({
      assetStatus: "ACTIVE",
      autoRenewKnown: true,
      renewalTypeRaw: "AUTO_RENEW_ON",
      privacyRaw: "NOT_PURCHASED",
      validInRegistrar: true,
      nameserversKnown: false,
      detailMissing: false,
    });
    const serializedDetail = JSON.stringify(detailBody);
    for (const forbidden of [
      "wix-secret-key",
      "4242",
      "secret-billing",
      "owner-secret",
      "premium-secret",
      "wixBillingDetails",
    ]) {
      expect(serializedDetail).not.toContain(forbidden);
    }

    const stats = await app.inject({
      method: "GET",
      url: "/api/v1/stats/summary",
      headers: { cookie },
    });
    expect(stats.statusCode).toBe(200);
    expect(stats.json()).toMatchObject({ total: 2, autoRenewOff: 1, lockOff: 0 });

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
    const row = lines
      .slice(1)
      .map((line) => line.split(","))
      .find((cells) => cells[header.indexOf("name")] === "example.com");
    if (!row) throw new Error("example.com export row missing");
    const value = (name: string) => row[header.indexOf(name)] ?? "";
    expect(value("expires_at")).toBe("2027-12-17");
    expect(value("auto_renew")).toBe("true");
    expect(value("locked")).toBe("");
    expect(value("privacy")).toBe("false");
    expect(value("registration_date")).toBe("");
    expect(value("verification_status")).toBe("");
    expect(value("ns_provider")).toBe("");
  });

  it("marks Wix domains ineligible for non-2 nameserver previews and flags unknown current NS", async () => {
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
      currentNameservers: [],
      riskCodes: expect.arrayContaining([
        "PROVIDER_NAMESERVER_LIMIT",
        "CURRENT_NAMESERVERS_UNKNOWN",
      ]),
    });
    expect(body.summary.ineligible).toBe(1);
    const unknownRisk = body.risks.find(
      (risk: { code: string }) => risk.code === "CURRENT_NAMESERVERS_UNKNOWN",
    );
    expect(unknownRisk?.message).toContain("Wix");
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
    expect(validPreview.json().items[0].riskCodes).toEqual(
      expect.arrayContaining(["CURRENT_NAMESERVERS_UNKNOWN"]),
    );
    expect(lastPatchBody).toBeNull();
  });

  it("marks an accepted Wix write as presumed success when readback is forbidden", async () => {
    forbidRegisteredDomainGet = true;
    try {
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
      const previewBody = preview.json();
      expect(previewBody.items[0]).toMatchObject({
        eligible: true,
        currentNameservers: [],
        riskCodes: expect.arrayContaining(["CURRENT_NAMESERVERS_UNKNOWN"]),
      });

      const applied = await app.inject({
        method: "POST",
        url: "/api/v1/nameservers/apply",
        headers: { ...authHeaders(), "idempotency-key": "wix-presumed-1" },
        payload: {
          previewId: previewBody.id,
          confirmed: true,
          acknowledgedRiskCodes: ["DNSSEC_STATUS_UNKNOWN"],
        },
      });
      expect(applied.statusCode).toBe(202);
      const operation = await waitForOperation(applied.json().operationId as string);
      expect(operation.status).toBe("presumed_success");
      expect(operation.summary).toMatchObject({
        total: 1,
        succeeded: 1,
        failed: 0,
        unknown: 0,
        skipped: 0,
      });
      expect(operation.items[0]).toMatchObject({
        status: "presumed_success",
        errorCode: "READBACK_UNVERIFIED",
        errorMessage:
          "Wix API 已接受名称服务器更新请求（未报错），但注册商回读接口当前不可用；按推测成功处理，请用详情“注册局参考”或到 Wix 后台核对。",
        readback: { verified: false, nameservers: [] },
      });
      expect(lastPatchBody).toEqual({
        registeredDomain: {
          domain: "example.com",
          nameServers: ["ns1.example.net", "ns2.example.net"],
        },
        fieldMask: "nameServers",
      });
      const after = await app.inject({
        method: "GET",
        url: `/api/v1/domains/${domainId}`,
        headers: { cookie },
      });
      expect(after.json().nameservers).toEqual([]);
      expect(JSON.stringify(operation)).not.toContain("wix-secret-key");
    } finally {
      forbidRegisteredDomainGet = false;
    }
  });
});
