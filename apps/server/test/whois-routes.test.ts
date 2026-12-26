import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import type { BootstrapData, LookupOptions, LookupResult } from "rdapper";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { WhoisService } from "../src/whois/lookup.js";

const dir = mkdtempSync(path.join(tmpdir(), "domain-dashboard-whois-"));
const config = {
  host: "127.0.0.1",
  port: 0,
  portAuto: true,
  dataDir: dir,
  dbPath: path.join(dir, "test.sqlite"),
  sessionSecret: "test-session-secret-test-session-secret",
  masterKey: Buffer.alloc(32, 11),
  staticRoot: "",
  logger: false,
  authMode: "password" as const,
  lanAccess: false,
  appShell: "browser" as const,
  lifecycleControl: "off" as const,
  mockEnabled: true,
  accountsDirectory: path.join(dir, "domain_accounts"),
};

const BOOTSTRAP: BootstrapData = {
  version: "1.0",
  publication: "2026-12-02T00:00:00Z",
  services: [
    [["com"], ["https://rdap.example.test/com/"]],
    [["top"], ["https://rdap.example.test/top/"]],
  ],
};

const calls: Array<{ domain: string; options: LookupOptions }> = [];
let customLookup: ((domain: string, options: LookupOptions) => Promise<LookupResult>) | null = null;

function registeredResult(domain: string, registrar = "Example Registrar"): LookupResult {
  return {
    ok: true,
    record: {
      domain,
      tld: domain.split(".").pop() ?? "com",
      isRegistered: true,
      source: "rdap",
      registrar: { name: registrar, ianaId: "376" },
      statuses: [{ status: "clientTransferProhibited" }],
      creationDate: "2020-01-01T00:00:00.000Z",
      expirationDate: "2027-01-01T00:00:00.000Z",
      nameservers: [{ host: "ns1.example.com" }, { host: "ns2.example.com" }],
      rawRdap: { ldhName: domain },
    },
    attempts: [],
  };
}

function failedResult(domain: string, errorCode: "timeout" | "blocked"): LookupResult {
  return {
    ok: false,
    errorCode,
    error: `${errorCode} for ${domain}`,
    attempts: [],
  };
}

async function fakeLookup(domain: string, options: LookupOptions): Promise<LookupResult> {
  calls.push({ domain, options });
  if (customLookup) return customLookup(domain, options);
  return registeredResult(domain);
}

const whoisService = new WhoisService({
  lookupFn: fakeLookup,
  fetchBootstrap: async () => BOOTSTRAP,
  now: () => Date.now(),
});

let app: FastifyInstance;
let cookie = "";
let csrf = "";

function authHeaders(): Record<string, string> {
  return { cookie, "x-csrf-token": csrf };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(check: () => boolean | Promise<boolean>): Promise<void> {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (await check()) return;
    await sleep(2);
  }
  throw new Error("Timed out waiting for condition");
}

async function waitForJob(id: string): Promise<{
  id: string;
  status: string;
  summary: Record<string, number>;
  items: Array<Record<string, unknown>>;
}> {
  let last: Record<string, unknown> | null = null;
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/whois/jobs/${id}`,
      headers: authHeaders(),
    });
    if (response.statusCode === 200) {
      const body = response.json() as { status: string };
      if (body.status === "completed") {
        return body as never;
      }
      last = body as Record<string, unknown>;
    }
    await sleep(2);
  }
  throw new Error(`Timed out waiting for WHOIS job: ${JSON.stringify(last)}`);
}

beforeAll(async () => {
  mkdirSync(config.accountsDirectory, { recursive: true });
  app = await buildApp({ config, seed: true, staticRoot: null, whoisService });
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

beforeEach(() => {
  calls.length = 0;
  customLookup = null;
});

describe("WHOIS routes", () => {
  it("requires authentication, CSRF for writes and starts with no current job", async () => {
    const unauthenticated = await app.inject({
      method: "GET",
      url: "/api/v1/whois/jobs/current",
    });
    expect(unauthenticated.statusCode).toBe(401);

    const current = await app.inject({
      method: "GET",
      url: "/api/v1/whois/jobs/current",
      headers: authHeaders(),
    });
    expect(current.statusCode).toBe(200);
    expect(current.json()).toEqual({ job: null });

    const noCsrf = await app.inject({
      method: "POST",
      url: "/api/v1/whois/jobs",
      headers: { cookie },
      payload: { domains: ["example.com"] },
    });
    expect(noCsrf.statusCode).toBe(403);
    expect(noCsrf.json().error.code).toBe("CSRF_INVALID");
    expect(calls).toHaveLength(0);
  });

  it("looks up the drawer domain with cache reuse, force refresh and 404 for missing ids", async () => {
    const list = await app.inject({
      method: "GET",
      url: "/api/v1/domains?pageSize=1&bucket=all",
      headers: authHeaders(),
    });
    const domain = list.json().items[0] as { id: string; name: string };
    expect(domain.id).toBeTruthy();

    const first = await app.inject({
      method: "POST",
      url: `/api/v1/domains/${domain.id}/whois`,
      headers: authHeaders(),
      payload: {},
    });
    expect(first.statusCode).toBe(200);
    const firstBody = first.json();
    expect(firstBody).toMatchObject({
      domain: domain.name,
      status: "registered",
      source: "rdap",
      registrar: "Example Registrar",
      cached: false,
    });
    expect(firstBody.raw).toEqual({
      format: "rdap_json",
      text: expect.stringContaining(domain.name),
    });
    expect(calls).toHaveLength(1);

    const cached = await app.inject({
      method: "POST",
      url: `/api/v1/domains/${domain.id}/whois`,
      headers: authHeaders(),
      payload: { refresh: false },
    });
    expect(cached.statusCode).toBe(200);
    expect(cached.json()).toMatchObject({ cached: true, fetchedAt: firstBody.fetchedAt });
    expect(calls).toHaveLength(1);

    const refreshed = await app.inject({
      method: "POST",
      url: `/api/v1/domains/${domain.id}/whois`,
      headers: authHeaders(),
      payload: { refresh: true },
    });
    expect(refreshed.statusCode).toBe(200);
    expect(refreshed.json()).toMatchObject({ cached: false, status: "registered" });
    expect(calls).toHaveLength(2);

    const invalidBody = await app.inject({
      method: "POST",
      url: `/api/v1/domains/${domain.id}/whois`,
      headers: authHeaders(),
      payload: { refresh: "yes" },
    });
    expect(invalidBody.statusCode).toBe(400);
    expect(invalidBody.json().error.code).toBe("VALIDATION_ERROR");

    const missing = await app.inject({
      method: "POST",
      url: "/api/v1/domains/missing-id/whois",
      headers: authHeaders(),
      payload: {},
    });
    expect(missing.statusCode).toBe(404);
    expect(missing.json().error.code).toBe("NOT_FOUND");
  });

  it("looks up arbitrary domains, reuses cache, refreshes and validates the body", async () => {
    const unauthenticated = await app.inject({
      method: "POST",
      url: "/api/v1/whois/lookup",
      payload: { domain: "lookup-one.com" },
    });
    expect(unauthenticated.statusCode).toBe(401);

    const noCsrf = await app.inject({
      method: "POST",
      url: "/api/v1/whois/lookup",
      headers: { cookie },
      payload: { domain: "lookup-one.com" },
    });
    expect(noCsrf.statusCode).toBe(403);
    expect(noCsrf.json().error.code).toBe("CSRF_INVALID");

    for (const payload of [{}, { domain: "   " }, { domain: "lookup-one.com", extra: true }]) {
      const invalid = await app.inject({
        method: "POST",
        url: "/api/v1/whois/lookup",
        headers: authHeaders(),
        payload,
      });
      expect(invalid.statusCode).toBe(400);
      expect(invalid.json().error.code).toBe("VALIDATION_ERROR");
    }
    expect(calls).toHaveLength(0);

    const first = await app.inject({
      method: "POST",
      url: "/api/v1/whois/lookup",
      headers: authHeaders(),
      payload: { domain: "https://www.Lookup-One.com/path" },
    });
    expect(first.statusCode).toBe(200);
    expect(first.json()).toMatchObject({
      domain: "lookup-one.com",
      status: "registered",
      source: "rdap",
      cached: false,
      statusDetails: [{ status: "clientTransferProhibited" }],
      nameserverDetails: [
        { host: "ns1.example.com", ipv4: [], ipv6: [] },
        { host: "ns2.example.com", ipv4: [], ipv6: [] },
      ],
      transferLock: true,
    });
    expect(first.json().raw).toEqual({
      format: "rdap_json",
      text: expect.stringContaining("lookup-one.com"),
    });
    expect(calls.map((call) => call.domain)).toEqual(["lookup-one.com"]);

    const cached = await app.inject({
      method: "POST",
      url: "/api/v1/whois/lookup",
      headers: authHeaders(),
      payload: { domain: "lookup-one.com" },
    });
    expect(cached.statusCode).toBe(200);
    expect(cached.json()).toMatchObject({ cached: true, fetchedAt: first.json().fetchedAt });
    expect(calls).toHaveLength(1);

    const refreshed = await app.inject({
      method: "POST",
      url: "/api/v1/whois/lookup",
      headers: authHeaders(),
      payload: { domain: "lookup-one.com", refresh: true },
    });
    expect(refreshed.statusCode).toBe(200);
    expect(refreshed.json()).toMatchObject({ cached: false, status: "registered" });
    expect(calls).toHaveLength(2);

    const invalidDomain = await app.inject({
      method: "POST",
      url: "/api/v1/whois/lookup",
      headers: authHeaders(),
      payload: { domain: "not a domain" },
    });
    expect(invalidDomain.statusCode).toBe(200);
    expect(invalidDomain.json()).toMatchObject({
      status: "invalid",
      errorCode: "INVALID_DOMAIN",
      raw: null,
    });
    expect(calls).toHaveLength(2);
  });

  it("runs a batch job, blocks concurrent creation and export while running, then exports CSV", async () => {
    const pending = new Map<string, (result: LookupResult) => void>();
    customLookup = (domain) =>
      new Promise<LookupResult>((resolve) => {
        pending.set(domain, resolve);
      });

    const created = await app.inject({
      method: "POST",
      url: "/api/v1/whois/jobs",
      headers: authHeaders(),
      payload: {
        domains: ["https://www.batch-one.com/path", "dup.com", "dup.com", "bad input"],
      },
    });
    expect(created.statusCode).toBe(202);
    const job = created.json();
    expect(job).toMatchObject({
      status: "running",
      summary: {
        total: 3,
        completed: 1,
        queued: 2,
        running: 0,
        invalid: 1,
      },
    });
    expect(job.items.map((item: { domain: string }) => item.domain)).toEqual([
      "batch-one.com",
      "dup.com",
      "bad input",
    ]);
    expect(job.items[2]).toMatchObject({ status: "invalid", errorCode: "INVALID_DOMAIN" });

    const conflict = await app.inject({
      method: "POST",
      url: "/api/v1/whois/jobs",
      headers: authHeaders(),
      payload: { domains: ["other.com"] },
    });
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json()).toMatchObject({
      error: { code: "WHOIS_JOB_ACTIVE", details: { jobId: job.id } },
    });

    await waitFor(() => pending.size === 2);
    const earlyExport = await app.inject({
      method: "GET",
      url: `/api/v1/whois/jobs/${job.id}/export.csv`,
      headers: authHeaders(),
    });
    expect(earlyExport.statusCode).toBe(409);
    expect(earlyExport.json().error.code).toBe("WHOIS_JOB_RUNNING");

    pending.get("batch-one.com")?.(registeredResult("batch-one.com"));
    await sleep(5);
    pending.get("dup.com")?.(registeredResult("dup.com", "Dup Registrar"));
    const completed = await waitForJob(job.id);
    expect(completed.summary).toMatchObject({
      total: 3,
      completed: 3,
      queued: 0,
      running: 0,
      registered: 2,
      invalid: 1,
      cached: 0,
    });

    const current = await app.inject({
      method: "GET",
      url: "/api/v1/whois/jobs/current",
      headers: authHeaders(),
    });
    expect(current.statusCode).toBe(200);
    expect(current.json().job.id).toBe(job.id);

    const csv = await app.inject({
      method: "GET",
      url: `/api/v1/whois/jobs/${job.id}/export.csv`,
      headers: authHeaders(),
    });
    expect(csv.statusCode).toBe(200);
    expect(csv.headers["content-type"]).toContain("text/csv; charset=utf-8");
    expect(csv.headers["content-disposition"]).toMatch(
      /attachment; filename="domain-dashboard_whois_\d{4}-\d{2}-\d{2}_\d{4}\.csv"/,
    );
    expect(csv.body.startsWith("\uFEFFdomain,status,source,tld,registry,reseller,registrar,")).toBe(
      true,
    );
    expect(csv.body).toContain("batch-one.com,registered,rdap,com,,,Example Registrar");
    expect(csv.body).toContain("bad input,invalid,");

    const noRetry = await app.inject({
      method: "POST",
      url: `/api/v1/whois/jobs/${job.id}/retry`,
      headers: authHeaders(),
    });
    expect(noRetry.statusCode).toBe(409);
    expect(noRetry.json().error.code).toBe("NO_RETRYABLE_ITEMS");

    customLookup = null;
    const next = await app.inject({
      method: "POST",
      url: "/api/v1/whois/jobs",
      headers: authHeaders(),
      payload: { domains: ["next-job.com"] },
    });
    expect(next.statusCode).toBe(202);
    await waitForJob(next.json().id);

    const oldJob = await app.inject({
      method: "GET",
      url: `/api/v1/whois/jobs/${job.id}`,
      headers: authHeaders(),
    });
    expect(oldJob.statusCode).toBe(404);
    const oldExport = await app.inject({
      method: "GET",
      url: `/api/v1/whois/jobs/${job.id}/export.csv`,
      headers: authHeaders(),
    });
    expect(oldExport.statusCode).toBe(404);
  });

  it("retries only failed or timeout rows, bypasses cache and exports guarded fields", async () => {
    const attempts = new Map<string, number>();
    customLookup = async (domain) => {
      const count = (attempts.get(domain) ?? 0) + 1;
      attempts.set(domain, count);
      if (domain === "retry-fail.com") {
        return count === 1 ? failedResult(domain, "blocked") : registeredResult(domain, "=FORMULA");
      }
      if (domain === "retry-timeout.com") {
        return count === 1 ? failedResult(domain, "timeout") : registeredResult(domain);
      }
      return registeredResult(domain);
    };

    const created = await app.inject({
      method: "POST",
      url: "/api/v1/whois/jobs",
      headers: authHeaders(),
      payload: { domains: ["ok-again.com", "retry-fail.com", "retry-timeout.com"] },
    });
    expect(created.statusCode).toBe(202);
    const firstRun = await waitForJob(created.json().id);
    expect(firstRun.summary).toMatchObject({
      total: 3,
      completed: 3,
      registered: 1,
      failed: 1,
      timeout: 1,
    });
    expect(firstRun.items.find((item) => item.domain === "retry-fail.com")).toMatchObject({
      status: "failed",
      errorCode: "blocked",
      errorMessage: "注册局拒绝本机查询。",
    });
    expect(firstRun.items.find((item) => item.domain === "retry-timeout.com")).toMatchObject({
      status: "timeout",
      errorCode: "timeout",
      errorMessage: "查询超时，无法确认域名状态，请稍后重试。",
    });

    const retry = await app.inject({
      method: "POST",
      url: `/api/v1/whois/jobs/${created.json().id}/retry`,
      headers: authHeaders(),
    });
    expect(retry.statusCode).toBe(202);
    expect(retry.json().status).toBe("running");
    const secondRun = await waitForJob(created.json().id);
    expect(secondRun.summary).toEqual({
      total: 3,
      completed: 3,
      queued: 0,
      running: 0,
      registered: 3,
      notRegistered: 0,
      invalid: 0,
      timeout: 0,
      failed: 0,
      cached: 0,
    });
    expect(attempts.get("ok-again.com")).toBe(1);
    expect(attempts.get("retry-fail.com")).toBe(2);
    expect(attempts.get("retry-timeout.com")).toBe(2);

    const csv = await app.inject({
      method: "GET",
      url: `/api/v1/whois/jobs/${created.json().id}/export.csv`,
      headers: authHeaders(),
    });
    expect(csv.statusCode).toBe(200);
    expect(csv.body).toContain("'=FORMULA");
    expect(csv.body).not.toContain("raw_response");
  });

  it("supports retrying and exporting an explicit domain subset with strict validation", async () => {
    customLookup = async (domain) => {
      if (domain === "sel-fail.com") return failedResult(domain, "blocked");
      if (domain === "sel-timeout.com") return failedResult(domain, "timeout");
      return registeredResult(domain);
    };
    const created = await app.inject({
      method: "POST",
      url: "/api/v1/whois/jobs",
      headers: authHeaders(),
      payload: { domains: ["sel-ok.com", "sel-fail.com", "sel-timeout.com"] },
    });
    expect(created.statusCode).toBe(202);
    const jobId = created.json().id as string;
    await waitForJob(jobId);
    calls.length = 0;

    const unknownRetry = await app.inject({
      method: "POST",
      url: `/api/v1/whois/jobs/${jobId}/retry`,
      headers: authHeaders(),
      payload: { domains: ["missing.com"] },
    });
    expect(unknownRetry.statusCode).toBe(400);
    expect(unknownRetry.json().error.code).toBe("VALIDATION_ERROR");

    const mixedRetry = await app.inject({
      method: "POST",
      url: `/api/v1/whois/jobs/${jobId}/retry`,
      headers: authHeaders(),
      payload: { domains: ["sel-fail.com", "sel-ok.com"] },
    });
    expect(mixedRetry.statusCode).toBe(409);
    expect(mixedRetry.json().error.code).toBe("NO_RETRYABLE_ITEMS");
    const unchanged = await app.inject({
      method: "GET",
      url: `/api/v1/whois/jobs/${jobId}`,
      headers: authHeaders(),
    });
    expect(
      (unchanged.json().items as Array<{ domain: string; status: string }>).find(
        (item) => item.domain === "sel-fail.com",
      )?.status,
    ).toBe("failed");

    const invalidRetry = await app.inject({
      method: "POST",
      url: `/api/v1/whois/jobs/${jobId}/retry`,
      headers: authHeaders(),
      payload: { domains: [] },
    });
    expect(invalidRetry.statusCode).toBe(400);
    expect(invalidRetry.json().error.code).toBe("VALIDATION_ERROR");

    customLookup = async (domain) => registeredResult(domain);
    const retried = await app.inject({
      method: "POST",
      url: `/api/v1/whois/jobs/${jobId}/retry`,
      headers: authHeaders(),
      payload: { domains: ["sel-fail.com"] },
    });
    expect(retried.statusCode).toBe(202);
    expect(retried.json().status).toBe("running");
    const afterRetry = await waitForJob(jobId);
    expect(afterRetry.summary).toMatchObject({
      total: 3,
      registered: 2,
      timeout: 1,
      failed: 0,
    });
    expect(calls.map((call) => call.domain)).toEqual(["sel-fail.com"]);

    const subset = await app.inject({
      method: "GET",
      url: `/api/v1/whois/jobs/${jobId}/export.csv?domain=sel-timeout.com&domain=sel-ok.com&domain=sel-ok.com`,
      headers: authHeaders(),
    });
    expect(subset.statusCode).toBe(200);
    const rows = subset.body.trimEnd().split("\n").slice(1);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain("sel-ok.com,registered");
    expect(rows[1]).toContain("sel-timeout.com,timeout");
    expect(subset.body).not.toContain("sel-fail.com");

    const unknownExport = await app.inject({
      method: "GET",
      url: `/api/v1/whois/jobs/${jobId}/export.csv?domain=missing.com`,
      headers: authHeaders(),
    });
    expect(unknownExport.statusCode).toBe(400);
    expect(unknownExport.json().error.code).toBe("VALIDATION_ERROR");

    const invalidQuery = await app.inject({
      method: "GET",
      url: `/api/v1/whois/jobs/${jobId}/export.csv?other=1`,
      headers: authHeaders(),
    });
    expect(invalidQuery.statusCode).toBe(400);
    expect(invalidQuery.json().error.code).toBe("VALIDATION_ERROR");

    const all = await app.inject({
      method: "GET",
      url: `/api/v1/whois/jobs/${jobId}/export.csv?domain=`,
      headers: authHeaders(),
    });
    expect(all.statusCode).toBe(200);
    expect(all.body.trimEnd().split("\n").slice(1)).toHaveLength(3);
  });

  it("validates job requests and returns 404 for unknown jobs", async () => {
    const empty = await app.inject({
      method: "POST",
      url: "/api/v1/whois/jobs",
      headers: authHeaders(),
      payload: { domains: [] },
    });
    expect(empty.statusCode).toBe(400);
    expect(empty.json().error.code).toBe("VALIDATION_ERROR");

    const blanks = await app.inject({
      method: "POST",
      url: "/api/v1/whois/jobs",
      headers: authHeaders(),
      payload: { domains: ["   ", ""] },
    });
    expect(blanks.statusCode).toBe(400);
    expect(blanks.json().error.code).toBe("VALIDATION_ERROR");

    const tooMany = await app.inject({
      method: "POST",
      url: "/api/v1/whois/jobs",
      headers: authHeaders(),
      payload: {
        domains: Array.from({ length: 501 }, (_, index) => `d${index}.com`),
      },
    });
    expect(tooMany.statusCode).toBe(400);
    expect(tooMany.json().error.code).toBe("VALIDATION_ERROR");

    const missingJob = await app.inject({
      method: "GET",
      url: "/api/v1/whois/jobs/does-not-exist",
      headers: authHeaders(),
    });
    expect(missingJob.statusCode).toBe(404);
    const missingRetry = await app.inject({
      method: "POST",
      url: "/api/v1/whois/jobs/does-not-exist/retry",
      headers: authHeaders(),
    });
    expect(missingRetry.statusCode).toBe(404);
  });
});
