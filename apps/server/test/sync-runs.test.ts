import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import type { AppConfig } from "../src/config.js";

let spaceshipDelayMs = 0;
const failingSpaceshipKeys = new Set<string>();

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
    json(response, 200, hostingerDetail(domain));
    return;
  }
  json(response, 404, { message: "not found" });
});

const dir = mkdtempSync(path.join(tmpdir(), "domain-dashboard-sync-runs-"));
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

interface SyncRunItemBody {
  accountId: string;
  status: string;
  progress: { phase: string; processed: number; total: number | null } | null;
  error: string | null;
  domainCount: number | null;
}

interface SyncRunBody {
  id: string;
  status: string;
  cancelRequested: boolean;
  summary: {
    total: number;
    queued: number;
    running: number;
    succeeded: number;
    failed: number;
    cancelled: number;
  };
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

  async function createAccount(provider: string, label: string, apiKey: string, apiSecret: string) {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/accounts",
      headers: writeHeaders(),
      payload: {
        provider,
        kind: "live",
        label,
        mode: "read_write",
        credentials: { apiKey, apiSecret },
      },
    });
    expect(response.statusCode).toBe(201);
    return (response.json() as { id: string }).id;
  }

  key1AccountId = await createAccount("spaceship", "Space One", "key1", "secret1");
  key2AccountId = await createAccount("spaceship", "Space Two", "key2", "secret2");
  hostingerAccountId = await createAccount("hostinger", "Host One", "token-1", "");
});

afterAll(async () => {
  await app.close();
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

  it("runs all live accounts with progress and completes", async () => {
    spaceshipDelayMs = 80;
    const start = await app.inject({
      method: "POST",
      url: "/api/v1/sync-runs",
      headers: writeHeaders(),
      payload: {},
    });
    expect(start.statusCode).toBe(202);
    const started = start.json() as SyncRunBody;
    expect(started.status).toBe("running");
    expect(started.items).toHaveLength(3);

    const sawProgress = await pollRun(started.id, (run) =>
      run.items.some(
        (item) =>
          item.status === "running" &&
          item.progress?.phase === "listing" &&
          item.progress.processed === 0,
      ),
    );
    expect(sawProgress.status).toBe("running");

    const completed = await pollRun(started.id, (run) => run.status !== "running");
    spaceshipDelayMs = 0;
    expect(completed.status).toBe("completed");
    expect(completed.summary).toMatchObject({ total: 3, succeeded: 3, failed: 0, cancelled: 0 });
    expect(completed.items.every((item) => item.domainCount === 2)).toBe(true);
    expect(completed.cancelRequested).toBe(false);

    const current = await app.inject({
      method: "GET",
      url: "/api/v1/sync-runs/current",
      headers: getHeaders(),
    });
    expect((current.json() as { run: SyncRunBody }).run.id).toBe(started.id);
    expect((current.json() as { run: SyncRunBody }).run.status).toBe("completed");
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

    const mockResponse = await app.inject({
      method: "POST",
      url: "/api/v1/accounts",
      headers: writeHeaders(),
      payload: { provider: "openprovider", kind: "mock", label: "Mock Account" },
    });
    expect(mockResponse.statusCode).toBe(201);
    const mockId = (mockResponse.json() as { id: string }).id;
    const mockSync = await app.inject({
      method: "POST",
      url: "/api/v1/sync-runs",
      headers: writeHeaders(),
      payload: { accountIds: [mockId] },
    });
    expect(mockSync.statusCode).toBe(400);
    expect(mockSync.json().error.code).toBe("SYNC_NOT_SUPPORTED");
  });
});
