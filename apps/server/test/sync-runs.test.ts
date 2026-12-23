import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createImportedLiveAccount } from "../src/accounts/live.js";
import { buildApp } from "../src/app.js";
import type { AppConfig } from "../src/config.js";
import { type AppDatabase, closeDatabase, openDatabase } from "../src/db/client.js";
import { createMockAccount } from "../src/services/seed.js";

let spaceshipDelayMs = 0;
const failingSpaceshipKeys = new Set<string>();
const spaceshipRequestCounts = new Map<string, number>();
const failingHostingerDomains = new Set<string>();

function spaceshipItem(name: string) {
  return {
    name,
    unicodeName: null,
    isPremium: false,
    autoRenew: true,
    registrationDate: "2020-01-01T00:00:00.000Z",
    expirationDate: "2027-12-14T00:00:00.000Z",
    lifecycleStatus: "registered",
    verificationStatus: "success",
    eppStatuses: [],
    suspensions: [],
    privacyProtection: { level: "high", contactForm: true },
    nameservers: { provider: "custom", hosts: ["ns1.old.example", "ns2.old.example"] },
  };
}

function hostingerListItem(domain: string) {
  return {
    id: 1,
    domain,
    type: "domain",
    status: "active",
    created_at: "2020-01-01T00:00:00.000Z",
    expires_at: "2027-12-14T00:00:00.000Z",
    verification: null,
    folders: [],
  };
}

function hostingerDetail(domain: string) {
  return {
    domain,
    status: "active",
    message: null,
    is_privacy_protection_allowed: true,
    is_privacy_protected: true,
    is_lockable: true,
    is_locked: false,
    name_servers: { ns1: "ns1.old.example", ns2: "ns2.old.example" },
    child_name_servers: null,
    domain_contacts: {},
    created_at: "2020-01-01T00:00:00.000Z",
    updated_at: "2026-12-14T00:00:00.000Z",
    expires_at: "2027-12-14T00:00:00.000Z",
    registered_at: "2020-01-01T00:00:00.000Z",
    contact_verification: null,
    "60_days_lock_expires_at": null,
  };
}

function json(response: import("node:http").ServerResponse, status: number, body: unknown) {
  response.statusCode = status;
  response.setHeader("content-type", "application/json");
  response.end(JSON.stringify(body));
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const stubServer: Server = createServer((request, response) => {
  const url = new URL(request.url ?? "/", "http://localhost");
  if (url.pathname === "/spaceship/domains") {
    const key = String(request.headers["x-api-key"] ?? "");
    spaceshipRequestCounts.set(key, (spaceshipRequestCounts.get(key) ?? 0) + 1);
    if (failingSpaceshipKeys.has(key)) {
      json(response, 401, { detail: "unauthorized" });
      return;
    }
    const items = [spaceshipItem(`${key}-one.com`), spaceshipItem(`${key}-two.com`)];
    const body = { items, total: items.length };
    if (spaceshipDelayMs > 0) {
      setTimeout(() => json(response, 200, body), spaceshipDelayMs);
    } else {
      json(response, 200, body);
    }
    return;
  }
  if (url.pathname === "/hostinger/api/domains/v1/portfolio") {
    json(response, 200, [
      hostingerListItem("hostinger-one.com"),
      hostingerListItem("hostinger-two.com"),
    ]);
    return;
  }
  if (url.pathname.startsWith("/hostinger/api/domains/v1/portfolio/")) {
    const domain = decodeURIComponent(url.pathname.split("/").at(-1) ?? "");
    if (failingHostingerDomains.has(domain)) {
      json(response, 404, { message: "Domain detail unavailable." });
      return;
    }
    json(response, 200, hostingerDetail(domain));
    return;
  }
  json(response, 404, { message: "not found" });
});

const dir = mkdtempSync(path.join(tmpdir(), "domain-dashboard-sync-runs-"));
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
let database: AppDatabase;
let cookie = "";
let csrf = "";
let key1AccountId = "";
let key2AccountId = "";
let hostingerAccountId = "";

function getHeaders(): Record<string, string> {
  return { cookie };
}

function writeHeaders(): Record<string, string> {
  return { cookie, "x-csrf-token": csrf };
}

async function pollRun(
  id: string,
  predicate: (run: SyncRunBody) => boolean,
  timeoutMs = 5000,
): Promise<SyncRunBody> {
  const deadline = Date.now() + timeoutMs;
  let last: SyncRunBody | null = null;
  while (Date.now() < deadline) {
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/sync-runs/${id}`,
      headers: getHeaders(),
    });
    expect(response.statusCode).toBe(200);
    last = response.json() as SyncRunBody;
    if (predicate(last)) return last;
    await sleep(25);
  }
  throw new Error(`sync run did not reach expected state: ${JSON.stringify(last)}`);
}

async function setSyncPaused(accountId: string, syncPaused: boolean) {
  const response = await app.inject({
    method: "POST",
    url: "/api/v1/accounts/sync-paused",
    headers: writeHeaders(),
    payload: { accountIds: [accountId], paused: syncPaused },
  });
  expect(response.statusCode).toBe(200);
  const body = response.json() as {
    updated: Array<{
      id: string;
      syncPaused: boolean;
      lastErrorCode: string | null;
    }>;
  };
  return body.updated[0] as {
    id: string;
    syncPaused: boolean;
    lastErrorCode: string | null;
  };
}

async function getAccount(accountId: string) {
  const response = await app.inject({
    method: "GET",
    url: "/api/v1/accounts",
    headers: getHeaders(),
  });
  expect(response.statusCode).toBe(200);
  return (
    response.json() as {
      items: Array<{
        id: string;
        status: string;
        syncPaused: boolean;
        lastErrorCode: string | null;
        lastListSyncAt: string | null;
      }>;
    }
  ).items.find((item) => item.id === accountId);
}

interface SyncRunItemBody {
  accountId: string;
  provider: string;
  status: string;
  skipReason: "paused" | "auth_blocked" | "fresh" | null;
  progress: {
    phase: string;
    processed: number;
    total: number | null;
    current: string | null;
    detail: string | null;
  } | null;
  stats: {
    pages: number;
    listRequests: number;
    detailRequests: number;
    detailTargets: number;
    detailFailures: number;
    listOnly: number;
  };
  events: Array<{ at: string; level: string; message: string }>;
  error: string | null;
  domainCount: number | null;
  lastListSyncAt: string | null;
}

interface SyncRunBody {
  id: string;
  status: string;
  cancelRequested: boolean;
  force: boolean;
  skipFreshMinutes: number;
  summary: {
    total: number;
    queued: number;
    running: number;
    succeeded: number;
    failed: number;
    cancelled: number;
    skipped: number;
  };
  lanes: Array<{
    provider: string;
    concurrency: number;
    total: number;
    queued: number;
    running: number;
    succeeded: number;
    failed: number;
    cancelled: number;
    skipped: number;
  }>;
  items: SyncRunItemBody[];
}

beforeAll(async () => {
  await new Promise<void>((resolve) => stubServer.listen(0, "127.0.0.1", resolve));
  const address = stubServer.address();
  if (!address || typeof address === "string") throw new Error("No stub server address");
  const base = `http://127.0.0.1:${address.port}`;
  process.env.SPACESHIP_API_BASE = `${base}/spaceship`;
  process.env.HOSTINGER_API_BASE = `${base}/hostinger`;
  process.env.HOSTINGER_DETAIL_DELAY_MS = "5";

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

  async function createAccount(provider: string, label: string, apiKey: string, apiSecret: string) {
    return createImportedLiveAccount(database, config, {
      provider: provider as "spaceship" | "hostinger",
      label,
      credentials: { apiKey, apiSecret },
    }).id;
  }

  key1AccountId = await createAccount("spaceship", "Space One", "key1", "secret1");
  key2AccountId = await createAccount("spaceship", "Space Two", "key2", "secret2");
  await createAccount("spaceship", "Space Three", "key3", "secret3");
  hostingerAccountId = await createAccount("hostinger", "Host One", "token-1", "");
});

afterAll(async () => {
  await app.close();
  closeDatabase(database);
  delete process.env.SPACESHIP_API_BASE;
  delete process.env.HOSTINGER_API_BASE;
  delete process.env.HOSTINGER_DETAIL_DELAY_MS;
  await new Promise<void>((resolve, reject) =>
    stubServer.close((error) => (error ? reject(error) : resolve())),
  );
  rmSync(dir, { recursive: true, force: true });
});

describe("sync runs", () => {
  it("returns no current run initially", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/sync-runs/current",
      headers: getHeaders(),
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ run: null });
  });

  it("runs all live accounts in provider lanes with progress details and completes", async () => {
    spaceshipDelayMs = 250;
    process.env.HOSTINGER_DETAIL_DELAY_MS = "120";
    const start = await app.inject({
      method: "POST",
      url: "/api/v1/sync-runs",
      headers: writeHeaders(),
      payload: {},
    });
    expect(start.statusCode).toBe(202);
    const started = start.json() as SyncRunBody;
    expect(started.status).toBe("running");
    expect(started.force).toBe(false);
    expect(started.items).toHaveLength(4);
    expect(started.skipFreshMinutes).toBe(0);

    const sawLanes = await pollRun(
      started.id,
      (run) => {
        const host = run.items.find((item) => item.accountId === hostingerAccountId);
        const spaceshipRunning = run.items.filter(
          (item) => item.provider === "spaceship" && item.status === "running",
        );
        return (
          host?.status === "running" &&
          host.progress?.detail?.includes("读取详情") === true &&
          spaceshipRunning.length === 3
        );
      },
      4000,
    );
    expect(sawLanes.status).toBe("running");
    expect(sawLanes.lanes.find((lane) => lane.provider === "spaceship")?.running).toBe(3);
    expect(sawLanes.lanes.find((lane) => lane.provider === "hostinger")?.running).toBe(1);

    const completed = await pollRun(started.id, (run) => run.status !== "running");
    spaceshipDelayMs = 0;
    process.env.HOSTINGER_DETAIL_DELAY_MS = "5";
    expect(completed.status).toBe("completed");
    expect(completed.summary).toMatchObject({
      total: 4,
      succeeded: 4,
      failed: 0,
      cancelled: 0,
      skipped: 0,
    });
    expect(completed.items.every((item) => item.domainCount === 2)).toBe(true);
    expect(completed.cancelRequested).toBe(false);

    const spaceshipLane = completed.lanes.find((lane) => lane.provider === "spaceship");
    const hostingerLane = completed.lanes.find((lane) => lane.provider === "hostinger");
    expect(spaceshipLane).toMatchObject({ concurrency: 3, total: 3, succeeded: 3 });
    expect(hostingerLane).toMatchObject({ concurrency: 1, total: 1, succeeded: 1 });

    const hostinger = completed.items.find((item) => item.accountId === hostingerAccountId);
    expect(hostinger?.stats).toMatchObject({
      pages: 1,
      listRequests: 1,
      detailRequests: 2,
      detailTargets: 2,
      detailFailures: 0,
      listOnly: 0,
    });
    expect(hostinger?.events.some((event) => event.message.includes("写入 2 条域名"))).toBe(true);
    expect(hostinger?.lastListSyncAt).toBeTruthy();
    const spaceship = completed.items.find((item) => item.provider === "spaceship");
    expect(spaceship?.stats).toMatchObject({
      pages: 1,
      listRequests: 1,
      detailTargets: 0,
    });

    const current = await app.inject({
      method: "GET",
      url: "/api/v1/sync-runs/current",
      headers: getHeaders(),
    });
    expect((current.json() as { run: SyncRunBody }).run.id).toBe(started.id);
    expect((current.json() as { run: SyncRunBody }).run.status).toBe("completed");
  });

  it("uses the saved full refresh threshold by default and keeps explicit overrides", async () => {
    const update = await app.inject({
      method: "PATCH",
      url: "/api/v1/settings",
      headers: writeHeaders(),
      payload: { sync: { skipFreshMinutes: 60 } },
    });
    expect(update.statusCode).toBe(200);
    expect(update.json()).toEqual({
      sync: { skipFreshMinutes: 60 },
      domains: { ignoreAuthFailedAccounts: true },
      lists: { defaultPageSize: 50 },
      whois: { concurrency: 2 },
      accounts: {
        directory: path.join(dir, "domain_accounts"),
        prefillMissingProfileFromConfig: true,
      },
    });

    const beforeSpaceshipRequests = new Map(spaceshipRequestCounts);
    const start = await app.inject({
      method: "POST",
      url: "/api/v1/sync-runs",
      headers: writeHeaders(),
      payload: {},
    });
    expect(start.statusCode).toBe(202);
    const started = start.json() as SyncRunBody;
    expect(started.skipFreshMinutes).toBe(60);
    const skipped = await pollRun(started.id, (run) => run.status !== "running");
    expect(skipped.status).toBe("completed");
    expect(skipped.skipFreshMinutes).toBe(60);
    expect(skipped.summary).toMatchObject({ total: 4, succeeded: 0, skipped: 4 });
    expect(skipped.items.every((item) => item.skipReason === "fresh")).toBe(true);
    expect(spaceshipRequestCounts).toEqual(beforeSpaceshipRequests);

    const overrideStart = await app.inject({
      method: "POST",
      url: "/api/v1/sync-runs",
      headers: writeHeaders(),
      payload: { skipFreshMinutes: 0 },
    });
    expect(overrideStart.statusCode).toBe(202);
    const overrideStarted = overrideStart.json() as SyncRunBody;
    expect(overrideStarted.skipFreshMinutes).toBe(0);
    const overrideFinished = await pollRun(overrideStarted.id, (run) => run.status !== "running");
    expect(overrideFinished.status).toBe("completed");
    expect(overrideFinished.summary).toMatchObject({ total: 4, succeeded: 4, skipped: 0 });

    const forcedStart = await app.inject({
      method: "POST",
      url: "/api/v1/sync-runs",
      headers: writeHeaders(),
      payload: { accountIds: [key1AccountId], skipFreshMinutes: 60 },
    });
    expect(forcedStart.statusCode).toBe(202);
    const forcedStarted = forcedStart.json() as SyncRunBody;
    expect(forcedStarted.force).toBe(true);
    expect(forcedStarted.skipFreshMinutes).toBe(0);
    const forcedFinished = await pollRun(forcedStarted.id, (run) => run.status !== "running");
    expect(forcedFinished.status).toBe("completed");
    expect(forcedFinished.items[0]?.status).toBe("succeeded");

    const reset = await app.inject({
      method: "PATCH",
      url: "/api/v1/settings",
      headers: writeHeaders(),
      payload: { sync: { skipFreshMinutes: 0 } },
    });
    expect(reset.statusCode).toBe(200);
    expect(reset.json()).toEqual({
      sync: { skipFreshMinutes: 0 },
      domains: { ignoreAuthFailedAccounts: true },
      lists: { defaultPageSize: 50 },
      whois: { concurrency: 2 },
      accounts: {
        directory: path.join(dir, "domain_accounts"),
        prefillMissingProfileFromConfig: true,
      },
    });
  });

  it("skips fresh accounts when full refresh threshold is set and forces explicit ids", async () => {
    const beforeSpaceshipRequests = new Map(spaceshipRequestCounts);
    const start = await app.inject({
      method: "POST",
      url: "/api/v1/sync-runs",
      headers: writeHeaders(),
      payload: { skipFreshMinutes: 60 },
    });
    expect(start.statusCode).toBe(202);
    const started = start.json() as SyncRunBody;
    expect(started.skipFreshMinutes).toBe(60);

    const skipped = await pollRun(started.id, (run) => run.status !== "running");
    expect(skipped.status).toBe("completed");
    expect(skipped.skipFreshMinutes).toBe(60);
    expect(skipped.summary).toMatchObject({
      total: 4,
      succeeded: 0,
      failed: 0,
      skipped: 4,
    });
    expect(skipped.items.every((item) => item.status === "skipped")).toBe(true);
    expect(skipped.items.every((item) => item.skipReason === "fresh")).toBe(true);
    expect(
      skipped.items.every((item) => item.events.some((event) => event.message.includes("阈值"))),
    ).toBe(true);
    expect(spaceshipRequestCounts).toEqual(beforeSpaceshipRequests);

    const forcedStart = await app.inject({
      method: "POST",
      url: "/api/v1/sync-runs",
      headers: writeHeaders(),
      payload: { accountIds: [key1AccountId], skipFreshMinutes: 60 },
    });
    expect(forcedStart.statusCode).toBe(202);
    const forcedRun = forcedStart.json() as SyncRunBody;
    expect(forcedRun.skipFreshMinutes).toBe(0);
    const forced = await pollRun(forcedRun.id, (run) => run.status !== "running");
    expect(forced.status).toBe("completed");
    expect(forced.items[0]?.status).toBe("succeeded");
    expect(forced.summary.skipped).toBe(0);
  });

  it("auto-skips auth-blocked and manually paused accounts in full refresh", async () => {
    await setSyncPaused(key1AccountId, false);
    await setSyncPaused(key2AccountId, false);
    const paused = await setSyncPaused(key1AccountId, true);
    expect(paused.syncPaused).toBe(true);

    failingSpaceshipKeys.add("key2");
    const failStart = await app.inject({
      method: "POST",
      url: "/api/v1/sync-runs",
      headers: writeHeaders(),
      payload: { accountIds: [key2AccountId] },
    });
    expect(failStart.statusCode).toBe(202);
    const failRun = failStart.json() as SyncRunBody;
    const failFinished = await pollRun(failRun.id, (run) => run.status !== "running");
    failingSpaceshipKeys.delete("key2");
    expect(failFinished.status).toBe("failed");
    const blockedAccount = await getAccount(key2AccountId);
    expect(blockedAccount?.lastErrorCode).toBe("PROVIDER_AUTH");

    const key2RequestsBefore = spaceshipRequestCounts.get("key2") ?? 0;
    const start = await app.inject({
      method: "POST",
      url: "/api/v1/sync-runs",
      headers: writeHeaders(),
      payload: {},
    });
    expect(start.statusCode).toBe(202);
    const started = start.json() as SyncRunBody;
    const finished = await pollRun(started.id, (run) => run.status !== "running");
    expect(finished.status).toBe("completed");
    expect(finished.summary).toMatchObject({
      total: 4,
      succeeded: 2,
      failed: 0,
      skipped: 2,
    });
    const pausedItem = finished.items.find((item) => item.accountId === key1AccountId);
    const blockedItem = finished.items.find((item) => item.accountId === key2AccountId);
    expect(pausedItem).toMatchObject({ status: "skipped", skipReason: "paused" });
    expect(blockedItem).toMatchObject({ status: "skipped", skipReason: "auth_blocked" });
    expect(pausedItem?.events.some((event) => event.message.includes("跳过全量刷新"))).toBe(true);
    expect(blockedItem?.events.some((event) => event.message.includes("认证失败"))).toBe(true);
    expect(spaceshipRequestCounts.get("key2") ?? 0).toBe(key2RequestsBefore);

    const resumed = await setSyncPaused(key1AccountId, false);
    expect(resumed.syncPaused).toBe(false);
    const cleared = await setSyncPaused(key2AccountId, false);
    expect(cleared.syncPaused).toBe(false);
    expect(cleared.lastErrorCode).toBeNull();
  });

  it("discloses Hostinger detail failures as events without failing the account", async () => {
    failingHostingerDomains.add("hostinger-two.com");
    const start = await app.inject({
      method: "POST",
      url: "/api/v1/sync-runs",
      headers: writeHeaders(),
      payload: { accountIds: [hostingerAccountId] },
    });
    expect(start.statusCode).toBe(202);
    const started = start.json() as SyncRunBody;
    const finished = await pollRun(started.id, (run) => run.status !== "running");
    failingHostingerDomains.clear();
    expect(finished.status).toBe("completed");
    const item = finished.items[0];
    expect(item?.status).toBe("succeeded");
    expect(item?.domainCount).toBe(2);
    expect(item?.stats).toMatchObject({
      detailRequests: 2,
      detailTargets: 2,
      detailFailures: 1,
    });
    expect(
      item?.events.some(
        (event) =>
          event.level === "warn" &&
          event.message.includes("详情读取失败") &&
          event.message.includes("hostinger-two.com"),
      ),
    ).toBe(true);
  });

  it("isolates partial failures per account", async () => {
    failingSpaceshipKeys.add("key2");
    const start = await app.inject({
      method: "POST",
      url: "/api/v1/sync-runs",
      headers: writeHeaders(),
      payload: { accountIds: [key1AccountId, key2AccountId, hostingerAccountId] },
    });
    expect(start.statusCode).toBe(202);
    const started = start.json() as SyncRunBody;
    const finished = await pollRun(started.id, (run) => run.status !== "running");
    failingSpaceshipKeys.clear();
    expect(finished.status).toBe("partial");
    expect(finished.summary).toMatchObject({ total: 3, succeeded: 2, failed: 1 });
    const failed = finished.items.find((item) => item.accountId === key2AccountId);
    expect(failed?.status).toBe("failed");
    expect(failed?.error).toBeTruthy();
  });

  it("rejects overlapping runs and supports cancellation without marking an error", async () => {
    spaceshipDelayMs = 300;
    const start = await app.inject({
      method: "POST",
      url: "/api/v1/sync-runs",
      headers: writeHeaders(),
      payload: { accountIds: [key1AccountId] },
    });
    expect(start.statusCode).toBe(202);
    const started = start.json() as SyncRunBody;

    const overlap = await app.inject({
      method: "POST",
      url: "/api/v1/sync-runs",
      headers: writeHeaders(),
      payload: { accountIds: [key1AccountId] },
    });
    expect(overlap.statusCode).toBe(409);
    expect(overlap.json().error.code).toBe("SYNC_RUN_ACTIVE");
    expect(overlap.json().error.details.runId).toBe(started.id);

    const cancel = await app.inject({
      method: "POST",
      url: `/api/v1/sync-runs/${started.id}/cancel`,
      headers: writeHeaders(),
    });
    expect(cancel.statusCode).toBe(200);
    expect(cancel.json().cancelRequested).toBe(true);

    const finished = await pollRun(started.id, (run) => run.status !== "running");
    spaceshipDelayMs = 0;
    expect(finished.status).toBe("cancelled");
    expect(finished.items[0]?.status).toBe("cancelled");
    expect(finished.items[0]?.error).toBeNull();

    const accounts = await app.inject({
      method: "GET",
      url: "/api/v1/accounts",
      headers: getHeaders(),
    });
    const account = (
      accounts.json() as { items: Array<{ id: string; status: string }> }
    ).items.find((item) => item.id === key1AccountId);
    expect(account?.status).toBe("connected");
  });

  it("marks a run failed when every account fails", async () => {
    failingSpaceshipKeys.add("key1");
    const start = await app.inject({
      method: "POST",
      url: "/api/v1/sync-runs",
      headers: writeHeaders(),
      payload: { accountIds: [key1AccountId] },
    });
    expect(start.statusCode).toBe(202);
    const started = start.json() as SyncRunBody;
    const finished = await pollRun(started.id, (run) => run.status !== "running");
    failingSpaceshipKeys.clear();
    expect(finished.status).toBe("failed");
    expect(finished.summary.failed).toBe(1);
    expect(finished.items[0]?.error).toBeTruthy();
  });

  it("validates requested accounts and missing runs", async () => {
    const missingRun = await app.inject({
      method: "GET",
      url: "/api/v1/sync-runs/does-not-exist",
      headers: getHeaders(),
    });
    expect(missingRun.statusCode).toBe(404);

    const missingCancel = await app.inject({
      method: "POST",
      url: "/api/v1/sync-runs/does-not-exist/cancel",
      headers: writeHeaders(),
    });
    expect(missingCancel.statusCode).toBe(404);

    const invalid = await app.inject({
      method: "POST",
      url: "/api/v1/sync-runs",
      headers: writeHeaders(),
      payload: { accountIds: "not-an-array" },
    });
    expect(invalid.statusCode).toBe(400);

    const missingAccount = await app.inject({
      method: "POST",
      url: "/api/v1/sync-runs",
      headers: writeHeaders(),
      payload: { accountIds: ["missing-account"] },
    });
    expect(missingAccount.statusCode).toBe(404);

    const mockId = createMockAccount(database, {
      provider: "openprovider",
      label: "Mock Account",
      masterKey: config.masterKey,
      credentials: { apiKey: "mock-key", apiSecret: "mock-secret" },
    }).id;
    const mockSync = await app.inject({
      method: "POST",
      url: "/api/v1/sync-runs",
      headers: writeHeaders(),
      payload: { accountIds: [mockId] },
    });
    expect(mockSync.statusCode).toBe(400);
    expect(mockSync.json().error.code).toBe("SYNC_NOT_SUPPORTED");
  });

  it("syncs only the selected providers when force is false", async () => {
    const start = await app.inject({
      method: "POST",
      url: "/api/v1/sync-runs",
      headers: writeHeaders(),
      payload: { providerIds: ["hostinger"], force: false, skipFreshMinutes: 0 },
    });
    expect(start.statusCode).toBe(202);
    const started = start.json() as SyncRunBody;
    expect(started.force).toBe(false);
    expect(started.skipFreshMinutes).toBe(0);
    expect(started.items).toHaveLength(1);
    expect(started.items[0]).toMatchObject({
      accountId: hostingerAccountId,
      provider: "hostinger",
    });

    const finished = await pollRun(started.id, (run) => run.status !== "running");
    expect(finished.status).toBe("completed");
    expect(finished.summary).toMatchObject({ total: 1, succeeded: 1, skipped: 0 });
    expect(finished.items[0]).toMatchObject({ provider: "hostinger", status: "succeeded" });
  });

  it("unions provider and account scopes without duplicate accounts", async () => {
    const start = await app.inject({
      method: "POST",
      url: "/api/v1/sync-runs",
      headers: writeHeaders(),
      payload: {
        providerIds: ["spaceship"],
        accountIds: [hostingerAccountId, key1AccountId, key1AccountId],
        force: true,
      },
    });
    expect(start.statusCode).toBe(202);
    const started = start.json() as SyncRunBody;
    expect(started.force).toBe(true);
    expect(started.skipFreshMinutes).toBe(0);
    expect(started.items).toHaveLength(4);
    expect(new Set(started.items.map((item) => item.accountId)).size).toBe(4);
    expect(started.items.filter((item) => item.provider === "spaceship")).toHaveLength(3);
    expect(started.items.filter((item) => item.provider === "hostinger")).toHaveLength(1);
    expect(started.items.some((item) => item.accountId === hostingerAccountId)).toBe(true);

    const finished = await pollRun(started.id, (run) => run.status !== "running");
    expect(finished.status).toBe("completed");
    expect(finished.summary).toMatchObject({ total: 4, succeeded: 4, skipped: 0 });
  });

  it("defaults provider scope to skip rules when force is omitted", async () => {
    const start = await app.inject({
      method: "POST",
      url: "/api/v1/sync-runs",
      headers: writeHeaders(),
      payload: { providerIds: ["hostinger"], skipFreshMinutes: 60 },
    });
    expect(start.statusCode).toBe(202);
    const started = start.json() as SyncRunBody;
    expect(started.force).toBe(false);
    expect(started.skipFreshMinutes).toBe(60);
    expect(started.items).toHaveLength(1);
    expect(started.items[0]).toMatchObject({ provider: "hostinger", status: "skipped" });

    const finished = await pollRun(started.id, (run) => run.status !== "running");
    expect(finished.status).toBe("completed");
    expect(finished.summary).toMatchObject({ total: 1, succeeded: 0, skipped: 1 });
    expect(finished.items[0]).toMatchObject({ status: "skipped", skipReason: "fresh" });
  });

  it("applies all skip reasons to scoped refresh and bypasses them with force", async () => {
    await setSyncPaused(key1AccountId, true);
    failingSpaceshipKeys.add("key2");
    const failStart = await app.inject({
      method: "POST",
      url: "/api/v1/sync-runs",
      headers: writeHeaders(),
      payload: { accountIds: [key2AccountId] },
    });
    expect(failStart.statusCode).toBe(202);
    const failFinished = await pollRun(
      failStart.json<SyncRunBody>().id,
      (run) => run.status !== "running",
    );
    failingSpaceshipKeys.delete("key2");
    expect(failFinished.status).toBe("failed");

    const skippedStart = await app.inject({
      method: "POST",
      url: "/api/v1/sync-runs",
      headers: writeHeaders(),
      payload: { providerIds: ["spaceship"], force: false, skipFreshMinutes: 60 },
    });
    expect(skippedStart.statusCode).toBe(202);
    const skippedStarted = skippedStart.json() as SyncRunBody;
    expect(skippedStarted.force).toBe(false);
    expect(skippedStarted.skipFreshMinutes).toBe(60);
    expect(skippedStarted.items).toHaveLength(3);
    const skipped = await pollRun(skippedStarted.id, (run) => run.status !== "running");
    expect(skipped.status).toBe("completed");
    expect(skipped.summary).toMatchObject({ total: 3, succeeded: 0, skipped: 3 });
    expect(skipped.items.find((item) => item.accountId === key1AccountId)?.skipReason).toBe(
      "paused",
    );
    expect(skipped.items.find((item) => item.accountId === key2AccountId)?.skipReason).toBe(
      "auth_blocked",
    );
    expect(skipped.items.filter((item) => item.skipReason === "fresh")).toHaveLength(1);

    const forcedStart = await app.inject({
      method: "POST",
      url: "/api/v1/sync-runs",
      headers: writeHeaders(),
      payload: { providerIds: ["spaceship"], force: true, skipFreshMinutes: 60 },
    });
    expect(forcedStart.statusCode).toBe(202);
    const forcedStarted = forcedStart.json() as SyncRunBody;
    expect(forcedStarted.force).toBe(true);
    expect(forcedStarted.skipFreshMinutes).toBe(0);
    expect(forcedStarted.items).toHaveLength(3);
    const forced = await pollRun(forcedStarted.id, (run) => run.status !== "running");
    expect(forced.status).toBe("completed");
    expect(forced.summary).toMatchObject({ total: 3, succeeded: 3, skipped: 0 });

    await setSyncPaused(key1AccountId, false);
    await setSyncPaused(key2AccountId, false);
  });

  it("validates provider scope and rejects scopes with no live accounts", async () => {
    for (const payload of [
      { providerIds: "spaceship" },
      { providerIds: [] },
      { providerIds: ["unknown"] },
      { providerIds: ["spaceship"], force: "yes" },
    ]) {
      const invalid = await app.inject({
        method: "POST",
        url: "/api/v1/sync-runs",
        headers: writeHeaders(),
        payload,
      });
      expect(invalid.statusCode).toBe(400);
    }

    const noAccounts = await app.inject({
      method: "POST",
      url: "/api/v1/sync-runs",
      headers: writeHeaders(),
      payload: { providerIds: ["westcn"], force: false },
    });
    expect(noAccounts.statusCode).toBe(422);
    expect(noAccounts.json().error.code).toBe("NO_SYNCABLE_ACCOUNTS");

    const missingAccount = await app.inject({
      method: "POST",
      url: "/api/v1/sync-runs",
      headers: writeHeaders(),
      payload: { providerIds: ["hostinger"], accountIds: ["missing-account"], force: false },
    });
    expect(missingAccount.statusCode).toBe(404);
  });
});
