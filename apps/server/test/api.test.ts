import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import type { AppConfig } from "../src/config.js";
import { writeIntervalMs } from "../src/nameservers/service.js";
import { readZipEntries } from "./helpers/zip.js";

const dir = mkdtempSync(path.join(tmpdir(), "domain-dashboard-test-"));
const config: AppConfig = {
  host: "127.0.0.1",
  port: 0,
  portAuto: true,
  dataDir: dir,
  dbPath: path.join(dir, "test.sqlite"),
  sessionSecret: "test-session-secret-test-session-secret",
  masterKey: Buffer.alloc(32, 7),
  staticRoot: "",
  logger: false,
  authMode: "password",
  lanAccess: false,
  appShell: "browser",
  lifecycleControl: "off",
  mockEnabled: true,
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
    expect(health.json()).toMatchObject({ service: "domain-dashboard", status: "ok" });
    const status = await app.inject({ method: "GET", url: "/api/v1/auth/status" });
    expect(status.json()).toMatchObject({ authenticated: false, lanAccess: false });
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
    expect(body.items.every((item: { accountBlocked: boolean }) => !item.accountBlocked)).toBe(
      true,
    );
    expect(body.total).toBeLessThanOrEqual(1000);
    expect(body.items[0]).not.toHaveProperty("accountMode");
    expect(body.items[0].accountKind).toBe("mock");
    expect(body.items[0].accountStatus).toBe("connected");

    const allResponse = await app.inject({
      method: "GET",
      url: "/api/v1/domains?bucket=all&pageSize=5&sort=name&order=asc",
      headers: await loginHeader(),
    });
    expect(allResponse.statusCode).toBe(200);
    expect(allResponse.json().total).toBe(1000);
  });

  it("accepts repeated filter parameters and returns domain facets", async () => {
    const list = await app.inject({
      method: "GET",
      url: "/api/v1/domains?bucket=all&pageSize=200&status=active&status=expired",
      headers: await loginHeader(),
    });
    expect(list.statusCode).toBe(200);
    const items = list.json().items as Array<{ statusNorm: string }>;
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((item) => ["active", "expired"].includes(item.statusNorm))).toBe(true);

    const facets = await app.inject({
      method: "GET",
      url: "/api/v1/domains/facets?bucket=all&status=active&status=expired",
      headers: await loginHeader(),
    });
    expect(facets.statusCode).toBe(200);
    const body = facets.json() as {
      provider: Array<{ value: string; count: number }>;
      accountId: Array<{ value: string; count: number }>;
      accountDisplayStatus: Array<{ value: string; count: number }>;
      status: Array<{ value: string; count: number }>;
      expiry: Array<{ value: string; count: number }>;
    };
    expect(Object.keys(body).sort()).toEqual([
      "accountDisplayStatus",
      "accountId",
      "expiry",
      "provider",
      "status",
    ]);
    expect(body.status.length).toBeGreaterThan(0);
    expect(body.provider.every((entry) => entry.count > 0)).toBe(true);

    const exportResponse = await app.inject({
      method: "GET",
      url: "/api/v1/export/domains.csv?bucket=all&status=active&status=expired",
      headers: await loginHeader(),
    });
    expect(exportResponse.statusCode).toBe(200);
    expect(exportResponse.headers["content-type"]).toContain("text/csv");

    const invalid = await app.inject({
      method: "GET",
      url: "/api/v1/domains?status=active&status=bogus",
      headers: await loginHeader(),
    });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json().error.code).toBe("VALIDATION_ERROR");
  });

  it("returns the full filtered domain selection snapshot across pages", async () => {
    const auth = await loginHeader();
    const selection = await app.inject({
      method: "GET",
      url: "/api/v1/domains/selection?bucket=all",
      headers: auth,
    });
    expect(selection.statusCode).toBe(200);
    const body = selection.json() as {
      items: Array<{ id: string; name: string; registryDomain: unknown }>;
      total: number;
    };
    expect(body.total).toBe(1000);
    expect(body.items).toHaveLength(1000);
    expect(new Set(body.items.map((item) => item.id)).size).toBe(1000);
    const names = body.items.map((item) => item.name);
    expect([...names].sort()).toEqual(names);
    expect(body.items.every((item) => "registryDomain" in item)).toBe(true);

    const filtered = await app.inject({
      method: "GET",
      url: "/api/v1/domains/selection?bucket=all&status=active&status=expired",
      headers: auth,
    });
    expect(filtered.statusCode).toBe(200);
    const filteredBody = filtered.json() as {
      items: Array<{ statusNorm: string }>;
      total: number;
    };
    const list = await app.inject({
      method: "GET",
      url: "/api/v1/domains?bucket=all&status=active&status=expired&pageSize=200",
      headers: auth,
    });
    expect(list.statusCode).toBe(200);
    expect(filteredBody.total).toBe(list.json().total);
    expect(filteredBody.items).toHaveLength(filteredBody.total);
    expect(
      filteredBody.items.every((item) => ["active", "expired"].includes(item.statusNorm)),
    ).toBe(true);

    const invalid = await app.inject({
      method: "GET",
      url: "/api/v1/domains/selection?bucket=all&status=bogus",
      headers: auth,
    });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json().error.code).toBe("VALIDATION_ERROR");

    const unauthenticated = await app.inject({
      method: "GET",
      url: "/api/v1/domains/selection?bucket=all",
    });
    expect(unauthenticated.statusCode).toBe(401);
  });

  it("resolves saved domain selection ids against local domains only", async () => {
    const auth = await loginHeader();
    const selection = await app.inject({
      method: "GET",
      url: "/api/v1/domains/selection?bucket=all",
      headers: auth,
    });
    expect(selection.statusCode).toBe(200);
    const existing = selection.json() as {
      items: Array<{ id: string; name: string; registryDomain: unknown }>;
    };
    expect(existing.items.length).toBe(1000);

    const resolved = await app.inject({
      method: "POST",
      url: "/api/v1/domains/selection/resolve",
      headers: authHeaders(),
      payload: {
        ids: [
          existing.items[2]?.id,
          "missing-domain-id",
          existing.items[0]?.id,
          existing.items[2]?.id,
        ],
      },
    });
    expect(resolved.statusCode).toBe(200);
    expect(resolved.headers["cache-control"]).toBe("no-store");
    const body = resolved.json() as {
      items: Array<{ id: string; name: string; registryDomain: unknown }>;
      total: number;
    };
    expect(body.total).toBe(2);
    expect(body.items.map((item) => item.id)).toEqual([
      existing.items[0]?.id,
      existing.items[2]?.id,
    ]);
    const names = body.items.map((item) => item.name);
    expect([...names].sort()).toEqual(names);
    expect(body.items.every((item) => "registryDomain" in item)).toBe(true);

    const largeIds = [
      ...existing.items.slice(0, 600).map((item) => item.id),
      ...Array.from({ length: 500 }, (_, index) => `missing-${index}`),
    ];
    const large = await app.inject({
      method: "POST",
      url: "/api/v1/domains/selection/resolve",
      headers: authHeaders(),
      payload: { ids: largeIds },
    });
    expect(large.statusCode).toBe(200);
    const largeBody = large.json() as { items: Array<{ id: string }>; total: number };
    expect(largeBody.total).toBe(600);
    expect(largeBody.items).toHaveLength(600);

    for (const payload of [{ ids: [] }, { ids: [""] }, { ids: ["ok"], extra: true }]) {
      const invalid = await app.inject({
        method: "POST",
        url: "/api/v1/domains/selection/resolve",
        headers: authHeaders(),
        payload,
      });
      expect(invalid.statusCode).toBe(400);
      expect(invalid.json().error.code).toBe("VALIDATION_ERROR");
    }

    const noCsrf = await app.inject({
      method: "POST",
      url: "/api/v1/domains/selection/resolve",
      headers: { cookie },
      payload: { ids: [existing.items[0]?.id] },
    });
    expect(noCsrf.statusCode).toBe(403);
    expect(noCsrf.json().error.code).toBe("CSRF_INVALID");

    const unauthenticated = await app.inject({
      method: "POST",
      url: "/api/v1/domains/selection/resolve",
      payload: { ids: [existing.items[0]?.id] },
    });
    expect(unauthenticated.statusCode).toBe(401);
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
    const statsBody = stats.json();
    expect(statsBody.total).toBe(statsBody.buckets.active);
    expect(statsBody.buckets.total).toBe(1000);
    expect(statsBody.buckets.accountBlocked).toBe(0);
    expect(statsBody.buckets.active).toBe(1000);
    expect(statsBody.expiringBuckets).toBeDefined();
    const allStats = await app.inject({
      method: "GET",
      url: "/api/v1/stats/summary?bucket=all",
      headers: await loginHeader(),
    });
    expect(allStats.statusCode).toBe(200);
    expect(allStats.json().total).toBe(1000);
    expect(allStats.json().buckets).toEqual(statsBody.buckets);
  });

  it("exports filtered domains as BOM CSV", async () => {
    const list = await app.inject({
      method: "GET",
      url: "/api/v1/domains?bucket=stopped&pageSize=1",
      headers: await loginHeader(),
    });
    expect(list.json().total).toBeGreaterThan(0);
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/export/domains.csv?bucket=stopped&status=suspended",
      headers: await loginHeader(),
    });
    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toContain("text/csv");
    expect(response.headers["content-disposition"]).toContain("domain-dashboard_domains_");
    expect(response.body.startsWith("\uFEFFname,")).toBe(true);
    expect(response.body).toContain(",account_blocked,stopped,status,");
    expect(response.body.trimEnd().split("\n").length).toBeGreaterThan(1);
  });

  it("streams large filtered CSV exports with compression", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/export/domains.csv",
      headers: { ...(await loginHeader()), "accept-encoding": "gzip" },
    });
    expect(response.statusCode).toBe(200);
    expect(response.headers["content-encoding"]).toBe("gzip");
    const csv = gunzipSync(response.rawPayload).toString("utf8");
    expect(csv.startsWith("\uFEFFname,")).toBe(true);
    expect(csv.trimEnd().split("\n").length).toBeGreaterThan(1);
  });

  it("exports selected domains independently of list filters", async () => {
    const list = await app.inject({
      method: "GET",
      url: "/api/v1/domains?pageSize=1&sort=name&order=asc",
      headers: await loginHeader(),
    });
    const domain = (list.json().items as Array<{ id: string; name: string }>)[0];
    if (!domain) throw new Error("Seed domain is missing.");

    const response = await app.inject({
      method: "GET",
      url: `/api/v1/export/domains.csv?scope=selected&ids=${encodeURIComponent(domain.id)}&q=__no_such_domain__`,
      headers: await loginHeader(),
    });
    expect(response.statusCode).toBe(200);
    const lines = response.body
      .replace(/^\uFEFF/, "")
      .trimEnd()
      .split("\n");
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain(domain.name);
  });

  it("rejects selected export without ids", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/export/domains.csv?scope=selected",
      headers: await loginHeader(),
    });
    expect(response.statusCode).toBe(400);
  });

  it("exports a 500-domain selection through POST", async () => {
    const ids: string[] = [];
    for (let page = 1; page <= 3; page += 1) {
      const list = await app.inject({
        method: "GET",
        url: `/api/v1/domains?page=${page}&pageSize=200&sort=name&order=asc`,
        headers: await loginHeader(),
      });
      const items = list.json().items as Array<{ id: string }>;
      ids.push(...items.map((item) => item.id));
    }
    ids.splice(500);
    expect(ids).toHaveLength(500);

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/export/domains.csv",
      headers: { ...authHeaders(), "accept-encoding": "gzip" },
      payload: { ids },
    });
    expect(response.statusCode).toBe(200);
    expect(response.headers["content-encoding"]).toBe("gzip");
    const lines = gunzipSync(response.rawPayload)
      .toString("utf8")
      .replace(/^\uFEFF/, "")
      .trimEnd()
      .split("\n");
    expect(lines).toHaveLength(501);
  });

  it("exports a selected list larger than 1000 IDs without an artificial cap", async () => {
    const ids: string[] = [];
    for (let page = 1; page <= 5; page += 1) {
      const list = await app.inject({
        method: "GET",
        url: `/api/v1/domains?page=${page}&pageSize=200&sort=name&order=asc`,
        headers: await loginHeader(),
      });
      const items = list.json().items as Array<{ id: string }>;
      ids.push(...items.map((item) => item.id));
    }
    expect(ids).toHaveLength(1000);
    ids.push(randomUUID());

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/export/domains.csv",
      headers: authHeaders(),
      payload: { ids },
    });
    expect(response.statusCode).toBe(200);
    const lines = response.body
      .replace(/^\uFEFF/, "")
      .trimEnd()
      .split("\n");
    expect(lines).toHaveLength(1001);
  });

  it("exports filtered domains as XLSX matching the CSV rows", async () => {
    const query = "bucket=stopped&status=suspended";
    const csv = await app.inject({
      method: "GET",
      url: `/api/v1/export/domains.csv?${query}`,
      headers: await loginHeader(),
    });
    expect(csv.statusCode).toBe(200);
    const csvRows = csv.body
      .replace(/^\uFEFF/, "")
      .trimEnd()
      .split("\n");
    expect(csvRows.length).toBeGreaterThan(1);

    const response = await app.inject({
      method: "GET",
      url: `/api/v1/export/domains.xlsx?${query}`,
      headers: await loginHeader(),
    });
    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toContain(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    expect(response.headers["content-disposition"]).toMatch(
      /attachment; filename="domain-dashboard_domains_\d{4}-\d{2}-\d{2}_\d{4}\.xlsx"/,
    );

    const entries = readZipEntries(response.rawPayload);
    const sheet = entries.get("xl/worksheets/sheet1.xml")?.toString("utf8") ?? "";
    expect(sheet.match(/<row r="/g) ?? []).toHaveLength(csvRows.length);
    expect(sheet).toContain(`<autoFilter ref="A1:AD${csvRows.length}"/>`);
    expect(sheet).toContain("account_blocked");
    expect(sheet).toContain("last_synced_at");
    expect(sheet).toContain("suspension_reasons");
    expect(sheet).toContain("exported_at");
    expect(sheet).toContain('t="b"');
    expect(sheet).toMatch(/<c r="M2" s="2">/);
  });

  it("uses the same bucket scope for XLSX and CSV exports", async () => {
    for (const query of ["", "bucket=all", "bucket=stopped", "bucket=account_blocked"]) {
      const suffix = query ? `?${query}` : "";
      const csv = await app.inject({
        method: "GET",
        url: `/api/v1/export/domains.csv${suffix}`,
        headers: await loginHeader(),
      });
      const xlsx = await app.inject({
        method: "GET",
        url: `/api/v1/export/domains.xlsx${suffix}`,
        headers: await loginHeader(),
      });
      expect(csv.statusCode).toBe(200);
      expect(xlsx.statusCode).toBe(200);
      const csvRows = csv.body
        .replace(/^\uFEFF/, "")
        .trimEnd()
        .split("\n");
      const sheet =
        readZipEntries(xlsx.rawPayload).get("xl/worksheets/sheet1.xml")?.toString("utf8") ?? "";
      expect(sheet.match(/<row r="/g) ?? []).toHaveLength(csvRows.length);
    }
  });

  it("exports an empty XLSX with only the header row", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/export/domains.xlsx?q=__no_such_domain__",
      headers: await loginHeader(),
    });
    expect(response.statusCode).toBe(200);
    const entries = readZipEntries(response.rawPayload);
    const sheet = entries.get("xl/worksheets/sheet1.xml")?.toString("utf8") ?? "";
    expect(sheet.match(/<row r="/g) ?? []).toHaveLength(1);
    expect(sheet).toContain('<autoFilter ref="A1:AD1"/>');
  });

  it("exports selected domains as XLSX through POST independently of filters", async () => {
    const list = await app.inject({
      method: "GET",
      url: "/api/v1/domains?pageSize=2&sort=name&order=asc",
      headers: await loginHeader(),
    });
    const domains = list.json().items as Array<{ id: string; name: string }>;
    expect(domains).toHaveLength(2);

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/export/domains.xlsx",
      headers: authHeaders(),
      payload: { ids: domains.map((domain) => domain.id) },
    });
    expect(response.statusCode).toBe(200);
    expect(response.headers["content-disposition"]).toContain(".xlsx");
    const entries = readZipEntries(response.rawPayload);
    const sheet = entries.get("xl/worksheets/sheet1.xml")?.toString("utf8") ?? "";
    expect(sheet.match(/<row r="/g) ?? []).toHaveLength(3);
    for (const domain of domains) {
      expect(sheet).toContain(domain.name);
    }
  });

  it("rejects selected XLSX export without ids", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/export/domains.xlsx?scope=selected",
      headers: await loginHeader(),
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");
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
    expect(body.items[0]).not.toHaveProperty("accountMode");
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

  it("matches former read-only accounts without exposing a mode field", async () => {
    const list = await app.inject({
      method: "GET",
      url: "/api/v1/domains?provider=hostinger&pageSize=1",
      headers: await loginHeader(),
    });
    const domain = (list.json().items as Array<{ name: string }>)[0];
    if (!domain) throw new Error("Seed Hostinger domain is missing.");

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/domains/match",
      headers: authHeaders(),
      payload: { names: [domain.name] },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().items[0]).not.toHaveProperty("accountMode");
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
  it("lists seeded mock accounts without exposing mode and supports connection tests", async () => {
    const accounts = await app.inject({
      method: "GET",
      url: "/api/v1/accounts",
      headers: await loginHeader(),
    });
    expect(accounts.statusCode).toBe(200);
    const items = accounts.json().items as Array<{ id: string; kind: string }>;
    expect(items).toHaveLength(3);
    expect(items.every((item) => item.kind === "mock")).toBe(true);
    expect(items[0]).not.toHaveProperty("mode");

    const test = await app.inject({
      method: "POST",
      url: `/api/v1/accounts/${items[0]?.id}/test`,
      headers: authHeaders(),
      payload: {},
    });
    expect(test.statusCode).toBe(200);
    expect(test.json().ok).toBe(true);

    for (const [method, url, payload] of [
      ["POST", "/api/v1/accounts", { provider: "openprovider", label: "Manual" }],
      ["POST", "/api/v1/accounts/test-connection", { provider: "openprovider", kind: "mock" }],
      ["PATCH", `/api/v1/accounts/${items[0]?.id}`, { syncPaused: true }],
    ] as const) {
      const removed = await app.inject({
        method,
        url,
        headers: authHeaders(),
        payload,
      });
      expect(removed.statusCode).toBe(404);
    }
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
    expect(JSON.stringify(body)).not.toContain("import-password");
    expect(file.preview).toEqual({
      columns: ["label", "account", "password"],
      rows: [["Import OpenProvider", "import-user", "••••••"]],
      maskedColumns: [2],
    });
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
    expect(body.lanAccess).toBe(false);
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
      url: "/api/v1/domains?pageSize=1&bucket=all",
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().total).toBe(1000);
  });

  async function offlineMockAccountId(): Promise<string> {
    const accounts = await offlineApp.inject({
      method: "GET",
      url: "/api/v1/accounts",
      headers: { cookie: offlineCookie },
    });
    const account = (accounts.json().items as Array<{ id: string; kind: string }>).find(
      (item) => item.kind === "mock",
    );
    if (!account) throw new Error("Seed mock account missing.");
    return account.id;
  }

  it("keeps CSRF enforcement for writes", async () => {
    const accountId = await offlineMockAccountId();
    const response = await offlineApp.inject({
      method: "POST",
      url: `/api/v1/accounts/${accountId}/test`,
      headers: { cookie: offlineCookie },
      payload: {},
    });
    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe("CSRF_INVALID");
  });

  it("accepts writes with the offline session token", async () => {
    const accountId = await offlineMockAccountId();
    const response = await offlineApp.inject({
      method: "POST",
      url: `/api/v1/accounts/${accountId}/test`,
      headers: { cookie: offlineCookie, "x-csrf-token": offlineCsrf },
      payload: {},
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
  it("previews and applies an eligible batch", async () => {
    const list = await app.inject({
      method: "GET",
      url: "/api/v1/domains?pageSize=50&status=active",
      headers: await loginHeader(),
    });
    const eligible = list.json().items.slice(0, 2);
    expect(eligible).toHaveLength(2);
    const first = eligible[0] as { id: string; name: string };
    const second = eligible[1] as { id: string; name: string };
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
    expect(preview.items[0]).toMatchObject({
      accountStatus: "connected",
      accountBlocked: false,
    });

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
});

describe("nameserver batch history", () => {
  async function mockDomainIds(count: number): Promise<string[]> {
    const ids: string[] = [];
    const seen = new Set<string>();
    for (let page = 1; page <= 8 && ids.length < count; page += 1) {
      const response = await app.inject({
        method: "GET",
        url: `/api/v1/domains?page=${page}&pageSize=200&sort=name&order=asc&status=active`,
        headers: await loginHeader(),
      });
      const items = response.json().items as Array<{
        id: string;
        accountKind: string;
      }>;
      for (const item of items) {
        if (item.accountKind === "mock" && !seen.has(item.id)) {
          seen.add(item.id);
          ids.push(item.id);
        }
      }
    }
    return ids.slice(0, count);
  }

  async function waitForOperation(id: string): Promise<{ status: string }> {
    for (let attempt = 0; attempt < 300; attempt += 1) {
      const response = await app.inject({
        method: "GET",
        url: `/api/v1/operations/${id}`,
        headers: await loginHeader(),
      });
      const operation = response.json() as { status: string };
      if (["succeeded", "partial", "failed", "interrupted"].includes(operation.status)) {
        return operation;
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error(`Operation ${id} did not finish.`);
  }

  it("plans up to 500 domains without creating a preview", async () => {
    const ids = await mockDomainIds(60);
    expect(ids).toHaveLength(60);
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/nameservers/plan",
      headers: authHeaders(),
      payload: {
        domainIds: ids,
        targetNameservers: ["ns1.edgehost.net", "ns2.edgehost.net"],
      },
    });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.items).toHaveLength(60);
    expect(body.id).toBeUndefined();
    expect(body.expiresAt).toBeUndefined();
  });

  it("rejects a plan over 500 and a preview over 50", async () => {
    const plan = await app.inject({
      method: "POST",
      url: "/api/v1/nameservers/plan",
      headers: authHeaders(),
      payload: {
        domainIds: Array.from({ length: 501 }, (_, index) => `limit-${index}`),
        targetNameservers: ["ns1.edgehost.net", "ns2.edgehost.net"],
      },
    });
    expect(plan.statusCode).toBe(400);
    expect(plan.json().error.code).toBe("VALIDATION_ERROR");

    const preview = await app.inject({
      method: "POST",
      url: "/api/v1/nameservers/preview",
      headers: authHeaders(),
      payload: {
        domainIds: Array.from({ length: 51 }, (_, index) => `limit-${index}`),
        targetNameservers: ["ns1.edgehost.net", "ns2.edgehost.net"],
      },
    });
    expect(preview.statusCode).toBe(400);
    expect(preview.json().error.code).toBe("VALIDATION_ERROR");
  });

  it("runs 120 domains in three batches and persists history", async () => {
    const ids = await mockDomainIds(120);
    expect(ids).toHaveLength(120);
    const create = await app.inject({
      method: "POST",
      url: "/api/v1/nameservers/batches",
      headers: { ...authHeaders(), "idempotency-key": "batch-test-001" },
      payload: {
        domainIds: ids,
        targetNameservers: ["ns1.edgehost.net", "ns2.edgehost.net"],
      },
    });
    expect(create.statusCode).toBe(201);
    const batch = create.json();
    expect(batch.status).toBe("pending");
    expect(batch.totalDomains).toBe(120);
    expect(batch.totalBatches).toBe(3);

    const duplicate = await app.inject({
      method: "POST",
      url: "/api/v1/nameservers/batches",
      headers: { ...authHeaders(), "idempotency-key": "batch-test-001" },
      payload: {
        domainIds: ids,
        targetNameservers: ["ns1.edgehost.net", "ns2.edgehost.net"],
      },
    });
    expect(duplicate.statusCode).toBe(201);
    expect(duplicate.json().id).toBe(batch.id);

    const conflict = await app.inject({
      method: "POST",
      url: "/api/v1/nameservers/batches",
      headers: { ...authHeaders(), "idempotency-key": "batch-test-002" },
      payload: {
        domainIds: ids,
        targetNameservers: ["ns1.edgehost.net", "ns2.edgehost.net"],
      },
    });
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json().error.code).toBe("BATCH_RUN_ACTIVE");

    let finalStatus = "";
    for (let round = 0; round < 10; round += 1) {
      const response = await app.inject({
        method: "POST",
        url: `/api/v1/nameservers/batches/${batch.id}/advance`,
        headers: authHeaders(),
      });
      expect(response.statusCode).toBe(202);
      const advance = response.json() as {
        status: string;
        currentOperationId: string | null;
      };
      if (["completed", "partial", "failed", "paused", "stopped"].includes(advance.status)) {
        finalStatus = advance.status;
        break;
      }
      if (advance.currentOperationId) await waitForOperation(advance.currentOperationId);
    }
    expect(finalStatus).toBe("completed");

    const detailResponse = await app.inject({
      method: "GET",
      url: `/api/v1/nameservers/batches/${batch.id}`,
      headers: await loginHeader(),
    });
    expect(detailResponse.statusCode).toBe(200);
    const detail = detailResponse.json();
    expect(detail.status).toBe("completed");
    expect(detail.summary.total).toBe(120);
    expect(detail.summary.succeeded).toBe(120);
    expect(detail.batches).toHaveLength(3);
    expect(detail.batches[0].operation.items).toHaveLength(50);
    expect(detail.batches[2].operation.items).toHaveLength(20);

    const list = await app.inject({
      method: "GET",
      url: "/api/v1/nameservers/batches?pageSize=100",
      headers: await loginHeader(),
    });
    expect(list.statusCode).toBe(200);
    expect(list.json().items.some((item: { id: string }) => item.id === batch.id)).toBe(true);
  }, 30_000);

  it("stops after the current batch and resumes the remaining batch", async () => {
    const ids = await mockDomainIds(60);
    expect(ids).toHaveLength(60);
    const create = await app.inject({
      method: "POST",
      url: "/api/v1/nameservers/batches",
      headers: { ...authHeaders(), "idempotency-key": "batch-test-stop-001" },
      payload: {
        domainIds: ids,
        targetNameservers: ["ns1.edgehost.net", "ns2.edgehost.net"],
      },
    });
    expect(create.statusCode).toBe(201);
    const batch = create.json();

    const advance = await app.inject({
      method: "POST",
      url: `/api/v1/nameservers/batches/${batch.id}/advance`,
      headers: authHeaders(),
    });
    expect(advance.statusCode).toBe(202);
    const operationId = advance.json().currentOperationId as string;
    expect(operationId).toBeTruthy();

    const stop = await app.inject({
      method: "POST",
      url: `/api/v1/nameservers/batches/${batch.id}/stop`,
      headers: authHeaders(),
    });
    expect(stop.statusCode).toBe(200);
    expect(stop.json().stopRequested).toBe(true);

    await waitForOperation(operationId);
    const finalize = await app.inject({
      method: "POST",
      url: `/api/v1/nameservers/batches/${batch.id}/advance`,
      headers: authHeaders(),
    });
    expect(finalize.statusCode).toBe(202);
    expect(finalize.json().status).toBe("stopped");
    expect(finalize.json().summary.total).toBe(50);

    const resume = await app.inject({
      method: "POST",
      url: `/api/v1/nameservers/batches/${batch.id}/resume`,
      headers: authHeaders(),
    });
    expect(resume.statusCode).toBe(200);
    expect(resume.json().status).toBe("running");

    const next = await app.inject({
      method: "POST",
      url: `/api/v1/nameservers/batches/${batch.id}/advance`,
      headers: authHeaders(),
    });
    expect(next.statusCode).toBe(202);
    await waitForOperation(next.json().currentOperationId as string);

    const finish = await app.inject({
      method: "POST",
      url: `/api/v1/nameservers/batches/${batch.id}/advance`,
      headers: authHeaders(),
    });
    expect(finish.statusCode).toBe(202);
    expect(finish.json().status).toBe("completed");
    expect(finish.json().summary.total).toBe(60);
  }, 30_000);

  it("uses a conservative live write interval", () => {
    expect(writeIntervalMs("live")).toBe(2000);
    expect(writeIntervalMs("mock")).toBe(15);
  });
});
