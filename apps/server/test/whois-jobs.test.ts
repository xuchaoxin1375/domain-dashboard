import type { WhoisJob, WhoisLookupResult } from "@domain-dashboard/shared";
import { describe, expect, it } from "vitest";
import { HttpError } from "../src/http/errors.js";
import {
  WhoisJobManager,
  type WhoisJobManagerOptions,
  type WhoisLookupProvider,
} from "../src/whois/jobs.js";
import type { WhoisServiceLookupOptions } from "../src/whois/lookup.js";

function lookupResult(
  domain: string,
  status: WhoisLookupResult["status"],
  overrides: Partial<WhoisLookupResult> = {},
): WhoisLookupResult {
  return {
    domain,
    status,
    source: status === "registered" || status === "not_registered" ? "rdap" : null,
    tld: null,
    unicodeName: null,
    punycodeName: null,
    registry: null,
    reseller: null,
    registrar: status === "registered" ? "Example Registrar" : null,
    registrarIanaId: null,
    registrarUrl: null,
    registrarEmail: null,
    registrarPhone: null,
    registrarAddress: null,
    statuses: [],
    statusDetails: [],
    holdStatuses: [],
    createdAt: null,
    updatedAt: null,
    expiresAt: null,
    deletionDate: null,
    transferLock: null,
    nameservers: [],
    nameserverDetails: [],
    dnssec: null,
    dsRecords: [],
    privacyEnabled: null,
    abuseEmail: null,
    whoisServer: null,
    rdapServers: [],
    attempts: [],
    errorCode: status === "registered" || status === "not_registered" ? null : "UNKNOWN",
    errorMessage: status === "registered" || status === "not_registered" ? null : "查询失败",
    warnings: [],
    fetchedAt: "2026-12-15T08:00:00.000Z",
    durationMs: 10,
    cached: false,
    raw: null,
    ...overrides,
  };
}

function createManager(
  lookup: (domain: string, options?: WhoisServiceLookupOptions) => Promise<WhoisLookupResult>,
  options: WhoisJobManagerOptions = {},
) {
  const calls: Array<{ domain: string; options?: WhoisServiceLookupOptions }> = [];
  const provider: WhoisLookupProvider = {
    lookup: async (domain, lookupOptions) => {
      calls.push({ domain, options: lookupOptions });
      return lookup(domain, lookupOptions);
    },
  };
  let nextId = 0;
  const manager = new WhoisJobManager(provider, {
    createId: () => `job-${++nextId}`,
    ...options,
  });
  return { manager, calls };
}

async function waitForJob(
  manager: WhoisJobManager,
  id: string,
  predicate: (job: WhoisJob) => boolean = (job) => job.status === "completed",
): Promise<WhoisJob> {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const job = manager.get(id);
    if (job && predicate(job)) return job;
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
  throw new Error(`Timed out waiting for WHOIS job ${id}`);
}

function expectHttpError(fn: () => unknown): HttpError {
  try {
    fn();
  } catch (error) {
    if (error instanceof HttpError) return error;
    throw error;
  }
  throw new Error("Expected HttpError");
}

describe("WhoisJobManager", () => {
  it("normalizes, deduplicates, keeps invalid rows and completes an all-invalid job immediately", async () => {
    const { manager, calls } = createManager(async (domain) => lookupResult(domain, "registered"));
    const created = manager.createJob(["  ", "not a domain", "NOT A DOMAIN"]);
    expect(created.status).toBe("completed");
    expect(created.finishedAt).not.toBeNull();
    expect(created.items).toHaveLength(1);
    expect(created.items[0]).toMatchObject({
      domain: "not a domain",
      status: "invalid",
      errorCode: "INVALID_DOMAIN",
    });
    expect(created.summary).toMatchObject({ total: 1, completed: 1, invalid: 1 });
    expect(calls).toHaveLength(0);

    const mixed = manager.createJob([
      "https://www.Example.com/path",
      "sub.example.com",
      "  ",
      "bad input",
    ]);
    expect(mixed.status).toBe("running");
    const completed = await waitForJob(manager, mixed.id);
    expect(completed.items.map((item) => item.domain)).toEqual(["example.com", "bad input"]);
    expect(completed.items[1]).toMatchObject({ status: "invalid", errorCode: "INVALID_DOMAIN" });
    expect(completed.items[0]).toMatchObject({ status: "registered" });
    expect(completed.summary).toEqual({
      total: 2,
      completed: 2,
      queued: 0,
      running: 0,
      registered: 1,
      notRegistered: 0,
      invalid: 1,
      timeout: 0,
      failed: 0,
      cached: 0,
    });
    expect(calls.map((call) => call.domain)).toEqual(["example.com"]);
  });

  it("rejects empty input and supports only one running job", async () => {
    const resolvers = new Map<string, (result: WhoisLookupResult) => void>();
    const { manager } = createManager(
      (domain) =>
        new Promise<WhoisLookupResult>((resolve) => {
          resolvers.set(domain, resolve);
        }),
    );

    const empty = expectHttpError(() => manager.createJob([" ", ""]));
    expect(empty.statusCode).toBe(400);
    expect(empty.code).toBe("VALIDATION_ERROR");

    const first = manager.createJob(["example.com"]);
    expect(first.status).toBe("running");
    expect(manager.current()?.id).toBe(first.id);
    const active = expectHttpError(() => manager.createJob(["other.com"]));
    expect(active.statusCode).toBe(409);
    expect(active.code).toBe("WHOIS_JOB_ACTIVE");
    expect(active.details).toEqual({ jobId: first.id });
    const retryRunning = expectHttpError(() => manager.retry(first.id));
    expect(retryRunning.code).toBe("WHOIS_JOB_RUNNING");

    await waitForJob(manager, first.id, () => resolvers.has("example.com"));
    resolvers.get("example.com")?.(lookupResult("example.com", "registered"));
    await waitForJob(manager, first.id);

    const second = manager.createJob(["other.com"]);
    expect(second.id).toBe("job-2");
    expect(manager.get(first.id)).toBeNull();
    await waitForJob(manager, second.id, () => resolvers.has("other.com"));
    resolvers.get("other.com")?.(lookupResult("other.com", "not_registered"));
    const done = await waitForJob(manager, second.id);
    expect(done.summary.notRegistered).toBe(1);
    expect(manager.current()?.id).toBe(second.id);
  });

  it("runs at most two lookups concurrently and reports progress", async () => {
    const resolvers = new Map<string, (result: WhoisLookupResult) => void>();
    const { manager, calls } = createManager(
      (domain) =>
        new Promise<WhoisLookupResult>((resolve) => {
          resolvers.set(domain, resolve);
        }),
    );
    const created = manager.createJob(["one.com", "two.com", "three.com", "four.com"]);
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(calls).toHaveLength(2);
    let snapshot = manager.get(created.id);
    expect(snapshot?.summary).toMatchObject({ total: 4, queued: 2, running: 2, completed: 0 });

    resolvers.get("one.com")?.(lookupResult("one.com", "registered"));
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(calls).toHaveLength(3);
    snapshot = manager.get(created.id);
    expect(snapshot?.summary).toMatchObject({ total: 4, queued: 1, running: 2, completed: 1 });

    resolvers.get("two.com")?.(lookupResult("two.com", "failed", { errorCode: "blocked" }));
    resolvers.get("three.com")?.(lookupResult("three.com", "timeout", { errorCode: "timeout" }));
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(calls).toHaveLength(4);
    resolvers.get("four.com")?.(lookupResult("four.com", "registered"));
    const done = await waitForJob(manager, created.id);
    expect(done.summary).toEqual({
      total: 4,
      completed: 4,
      queued: 0,
      running: 0,
      registered: 2,
      notRegistered: 0,
      invalid: 0,
      timeout: 1,
      failed: 1,
      cached: 0,
    });
  });

  it("counts cache hits and passes cache hits through to items", async () => {
    const { manager, calls } = createManager(async (domain) =>
      lookupResult(domain, "registered", { cached: domain === "cached.com" }),
    );
    const created = manager.createJob(["cached.com", "fresh.com"]);
    const done = await waitForJob(manager, created.id);
    expect(done.summary.cached).toBe(1);
    expect(done.items.find((item) => item.domain === "cached.com")?.cached).toBe(true);
    expect(calls.every((call) => call.options?.forceRefresh === false)).toBe(true);
  });

  it("retries only failed and timeout items with forceRefresh and clears cached counts", async () => {
    const modes = new Map<string, "first" | "second">();
    const { manager, calls } = createManager(async (domain) => {
      if (domain === "fail.com") {
        return modes.get(domain) === "second"
          ? lookupResult(domain, "registered", { registrar: "Fixed Registrar" })
          : lookupResult(domain, "failed", { errorCode: "blocked" });
      }
      if (domain === "slow.com") {
        return modes.get(domain) === "second"
          ? lookupResult(domain, "registered")
          : lookupResult(domain, "timeout", { errorCode: "timeout" });
      }
      if (domain === "free.com") return lookupResult(domain, "not_registered");
      return lookupResult(domain, "registered", { cached: true });
    });

    const created = manager.createJob(["ok.com", "fail.com", "slow.com", "free.com"]);
    const firstRun = await waitForJob(manager, created.id);
    expect(firstRun.summary).toMatchObject({
      total: 4,
      completed: 4,
      registered: 1,
      notRegistered: 1,
      timeout: 1,
      failed: 1,
      cached: 1,
    });
    expect(calls.filter((call) => call.domain === "ok.com")).toHaveLength(1);

    modes.set("fail.com", "second");
    modes.set("slow.com", "second");
    const retrying = manager.retry(created.id);
    expect(retrying.status).toBe("running");
    expect(retrying.items.filter((item) => item.status === "queued")).toHaveLength(2);
    expect(retrying.items.find((item) => item.domain === "ok.com")?.status).toBe("registered");
    const secondRun = await waitForJob(manager, created.id);
    expect(secondRun.summary).toEqual({
      total: 4,
      completed: 4,
      queued: 0,
      running: 0,
      registered: 3,
      notRegistered: 1,
      invalid: 0,
      timeout: 0,
      failed: 0,
      cached: 1,
    });
    expect(secondRun.items.find((item) => item.domain === "fail.com")).toMatchObject({
      status: "registered",
      registrar: "Fixed Registrar",
    });
    const retryCalls = calls.filter((call) => call.options?.forceRefresh === true);
    expect(retryCalls.map((call) => call.domain).sort()).toEqual(["fail.com", "slow.com"]);
    expect(calls.filter((call) => call.domain === "ok.com")).toHaveLength(1);
    expect(calls.filter((call) => call.domain === "free.com")).toHaveLength(1);

    const noneLeft = expectHttpError(() => manager.retry(created.id));
    expect(noneLeft.statusCode).toBe(409);
    expect(noneLeft.code).toBe("NO_RETRYABLE_ITEMS");
    const missing = expectHttpError(() => manager.retry("missing"));
    expect(missing.statusCode).toBe(404);
    expect(missing.code).toBe("NOT_FOUND");
  });

  it("retries only the requested eligible domains and rejects unknown or non-retryable subsets", async () => {
    const modes = new Map<string, "first" | "second">([
      ["fail.com", "first"],
      ["slow.com", "first"],
    ]);
    const { manager, calls } = createManager(async (domain) => {
      if (domain === "fail.com") {
        if (modes.get(domain) === "first") return lookupResult(domain, "failed");
        return lookupResult(domain, "registered");
      }
      if (domain === "slow.com") {
        if (modes.get(domain) === "first") {
          return lookupResult(domain, "timeout", { errorCode: "timeout" });
        }
        return lookupResult(domain, "registered");
      }
      return lookupResult(domain, "registered");
    });
    const created = manager.createJob(["ok.com", "fail.com", "slow.com"]);
    await waitForJob(manager, created.id);

    const unknown = expectHttpError(() => manager.retry(created.id, ["missing.com"]));
    expect(unknown.statusCode).toBe(400);
    expect(unknown.code).toBe("VALIDATION_ERROR");

    const mixed = expectHttpError(() => manager.retry(created.id, ["fail.com", "ok.com"]));
    expect(mixed.statusCode).toBe(409);
    expect(mixed.code).toBe("NO_RETRYABLE_ITEMS");
    expect(manager.get(created.id)?.items.find((item) => item.domain === "fail.com")?.status).toBe(
      "failed",
    );

    modes.set("fail.com", "second");
    modes.set("slow.com", "second");
    const retrying = manager.retry(created.id, ["fail.com"]);
    expect(retrying.status).toBe("running");
    expect(retrying.items.find((item) => item.domain === "fail.com")?.status).toBe("queued");
    expect(retrying.items.find((item) => item.domain === "slow.com")?.status).toBe("timeout");
    expect(retrying.items.find((item) => item.domain === "ok.com")?.status).toBe("registered");
    const afterFirstRetry = await waitForJob(manager, created.id);
    expect(afterFirstRetry.summary).toMatchObject({
      total: 3,
      registered: 2,
      timeout: 1,
      failed: 0,
    });
    const retryCalls = calls.filter((call) => call.options?.forceRefresh === true);
    expect(retryCalls.map((call) => call.domain)).toEqual(["fail.com"]);
    expect(calls.filter((call) => call.domain === "ok.com")).toHaveLength(1);

    const secondRetry = manager.retry(created.id, ["slow.com"]);
    expect(secondRetry.status).toBe("running");
    const done = await waitForJob(manager, created.id);
    expect(done.summary).toMatchObject({
      total: 3,
      registered: 3,
      timeout: 0,
      failed: 0,
    });
    expect(
      calls.filter((call) => call.options?.forceRefresh === true).map((call) => call.domain),
    ).toEqual(["fail.com", "slow.com"]);
  });

  it("maps provider throws to failed items without failing the job", async () => {
    const { manager } = createManager(async (domain) => {
      if (domain === "boom.com") throw new Error("unexpected");
      return lookupResult(domain, "registered");
    });
    const created = manager.createJob(["boom.com", "ok.com"]);
    const done = await waitForJob(manager, created.id);
    expect(done.status).toBe("completed");
    expect(done.summary).toMatchObject({ total: 2, completed: 2, failed: 1, registered: 1 });
    expect(done.items.find((item) => item.domain === "boom.com")).toMatchObject({
      status: "failed",
      errorCode: "INTERNAL_LOOKUP_ERROR",
    });
  });

  it("aborts in-flight lookups and stops scheduling on dispose", async () => {
    let observedSignal: AbortSignal | undefined;
    let release: () => void = () => undefined;
    const { manager, calls } = createManager(
      async (domain, options) => {
        observedSignal = options?.signal;
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        return lookupResult(domain, "registered");
      },
      { concurrency: 1 },
    );
    const created = manager.createJob(["one.com", "two.com", "three.com"]);
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(calls).toHaveLength(1);
    const disposing = manager.dispose();
    expect(observedSignal?.aborted).toBe(true);
    release();
    await disposing;
    expect(calls).toHaveLength(1);
    expect(manager.get(created.id)?.status).toBe("running");
  });

  it("reads dynamic concurrency, records item start times and preserves concurrency on retry", async () => {
    const resolvers = new Map<string, (result: WhoisLookupResult) => void>();
    const attempts = new Map<string, number>();
    let configured = 3;
    const inserted: WhoisJob[] = [];
    const savedItems: Array<{ position: number; status: string; startedAt: string | null }> = [];
    const savedJobs: WhoisJob[] = [];
    const history = {
      insertJob(job: WhoisJob) {
        inserted.push(structuredClone(job));
      },
      saveItem(job: WhoisJob, position: number, item: WhoisJob["items"][number]) {
        savedItems.push({ position, status: item.status, startedAt: item.startedAt });
        savedJobs.push(structuredClone(job));
      },
      saveJob(job: WhoisJob) {
        savedJobs.push(structuredClone(job));
      },
    };
    const { manager, calls } = createManager(
      (domain) =>
        new Promise<WhoisLookupResult>((resolve) => {
          attempts.set(domain, (attempts.get(domain) ?? 0) + 1);
          if (domain === "fail.com" && (attempts.get(domain) ?? 0) === 1) {
            resolve(lookupResult(domain, "failed", { errorCode: "blocked" }));
            return;
          }
          if (domain === "fail.com" || domain === "ok.com") {
            resolve(lookupResult(domain, "registered"));
            return;
          }
          resolvers.set(domain, resolve);
        }),
      { concurrencyProvider: () => configured, history },
    );

    const created = manager.createJob(["a.com", "b.com", "c.com", "d.com"]);
    expect(created.concurrency).toBe(3);
    expect(inserted[0]).toMatchObject({ concurrency: 3, status: "running" });
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(calls.map((call) => call.domain)).toEqual(["a.com", "b.com", "c.com"]);
    const runningSnapshot = manager.get(created.id);
    expect(runningSnapshot?.summary).toMatchObject({ total: 4, queued: 1, running: 3 });
    expect(
      runningSnapshot?.items
        .filter((item) => item.status === "running")
        .every((item) => typeof item.startedAt === "string"),
    ).toBe(true);
    expect(savedItems.some((entry) => entry.status === "running" && entry.startedAt !== null)).toBe(
      true,
    );

    configured = 1;
    resolvers.get("a.com")?.(lookupResult("a.com", "registered"));
    for (let attempt = 0; attempt < 100 && !resolvers.has("d.com"); attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 1));
    }
    expect(calls).toHaveLength(4);
    resolvers.get("b.com")?.(lookupResult("b.com", "registered"));
    resolvers.get("c.com")?.(lookupResult("c.com", "registered"));
    resolvers.get("d.com")?.(lookupResult("d.com", "registered"));
    const done = await waitForJob(manager, created.id);
    expect(done.concurrency).toBe(3);
    expect(done.items.every((item) => typeof item.startedAt === "string")).toBe(true);
    expect(savedJobs.some((job) => job.status === "completed")).toBe(true);

    const retrySource = manager.createJob(["fail.com", "ok.com"]);
    expect(retrySource.concurrency).toBe(1);
    const firstRun = await waitForJob(manager, retrySource.id);
    expect(firstRun.items.find((item) => item.domain === "fail.com")?.status).toBe("failed");
    configured = 4;
    const retrying = manager.retry(retrySource.id);
    expect(retrying.concurrency).toBe(1);
    expect(retrying.items.find((item) => item.domain === "fail.com")).toMatchObject({
      status: "queued",
      startedAt: null,
    });
    const secondRun = await waitForJob(manager, retrySource.id);
    expect(secondRun.concurrency).toBe(1);
    expect(secondRun.items.find((item) => item.domain === "fail.com")?.status).toBe("registered");
  });

  it("keeps the job running when history persistence fails", async () => {
    const errors: string[] = [];
    const brokenHistory = {
      insertJob() {
        throw new Error("history unavailable");
      },
      saveItem() {
        throw new Error("history unavailable");
      },
      saveJob() {
        throw new Error("history unavailable");
      },
    };
    const { manager } = createManager(async (domain) => lookupResult(domain, "registered"), {
      history: brokenHistory,
      onHistoryError: (_error, jobId) => errors.push(jobId),
    });
    const created = manager.createJob(["ok.com"]);
    const done = await waitForJob(manager, created.id);
    expect(done.status).toBe("completed");
    expect(done.summary.registered).toBe(1);
    expect(errors.length).toBeGreaterThan(0);
  });
});
