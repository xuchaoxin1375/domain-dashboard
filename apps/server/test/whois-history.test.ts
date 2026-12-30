import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  DEFAULT_WHOIS_CONCURRENCY,
  type WhoisBatchItem,
  type WhoisJob,
} from "@domain-dashboard/shared";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { closeDatabase, openDatabase } from "../src/db/client.js";
import { runMigrations } from "../src/db/migrations.js";
import { HttpError } from "../src/http/errors.js";
import { WhoisHistoryStore } from "../src/whois/history.js";
import { summarizeWhoisItems, WHOIS_INTERRUPTED_MESSAGE } from "../src/whois/model.js";

const dir = mkdtempSync(path.join(tmpdir(), "domain-dashboard-whois-history-"));
let dbCounter = 0;

function openTestDatabase() {
  const database = openDatabase(path.join(dir, `history-${++dbCounter}.sqlite`));
  runMigrations(database);
  return database;
}

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

afterEach(() => {
  // Each test closes its own database in a finally block.
});

function makeItem(
  domain: string,
  status: WhoisBatchItem["status"],
  overrides: Partial<WhoisBatchItem> = {},
): WhoisBatchItem {
  return {
    domain,
    status,
    source: status === "registered" || status === "not_registered" ? "rdap" : null,
    tld: "com",
    unicodeName: null,
    punycodeName: null,
    registry: "Example Registry",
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
    errorCode: null,
    errorMessage: null,
    warnings: [],
    fetchedAt: status === "queued" || status === "running" ? null : "2026-12-20T08:00:01.000Z",
    durationMs: 100,
    cached: false,
    startedAt: status === "queued" ? null : "2026-12-20T08:00:00.000Z",
    ...overrides,
  };
}

function makeJob(id: string, items: WhoisBatchItem[], overrides: Partial<WhoisJob> = {}): WhoisJob {
  const status = overrides.status ?? "completed";
  return {
    id,
    status,
    concurrency: 2,
    createdAt: "2026-12-20T08:00:00.000Z",
    startedAt: "2026-12-20T08:00:00.000Z",
    finishedAt:
      status === "running"
        ? null
        : status === "interrupted"
          ? "2026-12-20T08:00:05.000Z"
          : "2026-12-20T08:00:03.000Z",
    summary: summarizeWhoisItems(items),
    items,
    ...overrides,
  };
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

describe("WhoisHistoryStore", () => {
  it("lists selection ids across all matching history jobs without pagination caps", () => {
    const database = openTestDatabase();
    try {
      const store = new WhoisHistoryStore(database);
      store.insertJob(
        makeJob("job-old", [makeItem("alpha.com", "registered")], {
          createdAt: "2026-12-20T08:00:01.000Z",
        }),
      );
      store.insertJob(
        makeJob("job-mid", [makeItem("beta.com", "registered")], {
          createdAt: "2026-12-20T08:00:02.000Z",
        }),
      );
      store.insertJob(
        makeJob("job-running", [makeItem("gamma.com", "running")], {
          status: "running",
          createdAt: "2026-12-20T08:00:03.000Z",
        }),
      );

      expect(store.listSelection({})).toEqual({
        ids: ["job-running", "job-mid", "job-old"],
        total: 3,
      });
      expect(store.listSelection({ status: "completed" })).toEqual({
        ids: ["job-mid", "job-old"],
        total: 2,
      });
      expect(store.listSelection({ q: "BETA.COM" })).toEqual({
        ids: ["job-mid"],
        total: 1,
      });
      expect(store.listSelection({ q: "missing.com" })).toEqual({ ids: [], total: 0 });

      expect(
        store.listExistingIds(["missing", "job-mid", "job-old", "job-mid", "job-running"]),
      ).toEqual({ ids: ["job-mid", "job-old", "job-running"], total: 3 });
      const largeMissing = [
        ...Array.from({ length: 600 }, (_, index) => `missing-${index}`),
        "job-old",
      ];
      expect(store.listExistingIds(largeMissing)).toEqual({ ids: ["job-old"], total: 1 });
      expect(store.get("job-old")).not.toBeNull();
      expect(store.get("job-running")).not.toBeNull();
    } finally {
      closeDatabase(database);
    }
  });

  it("persists structured jobs without raw responses and reads ordered details", () => {
    const database = openTestDatabase();
    try {
      const store = new WhoisHistoryStore(database);
      const job = makeJob("job-a", [
        makeItem("first.com", "registered", {
          raw: { format: "rdap_json", text: "secret raw" },
        } as never),
        makeItem("second.com", "invalid", {
          startedAt: null,
          fetchedAt: null,
          errorCode: "INVALID_DOMAIN",
          errorMessage: "域名格式无效或不是可注册域名。",
        }),
      ]);
      store.insertJob(job);
      const rawRow = database.sqlite
        .prepare("SELECT item_json FROM whois_job_items WHERE job_id = ? ORDER BY position")
        .get("job-a") as { item_json: string };
      expect(rawRow.item_json).not.toContain("secret raw");
      expect(rawRow.item_json).not.toContain('"raw"');

      const loaded = store.get("job-a");
      expect(loaded).toMatchObject({
        id: "job-a",
        concurrency: 2,
        status: "completed",
      });
      expect(loaded?.items.map((item) => item.domain)).toEqual(["first.com", "second.com"]);
      expect(Object.hasOwn(loaded?.items[0] ?? {}, "raw")).toBe(false);
      expect(loaded?.items[1]).toMatchObject({ startedAt: null, status: "invalid" });
    } finally {
      closeDatabase(database);
    }
  });

  it("lists with pagination, ordering, status filter and literal wildcard search", () => {
    const database = openTestDatabase();
    try {
      const store = new WhoisHistoryStore(database);
      store.insertJob(
        makeJob("job-1", [makeItem("alpha.com", "registered")], {
          createdAt: "2026-12-20T08:00:00.000Z",
        }),
      );
      store.insertJob(
        makeJob("job-2", [makeItem("beta.com", "failed"), makeItem("gamma.com", "timeout")], {
          status: "interrupted",
          createdAt: "2026-12-20T09:00:00.000Z",
        }),
      );
      store.insertJob(
        makeJob("job-3", [makeItem("a_b.com", "registered"), makeItem("running.com", "running")], {
          status: "running",
          createdAt: "2026-12-20T10:00:00.000Z",
          finishedAt: null,
        }),
      );

      expect(store.list({ page: 1, pageSize: 20 })).toMatchObject({
        total: 3,
        page: 1,
        pageSize: 20,
      });
      expect(store.list({ page: 1, pageSize: 20 }).items.map((item) => item.id)).toEqual([
        "job-3",
        "job-2",
        "job-1",
      ]);
      expect(store.list({ page: 1, pageSize: 2 })).toMatchObject({ total: 3, page: 1 });
      expect(store.list({ page: 2, pageSize: 2 }).items.map((item) => item.id)).toEqual(["job-1"]);
      expect(store.list({ page: 1, pageSize: 20, status: "interrupted" }).items).toHaveLength(1);
      expect(store.list({ page: 1, pageSize: 20, q: "BETA" }).items.map((item) => item.id)).toEqual(
        ["job-2"],
      );
      expect(
        store.list({ page: 1, pageSize: 20, q: "job-3" }).items.map((item) => item.id),
      ).toEqual(["job-3"]);
      expect(store.list({ page: 1, pageSize: 20, q: "_" }).items.map((item) => item.id)).toEqual([
        "job-3",
      ]);
      expect(store.list({ page: 1, pageSize: 20, q: "%" }).items).toHaveLength(0);
    } finally {
      closeDatabase(database);
    }
  });

  it("guards running records on delete, batch delete and clear all in transactions", () => {
    const database = openTestDatabase();
    try {
      const store = new WhoisHistoryStore(database);
      store.insertJob(makeJob("done-1", [makeItem("done-one.com", "registered")]));
      store.insertJob(
        makeJob("done-2", [makeItem("done-two.com", "failed")], {
          finishedAt: "2026-12-20T08:10:00.000Z",
        }),
      );
      store.insertJob(
        makeJob("active", [makeItem("active.com", "running")], {
          status: "running",
          finishedAt: null,
        }),
      );

      const deleteActive = expectHttpError(() => store.delete("active"));
      expect(deleteActive.statusCode).toBe(409);
      expect(deleteActive.code).toBe("WHOIS_JOB_RUNNING");
      expect(deleteActive.details).toEqual({ jobId: "active" });

      const deleteBatchActive = expectHttpError(() => store.deleteBatch(["done-1", "active"]));
      expect(deleteBatchActive.statusCode).toBe(409);
      expect(store.get("done-1")).not.toBeNull();

      const clearActive = expectHttpError(() => store.clearAll());
      expect(clearActive.statusCode).toBe(409);
      expect(clearActive.details).toEqual({ jobId: "active" });

      const missing = expectHttpError(() => store.delete("missing"));
      expect(missing.statusCode).toBe(404);

      expect(store.delete("done-1")).toBe(1);
      expect(store.get("done-1")).toBeNull();
      expect(store.deleteBatch(["done-2", "missing"])).toBe(1);
      expect(store.get("done-2")).toBeNull();

      expect(expectHttpError(() => store.clearAll()).statusCode).toBe(409);
      store.recoverInterrupted();
      store.insertJob(makeJob("done-3", [makeItem("done-three.com", "registered")]));
      expect(store.clearAll()).toBe(2);
      expect(store.list({ page: 1, pageSize: 20 }).items).toEqual([]);
    } finally {
      closeDatabase(database);
    }
  });

  it("recovers interrupted running jobs with failed unfinished items and recomputed summary", () => {
    const database = openTestDatabase();
    try {
      const store = new WhoisHistoryStore(database);
      const job = makeJob(
        "running-job",
        [
          makeItem("done.com", "registered"),
          makeItem("running.com", "running"),
          makeItem("queued.com", "queued", { startedAt: null, fetchedAt: null, durationMs: 0 }),
        ],
        { status: "running", finishedAt: null },
      );
      store.insertJob(job);

      expect(store.recoverInterrupted(Date.parse("2026-12-20T09:00:00.000Z"))).toBe(1);
      const recovered = store.get("running-job");
      expect(recovered?.status).toBe("interrupted");
      expect(recovered?.finishedAt).toBe("2026-12-20T09:00:00.000Z");
      expect(recovered?.summary).toMatchObject({
        total: 3,
        completed: 3,
        running: 0,
        queued: 0,
        registered: 1,
        failed: 2,
      });
      expect(recovered?.items[0]).toMatchObject({ status: "registered" });
      expect(recovered?.items[1]).toMatchObject({
        status: "failed",
        errorCode: "INTERRUPTED",
        errorMessage: WHOIS_INTERRUPTED_MESSAGE,
        fetchedAt: null,
        durationMs: 0,
      });
      expect(recovered?.items[2]).toMatchObject({
        status: "failed",
        errorCode: "INTERRUPTED",
        startedAt: null,
        errorMessage: WHOIS_INTERRUPTED_MESSAGE,
      });
      expect(store.recoverInterrupted(Date.parse("2026-12-20T10:00:00.000Z"))).toBe(0);
    } finally {
      closeDatabase(database);
    }
  });

  it("updates items and job summaries during progress and retries", () => {
    const database = openTestDatabase();
    try {
      const store = new WhoisHistoryStore(database);
      const items = [makeItem("queued.com", "queued", { startedAt: null, fetchedAt: null })];
      const job = makeJob("progress", items, { status: "running", finishedAt: null });
      store.insertJob(job);
      expect(store.list({ page: 1, pageSize: 20, status: "running" }).total).toBe(1);

      items[0] = makeItem("queued.com", "running");
      job.summary = summarizeWhoisItems(items);
      store.saveItem(job, 0, items[0]);
      expect(store.get("progress")?.items[0]).toMatchObject({ status: "running" });
      expect(store.list({ page: 1, pageSize: 20 }).items[0]?.summary.running).toBe(1);

      items[0] = makeItem("queued.com", "registered");
      job.status = "completed";
      job.finishedAt = "2026-12-20T08:00:04.000Z";
      job.summary = summarizeWhoisItems(items);
      store.saveItem(job, 0, items[0]);
      store.saveJob(job);
      const completed = store.get("progress");
      expect(completed).toMatchObject({ status: "completed", summary: { registered: 1 } });
      if (!completed) throw new Error("Expected completed history record");

      const retryJob = {
        ...completed,
        status: "running" as const,
        finishedAt: null,
      };
      items[0] = makeItem("queued.com", "failed", { errorCode: "blocked" });
      retryJob.summary = summarizeWhoisItems(items);
      store.saveItem(retryJob, 0, items[0]);
      store.saveJob(retryJob);
      expect(store.get("progress")?.status).toBe("running");

      items[0] = makeItem("queued.com", "queued", { startedAt: null, fetchedAt: null });
      retryJob.summary = summarizeWhoisItems(items);
      store.saveItem(retryJob, 0, items[0]);
      expect(store.get("progress")?.items[0]).toMatchObject({ status: "queued", startedAt: null });
    } finally {
      closeDatabase(database);
    }
  });
});

describe("WHOIS default concurrency", () => {
  it("keeps the documented default", () => {
    expect(DEFAULT_WHOIS_CONCURRENCY).toBe(2);
  });
});
