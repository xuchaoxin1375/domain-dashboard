import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import type { AppConfig } from "../src/config.js";

const dir = mkdtempSync(path.join(tmpdir(), "domain-dashboard-test-"));
const config: AppConfig = {
  host: "127.0.0.1",
  port: 0,
  dbPath: path.join(dir, "test.sqlite"),
  sessionSecret: "test-session-secret-test-session-secret",
  masterKey: Buffer.alloc(32, 7),
  staticRoot: "",
  logger: false,
  authMode: "password",
  lanAccess: false,
  spaceshipConfigPath: path.join(dir, "spaceship_config.csv"),
  accountsDirectory: path.join(dir, "domain_accounts"),
};

let app: FastifyInstance;
let cookie = "";
let csrf = "";

function authHeaders() {
  return { cookie, "x-csrf-token": csrf };
}

async function loginHeader(): Promise<Record<string, string>> {
  return { cookie };
}

beforeAll(async () => {
  writeFileSync(
    config.spaceshipConfigPath,
    "account,api_key,api_secret\nImport Test,import-key,import-secret\nNo Creds,,\n",
    "utf8",
  );
  mkdirSync(config.accountsDirectory, { recursive: true });
  writeFileSync(
    path.join(config.accountsDirectory, "openprovider.csv"),
    "label,account,password\nImport OpenProvider,import-user,import-password\n",
    "utf8",
  );
  app = await buildApp({ config, seed: true, staticRoot: null });
  const setup = await app.inject({
    method: "POST",
    url: "/api/v1/auth/setup",
    payload: { password: "test-password-123" },
  });
  expect(setup.statusCode).toBe(201);
  const body = setup.json() as { csrfToken: string };
  csrf = body.csrfToken;
  const session = setup.cookies.find((item) => item.name === "dd_session");
  expect(session?.value).toBeTruthy();
  cookie = `dd_session=${session?.value ?? ""}`;
});

afterAll(async () => {
  await app.close();
  rmSync(dir, { recursive: true, force: true });
});

describe("auth and contracts", () => {
  it("requires authentication for domains", async () => {
    const response = await app.inject({ method: "GET", url: "/api/v1/domains" });
    expect(response.statusCode).toBe(401);
  });

  it("returns health and auth status", async () => {
    const health = await app.inject({ method: "GET", url: "/api/v1/health" });
    expect(health.statusCode).toBe(200);
    expect(health.json().status).toBe("ok");
    const status = await app.inject({ method: "GET", url: "/api/v1/auth/status" });
    expect(status.json().authenticated).toBe(false);
  });

  it("rejects writes without CSRF", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/nameservers/preview",
      headers: { cookie },
      payload: {
        domainIds: ["missing"],
        targetNameservers: ["ns1.example.com", "ns2.example.com"],
      },
    });
    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe("CSRF_INVALID");
  });
});

describe("domains and stats", () => {
  it("lists paginated domains", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/domains?pageSize=5&sort=name&order=asc",
      headers: await loginHeader(),
    });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.items).toHaveLength(5);
    expect(body.total).toBe(1000);
    expect(body.items[0].accountMode).toBeDefined();
    expect(body.items[0].accountKind).toBe("mock");
  });

  it("filters by attention and stats", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/domains?attention=true&pageSize=200",
      headers: await loginHeader(),
    });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.items.every((item: { statusNorm: string }) => item.statusNorm !== "active")).toBe(
      true,
    );
    const stats = await app.inject({
      method: "GET",
      url: "/api/v1/stats/summary",
      headers: await loginHeader(),
    });
    expect(stats.statusCode).toBe(200);
    expect(stats.json().total).toBe(1000);
    expect(stats.json().expiringBuckets).toBeDefined();
  });

  it("exports filtered domains as BOM CSV", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/export/domains.csv?status=suspended",
      headers: await loginHeader(),
    });
    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toContain("text/csv");
    expect(response.headers["content-disposition"]).toContain("domain-dashboard_domains_");
    expect(response.body.startsWith("\uFEFFname,")).toBe(true);
  });
});

describe("domain name matching", () => {
  it("matches normalized names and reports missing entries", async () => {
    const list = await app.inject({
      method: "GET",
      url: "/api/v1/domains?pageSize=3&sort=name&order=asc",
      headers: await loginHeader(),
    });
    const names = (list.json().items as Array<{ name: string }>).map((item) => item.name);
    const [first, second, third] = names;
    if (!first || !second || !third) throw new Error("Seed domains are missing.");

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/domains/match",
      headers: authHeaders(),
      payload: {
        names: [
          `https://WWW.${first.toUpperCase()}/path?x=1`,
          `\t${second}\t`,
          third,
          "missing.example",
          first,
        ],
      },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.items).toHaveLength(3);
    expect(body.items.map((item: { name: string }) => item.name)).toEqual(names);
    expect(body.missing).toEqual(["missing.example"]);
    expect(body.items[0].accountMode).toBeDefined();
  });

  it("matches raw names when normalization is disabled", async () => {
    const list = await app.inject({
      method: "GET",
      url: "/api/v1/domains?pageSize=2&sort=name&order=asc",
      headers: await loginHeader(),
    });
    const names = (list.json().items as Array<{ name: string }>).map((item) => item.name);
    const [first, second] = names;
    if (!first || !second) throw new Error("Seed domains are missing.");

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/domains/match",
      headers: authHeaders(),
      payload: {
        names: [first.toUpperCase(), second, `https://${second}`],
        normalize: false,
      },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.items.map((item: { name: string }) => item.name)).toEqual([second]);
    expect(body.missing).toEqual([first.toUpperCase(), `https://${second}`]);
  });

  it("returns read-only matches for the client to filter", async () => {
    const list = await app.inject({
      method: "GET",
      url: "/api/v1/domains?provider=hostinger&pageSize=1",
      headers: await loginHeader(),
    });
    const domain = (list.json().items as Array<{ name: string }>)[0];
    if (!domain) throw new Error("Seed read-only domain is missing.");

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/domains/match",
      headers: authHeaders(),
      payload: { names: [domain.name] },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().items[0].accountMode).toBe("read_only");
  });

  it("rejects more than 500 names", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/domains/match",
      headers: authHeaders(),
      payload: {
        names: Array.from({ length: 501 }, (_, index) => `limit-${index}.example`),
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");
  });
});

describe("accounts", () => {
  it("tests and creates a Mock account", async () => {
    const test = await app.inject({
      method: "POST",
      url: "/api/v1/accounts/test-connection",
      headers: authHeaders(),
      payload: { provider: "openprovider", kind: "mock" },
    });
    expect(test.statusCode).toBe(200);
    expect(test.json().ok).toBe(true);

    const missing = await app.inject({
      method: "POST",
      url: "/api/v1/accounts/test-connection",
      headers: authHeaders(),
      payload: { provider: "spaceship" },
    });
    expect(missing.statusCode).toBe(200);
    expect(missing.json().ok).toBe(false);
    expect(missing.json().message).toContain("API Key");

    const hostingerMissing = await app.inject({
      method: "POST",
      url: "/api/v1/accounts/test-connection",
      headers: authHeaders(),
      payload: { provider: "hostinger" },
    });
    expect(hostingerMissing.statusCode).toBe(200);
    expect(hostingerMissing.json().ok).toBe(false);
    expect(hostingerMissing.json().message).toContain("API Token");

    const created = await app.inject({
      method: "POST",
      url: "/api/v1/accounts",
      headers: authHeaders(),
      payload: { provider: "openprovider", kind: "mock", label: "测试账号", mode: "read_only" },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json().domainCount).toBe(60);
    expect(created.json().kind).toBe("mock");
    const accounts = await app.inject({
      method: "GET",
      url: "/api/v1/accounts",
      headers: await loginHeader(),
    });
    expect(accounts.json().items).toHaveLength(4);
  });

  it("rejects sync for a Mock account", async () => {
    const accounts = await app.inject({
      method: "GET",
      url: "/api/v1/accounts",
      headers: await loginHeader(),
    });
    const mock = accounts
      .json()
      .items.find((account: { kind: string }) => account.kind === "mock") as { id: string };
    const response = await app.inject({
      method: "POST",
      url: `/api/v1/accounts/${mock.id}/sync`,
      headers: authHeaders(),
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("SYNC_NOT_SUPPORTED");
  });
});

describe("account directory import", () => {
  it("lists directory rows without returning credentials", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/import/accounts",
      headers: await loginHeader(),
    });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.directory).toBe(config.accountsDirectory);
    const file = body.files.find((item: { name: string }) => item.name === "openprovider.csv");
    expect(file.provider).toBe("openprovider");
    expect(file.rows[0]).toMatchObject({
      row: 1,
      label: "Import OpenProvider",
      action: "create",
      credentialKind: "username-password",
      hasCredentials: true,
    });
    expect(JSON.stringify(body)).not.toContain("import-user");
    expect(JSON.stringify(body)).not.toContain("import-password");
  });
});

describe("Spaceship config import", () => {
  it("lists rows without returning credentials", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/import/spaceship/accounts",
      headers: await loginHeader(),
    });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.path).toContain("spaceship_config.csv");
    expect(body.items).toHaveLength(2);
    expect(body.items[0]).toMatchObject({
      row: 1,
      label: "Import Test",
      existing: false,
      hasCredentials: true,
    });
    expect(body.items[1]).toMatchObject({ row: 2, hasCredentials: false });
    expect(JSON.stringify(body)).not.toContain("import-secret");
  });

  it("rejects rows without credentials before calling the provider", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/import/spaceship/apply",
      headers: authHeaders(),
      payload: { row: 2 },
    });
    expect(response.statusCode).toBe(422);
    expect(response.json().error.code).toBe("CREDENTIALS_REQUIRED");
  });
});

describe("offline auth mode", () => {
  let offlineApp: FastifyInstance;
  let offlineDir: string;
  let offlineCookie = "";
  let offlineCsrf = "";

  beforeAll(async () => {
    offlineDir = mkdtempSync(path.join(tmpdir(), "domain-dashboard-offline-"));
    offlineApp = await buildApp({
      config: {
        ...config,
        dbPath: path.join(offlineDir, "offline.sqlite"),
        authMode: "off",
      },
      seed: true,
      staticRoot: null,
    });
    const status = await offlineApp.inject({ method: "GET", url: "/api/v1/auth/status" });
    expect(status.statusCode).toBe(200);
    const body = status.json();
    expect(body.authMode).toBe("off");
    expect(body.authenticated).toBe(true);
    expect(body.setupRequired).toBe(false);
    offlineCsrf = body.csrfToken;
    const session = status.cookies.find((item) => item.name === "dd_session");
    offlineCookie = `dd_session=${session?.value ?? ""}`;
  });

  afterAll(async () => {
    await offlineApp.close();
    rmSync(offlineDir, { recursive: true, force: true });
  });

  it("serves protected data without a password session", async () => {
    const response = await offlineApp.inject({
      method: "GET",
      url: "/api/v1/domains?pageSize=1",
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().total).toBe(1000);
  });

  it("keeps CSRF enforcement for writes", async () => {
    const response = await offlineApp.inject({
      method: "POST",
      url: "/api/v1/accounts/test-connection",
      headers: { cookie: offlineCookie },
      payload: { provider: "openprovider", kind: "mock" },
    });
    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe("CSRF_INVALID");
  });

  it("accepts writes with the offline session token", async () => {
    const response = await offlineApp.inject({
      method: "POST",
      url: "/api/v1/accounts/test-connection",
      headers: { cookie: offlineCookie, "x-csrf-token": offlineCsrf },
      payload: { provider: "openprovider", kind: "mock" },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().ok).toBe(true);
  });

  it("rejects password setup while auth is off", async () => {
    const response = await offlineApp.inject({
      method: "POST",
      url: "/api/v1/auth/setup",
      payload: { password: "test-password-123" },
    });
    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe("AUTH_DISABLED");
  });
});

describe("nameserver preview and apply", () => {
  async function findDomain(mode: "read_write" | "read_only", status = "active") {
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/domains?pageSize=200&status=${status}`,
      headers: await loginHeader(),
    });
    const item = response
      .json()
      .items.find(
        (domain: { accountMode: string; statusNorm: string }) =>
          domain.accountMode === mode && domain.statusNorm === status,
      );
    expect(item).toBeTruthy();
    return item as { id: string; name: string; accountMode: string };
  }

  it("previews and applies an eligible batch", async () => {
    const list = await app.inject({
      method: "GET",
      url: "/api/v1/domains?pageSize=50&status=active",
      headers: await loginHeader(),
    });
    const eligible = list
      .json()
      .items.filter((domain: { accountMode: string }) => domain.accountMode === "read_write")
      .slice(0, 2);
    expect(eligible).toHaveLength(2);
    const first = eligible[0] as { id: string; name: string; accountMode: string };
    const second = eligible[1] as { id: string; name: string; accountMode: string };
    const previewResponse = await app.inject({
      method: "POST",
      url: "/api/v1/nameservers/preview",
      headers: authHeaders(),
      payload: {
        domainIds: [first.id, second.id],
        targetNameservers: ["ns1.edgehost.net", "ns2.edgehost.net"],
      },
    });
    expect(previewResponse.statusCode).toBe(201);
    const preview = previewResponse.json();
    expect(preview.summary.eligible).toBe(2);

    const applyResponse = await app.inject({
      method: "POST",
      url: "/api/v1/nameservers/apply",
      headers: { ...authHeaders(), "idempotency-key": "test-idempotency-001" },
      payload: { previewId: preview.id, confirmed: true },
    });
    expect(applyResponse.statusCode).toBe(202);
    const operationId = applyResponse.json().operationId as string;

    let operation: { status: string; summary: { succeeded: number; total: number } } | null = null;
    for (let index = 0; index < 30; index += 1) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      const response = await app.inject({
        method: "GET",
        url: `/api/v1/operations/${operationId}`,
        headers: await loginHeader(),
      });
      operation = response.json();
      if (["succeeded", "partial", "failed", "interrupted"].includes(operation?.status ?? ""))
        break;
    }
    expect(operation?.status).toBe("succeeded");
    expect(operation?.summary.succeeded).toBe(2);

    const replay = await app.inject({
      method: "POST",
      url: "/api/v1/nameservers/apply",
      headers: { ...authHeaders(), "idempotency-key": "test-idempotency-001" },
      payload: { previewId: preview.id, confirmed: true },
    });
    expect(replay.statusCode).toBe(202);
    expect(replay.json().operationId).toBe(operationId);
  });

  it("rejects a read-only preview at apply time", async () => {
    const domain = await findDomain("read_only");
    const preview = await app.inject({
      method: "POST",
      url: "/api/v1/nameservers/preview",
      headers: authHeaders(),
      payload: {
        domainIds: [domain.id],
        targetNameservers: ["ns1.edgehost.net", "ns2.edgehost.net"],
      },
    });
    expect(preview.statusCode).toBe(201);
    const apply = await app.inject({
      method: "POST",
      url: "/api/v1/nameservers/apply",
      headers: { ...authHeaders(), "idempotency-key": "test-idempotency-002" },
      payload: { previewId: preview.json().id, confirmed: true },
    });
    expect(apply.statusCode).toBe(409);
    expect(apply.json().error.code).toBe("INELIGIBLE_DOMAIN");
  });
});
