import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import type { BootstrapData, LookupOptions, LookupResult } from "rdapper";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { WhoisService } from "../src/whois/lookup.js";

const dir = mkdtempSync(path.join(tmpdir(), "domain-dashboard-whois-history-routes-"));
const config = {
  host: "127.0.0.1",
  port: 0,
  portAuto: true,
  dataDir: dir,
  dbPath: path.join(dir, "test.sqlite"),
  sessionSecret: "test-session-secret-test-session-secret",
  masterKey: Buffer.alloc(32, 17),
  staticRoot: "",
  logger: false,
  authMode: "password" as const,
  lanAccess: false,
  appShell: "browser" as const,
  lifecycleControl: "off" as const,
  mockEnabled: false,
  accountsDirectory: path.join(dir, "domain_accounts"),
};

const BOOTSTRAP: BootstrapData = {
  version: "1.0",
  publication: "2026-12-02T00:00:00Z",
  services: [[["com"], ["https://rdap.example.test/com/"]]],
};

function registeredResult(domain: string, registrar = "Example Registrar"): LookupResult {
  return {
    ok: true,
    record: {
      domain,
      tld: "com",
      isRegistered: true,
      source: "rdap",
      registrar: { name: registrar, ianaId: "376" },
      statuses: [{ status: "clientTransferProhibited" }],
      creationDate: "2020-01-01T00:00:00.000Z",
      expirationDate: "2027-01-01T00:00:00.000Z",
      nameservers: [{ host: "ns1.example.com" }],
      rawRdap: { ldhName: domain, secret: "RAW_SHOULD_NOT_BE_STORED" },
    },
    attempts: [],
  };
}

let lookupImpl: (domain: string, options: LookupOptions) => Promise<LookupResult>;
let calls: string[] = [];

const whoisService = new WhoisService({
  lookupFn: (domain, options) => {
    calls.push(domain);
    return lookupImpl(domain, options);
  },
  fetchBootstrap: async () => BOOTSTRAP,
  now: () => Date.now(),
});

let app: FastifyInstance;
let cookie = "";
let csrf = "";

function authHeaders(): Record<string, string> {
  return { cookie, "x-csrf-token": csrf };
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(
  check: () => boolean | Promise<boolean>,
  label = "condition",
): Promise<void> {
  for (let attempt = 0; attempt < 400; attempt += 1) {
    if (await check()) return;
    await sleep(2);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

async function setupAuth(target: FastifyInstance): Promise<void> {
  const response = await target.inject({
    method: "POST",
    url: "/api/v1/auth/setup",
    payload: { password: "test-password-123" },
  });
  if (response.statusCode !== 201) throw new Error("Failed to set up test auth");
  csrf = (response.json() as { csrfToken: string }).csrfToken;
  const session = response.cookies.find((item) => item.name === "dd_session");
  cookie = `dd_session=${session?.value ?? ""}`;
}

async function loginAuth(target: FastifyInstance): Promise<void> {
  const response = await target.inject({
    method: "POST",
    url: "/api/v1/auth/login",
    payload: { password: "test-password-123" },
  });
  if (response.statusCode !== 200) throw new Error("Failed to log in for test auth");
  csrf = (response.json() as { csrfToken: string }).csrfToken;
  const session = response.cookies.find((item) => item.name === "dd_session");
  cookie = `dd_session=${session?.value ?? ""}`;
}

async function waitForHistoryStatus(id: string, status: string): Promise<Record<string, unknown>> {
  let last: Record<string, unknown> | null = null;
  for (let attempt = 0; attempt < 400; attempt += 1) {
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/whois/history/${id}`,
      headers: authHeaders(),
    });
    if (response.statusCode === 200) {
      const body = response.json() as Record<string, unknown>;
      if (body.status === status) return body;
      last = body;
    }
    await sleep(2);
  }
  throw new Error(`Timed out waiting for history ${id}: ${JSON.stringify(last)}`);
}

beforeAll(async () => {
  mkdirSync(config.accountsDirectory, { recursive: true });
  app = await buildApp({ config, seed: false, staticRoot: null, whoisService });
  await setupAuth(app);
});

afterAll(async () => {
  await app.close();
  rmSync(dir, { recursive: true, force: true });
});

describe("WHOIS history routes", () => {
  it("uses configured concurrency, persists history and enforces running guards", async () => {
    await app.close();
    app = await buildApp({ config, seed: false, staticRoot: null, whoisService });
    await loginAuth(app);
    calls = [];

    const settings = await app.inject({
      method: "PATCH",
      url: "/api/v1/settings",
      headers: authHeaders(),
      payload: { whois: { concurrency: 3 } },
    });
    expect(settings.statusCode).toBe(200);
    expect(settings.json().whois).toEqual({ concurrency: 3 });

    const pending = new Map<string, (result: LookupResult) => void>();
    lookupImpl = (domain, options) =>
      new Promise<LookupResult>((resolve, reject) => {
        if (options.signal) {
          options.signal.addEventListener("abort", () => reject(new Error("aborted")), {
            once: true,
          });
        }
        pending.set(domain, resolve);
      });

    const created = await app.inject({
      method: "POST",
      url: "/api/v1/whois/jobs",
      headers: authHeaders(),
      payload: { domains: ["a.com", "b.com", "c.com", "d.com", "bad input"] },
    });
    expect(created.statusCode).toBe(202);
    const job = created.json() as Record<string, unknown>;
    expect(job.concurrency).toBe(3);
    const jobId = job.id as string;
    await waitFor(() => pending.size === 3, "three concurrent lookups");
    expect(calls.sort()).toEqual(["a.com", "b.com", "c.com"]);

    const list = await app.inject({
      method: "GET",
      url: "/api/v1/whois/history?page=1&pageSize=20&status=running",
      headers: authHeaders(),
    });
    expect(list.statusCode).toBe(200);
    expect(list.json()).toMatchObject({
      total: 1,
      items: [{ id: jobId, status: "running", concurrency: 3 }],
    });

    const detail = await app.inject({
      method: "GET",
      url: `/api/v1/whois/history/${jobId}`,
      headers: authHeaders(),
    });
    expect(detail.statusCode).toBe(200);
    const detailJob = detail.json() as { items: Array<Record<string, unknown>> };
    expect(detailJob.items.filter((item) => item.status === "running")).toHaveLength(3);
    expect(
      detailJob.items
        .filter((item) => item.status === "running")
        .every((item) => typeof item.startedAt === "string"),
    ).toBe(true);

    const earlyExport = await app.inject({
      method: "GET",
      url: `/api/v1/whois/history/${jobId}/export.csv`,
      headers: authHeaders(),
    });
    expect(earlyExport.statusCode).toBe(409);
    expect(earlyExport.json().error.code).toBe("WHOIS_JOB_RUNNING");

    const deleteRunning = await app.inject({
      method: "DELETE",
      url: `/api/v1/whois/history/${jobId}`,
      headers: authHeaders(),
    });
    expect(deleteRunning.statusCode).toBe(409);
    expect(deleteRunning.json().error.code).toBe("WHOIS_JOB_RUNNING");

    const batchRunning = await app.inject({
      method: "POST",
      url: "/api/v1/whois/history/delete-batch",
      headers: authHeaders(),
      payload: { ids: [jobId] },
    });
    expect(batchRunning.statusCode).toBe(409);

    const clearRunning = await app.inject({
      method: "POST",
      url: "/api/v1/whois/history/clear-all",
      headers: authHeaders(),
      payload: {},
    });
    expect(clearRunning.statusCode).toBe(409);

    for (const entry of [...pending.entries()]) {
      pending.delete(entry[0]);
      entry[1](registeredResult(entry[0]));
    }
    await waitFor(() => pending.size === 1, "fourth lookup started");
    const fourth = [...pending.entries()][0];
    if (fourth) {
      pending.delete(fourth[0]);
      fourth[1](registeredResult(fourth[0]));
    }
    const completed = await waitForHistoryStatus(jobId, "completed");
    expect(completed).toMatchObject({ concurrency: 3, summary: { registered: 4, invalid: 1 } });
    expect(JSON.stringify(completed)).not.toContain("RAW_SHOULD_NOT_BE_STORED");
    expect((completed.items as Array<Record<string, unknown>>)[0]?.raw).toBeUndefined();

    const filtered = await app.inject({
      method: "GET",
      url: "/api/v1/whois/history?page=1&pageSize=20&q=B.COM",
      headers: authHeaders(),
    });
    expect(filtered.statusCode).toBe(200);
    expect(filtered.json().items.map((item: { id: string }) => item.id)).toEqual([jobId]);

    const selection = await app.inject({
      method: "GET",
      url: "/api/v1/whois/history/selection?q=B.COM",
      headers: authHeaders(),
    });
    expect(selection.statusCode).toBe(200);
    expect(selection.json()).toEqual({ ids: [jobId], total: 1 });
    const selectionByStatus = await app.inject({
      method: "GET",
      url: "/api/v1/whois/history/selection?status=completed",
      headers: authHeaders(),
    });
    expect(selectionByStatus.statusCode).toBe(200);
    expect(selectionByStatus.json()).toEqual({ ids: [jobId], total: 1 });
    for (const query of ["page=1", "pageSize=10", "status=bad", "unknown=1"]) {
      const invalidSelection = await app.inject({
        method: "GET",
        url: `/api/v1/whois/history/selection?${query}`,
        headers: authHeaders(),
      });
      expect(invalidSelection.statusCode).toBe(400);
      expect(invalidSelection.json().error.code).toBe("VALIDATION_ERROR");
    }
    const unauthenticatedSelection = await app.inject({
      method: "GET",
      url: "/api/v1/whois/history/selection",
    });
    expect(unauthenticatedSelection.statusCode).toBe(401);

    const resolvedSelection = await app.inject({
      method: "POST",
      url: "/api/v1/whois/history/selection/resolve",
      headers: authHeaders(),
      payload: { ids: ["missing", jobId, jobId] },
    });
    expect(resolvedSelection.statusCode).toBe(200);
    expect(resolvedSelection.headers["cache-control"]).toBe("no-store");
    expect(resolvedSelection.json()).toEqual({ ids: [jobId], total: 1 });
    for (const payload of [{ ids: [] }, { ids: [""] }, { ids: [jobId], extra: true }]) {
      const invalidResolve = await app.inject({
        method: "POST",
        url: "/api/v1/whois/history/selection/resolve",
        headers: authHeaders(),
        payload,
      });
      expect(invalidResolve.statusCode).toBe(400);
      expect(invalidResolve.json().error.code).toBe("VALIDATION_ERROR");
    }
    const noCsrfResolve = await app.inject({
      method: "POST",
      url: "/api/v1/whois/history/selection/resolve",
      headers: { cookie },
      payload: { ids: [jobId] },
    });
    expect(noCsrfResolve.statusCode).toBe(403);
    expect(noCsrfResolve.json().error.code).toBe("CSRF_INVALID");
    const unauthenticatedResolve = await app.inject({
      method: "POST",
      url: "/api/v1/whois/history/selection/resolve",
      payload: { ids: [jobId] },
    });
    expect(unauthenticatedResolve.statusCode).toBe(401);

    for (const query of ["pageSize=101", "status=bad", "page=0"]) {
      const invalid = await app.inject({
        method: "GET",
        url: `/api/v1/whois/history?${query}`,
        headers: authHeaders(),
      });
      expect(invalid.statusCode).toBe(400);
      expect(invalid.json().error.code).toBe("VALIDATION_ERROR");
    }

    const csv = await app.inject({
      method: "GET",
      url: `/api/v1/whois/history/${jobId}/export.csv`,
      headers: authHeaders(),
    });
    expect(csv.statusCode).toBe(200);
    expect(csv.body.startsWith("\uFEFFdomain,status,source,")).toBe(true);
    expect(csv.body).toContain("a.com,registered");
    expect(csv.body).not.toContain("RAW_SHOULD_NOT_BE_STORED");

    const subsetCsv = await app.inject({
      method: "GET",
      url: `/api/v1/whois/history/${jobId}/export.csv?domain=d.com&domain=b.com`,
      headers: authHeaders(),
    });
    expect(subsetCsv.statusCode).toBe(200);
    const subsetRows = subsetCsv.body.trimEnd().split("\n").slice(1);
    expect(subsetRows).toHaveLength(2);
    expect(subsetRows[0]).toContain("b.com,registered");
    expect(subsetRows[1]).toContain("d.com,registered");
    expect(subsetCsv.body).not.toContain("a.com,");

    const missingExport = await app.inject({
      method: "GET",
      url: `/api/v1/whois/history/${jobId}/export.csv?domain=missing.com`,
      headers: authHeaders(),
    });
    expect(missingExport.statusCode).toBe(400);
    expect(missingExport.json().error.code).toBe("VALIDATION_ERROR");

    const deleted = await app.inject({
      method: "DELETE",
      url: `/api/v1/whois/history/${jobId}`,
      headers: authHeaders(),
    });
    expect(deleted.statusCode).toBe(200);
    expect(deleted.json()).toEqual({ deleted: 1 });
    const gone = await app.inject({
      method: "GET",
      url: `/api/v1/whois/history/${jobId}`,
      headers: authHeaders(),
    });
    expect(gone.statusCode).toBe(404);
  });

  it("requires CSRF for history deletes and validates batch delete bodies", async () => {
    const noCsrf = await app.inject({
      method: "POST",
      url: "/api/v1/whois/history/clear-all",
      headers: { cookie },
      payload: {},
    });
    expect(noCsrf.statusCode).toBe(403);
    expect(noCsrf.json().error.code).toBe("CSRF_INVALID");

    const empty = await app.inject({
      method: "POST",
      url: "/api/v1/whois/history/delete-batch",
      headers: authHeaders(),
      payload: { ids: [] },
    });
    expect(empty.statusCode).toBe(400);
    const extra = await app.inject({
      method: "POST",
      url: "/api/v1/whois/history/clear-all",
      headers: authHeaders(),
      payload: { extra: true },
    });
    expect(extra.statusCode).toBe(400);
    const missing = await app.inject({
      method: "DELETE",
      url: "/api/v1/whois/history/missing",
      headers: authHeaders(),
    });
    expect(missing.statusCode).toBe(404);
  });

  it("marks running history as interrupted after a service restart and keeps finished items", async () => {
    calls = [];
    let pendingSlow: ((result: LookupResult) => void) | null = null;
    lookupImpl = (domain, options) => {
      if (domain === "slow.com") {
        return new Promise<LookupResult>((resolve, reject) => {
          pendingSlow = resolve;
          options.signal?.addEventListener("abort", () => reject(new Error("aborted")), {
            once: true,
          });
        });
      }
      return Promise.resolve(registeredResult(domain, "Fast Registrar"));
    };

    const settings = await app.inject({
      method: "PATCH",
      url: "/api/v1/settings",
      headers: authHeaders(),
      payload: { whois: { concurrency: 1 } },
    });
    expect(settings.statusCode).toBe(200);

    const created = await app.inject({
      method: "POST",
      url: "/api/v1/whois/jobs",
      headers: authHeaders(),
      payload: { domains: ["done.com", "slow.com"] },
    });
    expect(created.statusCode).toBe(202);
    const jobId = created.json().id as string;
    await waitFor(() => pendingSlow !== null, "slow lookup started");

    await app.close();
    app = await buildApp({ config, seed: false, staticRoot: null, whoisService });
    await loginAuth(app);

    const history = await app.inject({
      method: "GET",
      url: `/api/v1/whois/history/${jobId}`,
      headers: authHeaders(),
    });
    expect(history.statusCode).toBe(200);
    const interrupted = history.json();
    expect(interrupted.status).toBe("interrupted");
    expect(interrupted.concurrency).toBe(1);
    expect(interrupted.finishedAt).toBeTruthy();
    expect(interrupted.summary).toMatchObject({
      total: 2,
      completed: 2,
      running: 0,
      queued: 0,
      registered: 1,
      failed: 1,
    });
    expect(interrupted.items[0]).toMatchObject({
      domain: "done.com",
      status: "registered",
      registrar: "Fast Registrar",
    });
    expect(interrupted.items[1]).toMatchObject({
      domain: "slow.com",
      status: "failed",
      errorCode: "INTERRUPTED",
    });

    const exportCsv = await app.inject({
      method: "GET",
      url: `/api/v1/whois/history/${jobId}/export.csv`,
      headers: authHeaders(),
    });
    expect(exportCsv.statusCode).toBe(200);
    expect(exportCsv.body).toContain("done.com,registered");
    expect(exportCsv.body).toContain("slow.com,failed");

    const cleared = await app.inject({
      method: "POST",
      url: "/api/v1/whois/history/clear-all",
      headers: authHeaders(),
      payload: {},
    });
    expect(cleared.statusCode).toBe(200);
    expect(cleared.json()).toEqual({ deleted: 1 });
  });
});
