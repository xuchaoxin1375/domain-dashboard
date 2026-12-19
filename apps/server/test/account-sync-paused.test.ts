import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import type { AppConfig } from "../src/config.js";
import { type AppDatabase, closeDatabase, openDatabase } from "../src/db/client.js";

const dir = mkdtempSync(path.join(tmpdir(), "domain-dashboard-sync-paused-"));
const config: AppConfig = {
  host: "127.0.0.1",
  port: 0,
  portAuto: true,
  dataDir: dir,
  dbPath: path.join(dir, "test.sqlite"),
  sessionSecret: "test-session-secret-test-session-secret",
  masterKey: Buffer.alloc(32, 5),
  staticRoot: "",
  logger: false,
  authMode: "off",
  lanAccess: false,
  appShell: "browser",
  lifecycleControl: "off",
  mockEnabled: true,
  accountsDirectory: path.join(dir, "domain_accounts"),
};

let app: FastifyInstance;
let database: AppDatabase;
let headers: Record<string, string> = {};
let alphaId = "";
let betaId = "";
let mockId = "";
const fixedCheckedAt = new Date("2026-12-18T08:00:00.000Z");

async function createAccount(label: string): Promise<string> {
  const response = await app.inject({
    method: "POST",
    url: "/api/v1/accounts",
    headers,
    payload: { provider: "spaceship", kind: "mock", label, mode: "read_write" },
  });
  expect(response.statusCode).toBe(201);
  return response.json().id as string;
}

function markLive(accountId: string, options: { authError?: boolean } = {}): void {
  database.sqlite
    .prepare(
      `UPDATE provider_accounts
       SET kind = 'live',
           status = ?,
           last_error_code = ?,
           last_error_message = ?,
           last_error_at = ?,
           last_checked_at = ?,
           last_list_sync_at = ?
       WHERE id = ?`,
    )
    .run(
      options.authError ? "error" : "connected",
      options.authError ? "PROVIDER_AUTH" : null,
      options.authError ? "认证失败" : null,
      options.authError ? fixedCheckedAt.getTime() : null,
      fixedCheckedAt.getTime(),
      fixedCheckedAt.getTime(),
      accountId,
    );
}

function accountRow(accountId: string) {
  return database.sqlite
    .prepare(
      `SELECT sync_paused AS syncPaused, status, last_error_code AS lastErrorCode,
              last_error_message AS lastErrorMessage, last_error_at AS lastErrorAt,
              last_checked_at AS lastCheckedAt, updated_at AS updatedAt
       FROM provider_accounts WHERE id = ?`,
    )
    .get(accountId) as {
    syncPaused: number;
    status: string;
    lastErrorCode: string | null;
    lastErrorMessage: string | null;
    lastErrorAt: number | null;
    lastCheckedAt: number;
    updatedAt: number;
  };
}

async function batchRequest(payload: unknown) {
  return app.inject({
    method: "POST",
    url: "/api/v1/accounts/sync-paused",
    headers,
    payload: payload as Record<string, unknown>,
  });
}

beforeAll(async () => {
  database = openDatabase(config.dbPath);
  app = await buildApp({ config, seed: false, staticRoot: null, database });
  const status = await app.inject({ method: "GET", url: "/api/v1/auth/status" });
  const session = status.cookies.find((item) => item.name === "dd_session");
  headers = {
    cookie: `dd_session=${session?.value ?? ""}`,
    "x-csrf-token": status.json().csrfToken,
  };
  alphaId = await createAccount("Alpha");
  betaId = await createAccount("Beta");
  mockId = await createAccount("Mock Only");
  markLive(alphaId, { authError: true });
  markLive(betaId);
});

afterAll(async () => {
  await app.close();
  closeDatabase(database);
  rmSync(dir, { recursive: true, force: true });
});

describe("POST /api/v1/accounts/sync-paused", () => {
  it("pauses live accounts in one transaction, dedupes ids and preserves error fields", async () => {
    const domainsBefore = (
      database.sqlite
        .prepare("SELECT COUNT(*) AS count FROM domains WHERE account_id = ?")
        .get(alphaId) as { count: number }
    ).count;
    const before = accountRow(alphaId);
    const response = await batchRequest({
      accountIds: [alphaId, betaId, alphaId],
      paused: true,
    });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.updated.map((item: { id: string }) => item.id)).toEqual([alphaId, betaId]);
    expect(body.updated.map((item: { label: string }) => item.label)).toEqual(["Alpha", "Beta"]);
    expect(body.updated[0]).toMatchObject({
      id: alphaId,
      kind: "live",
      syncPaused: true,
      status: "error",
      lastErrorCode: "PROVIDER_AUTH",
      lastErrorMessage: "认证失败",
    });
    expect(body.updated[1]).toMatchObject({ id: betaId, syncPaused: true });
    expect(JSON.stringify(body)).not.toContain("mock-spaceship");
    expect(accountRow(alphaId).syncPaused).toBe(1);
    expect(accountRow(alphaId).lastErrorCode).toBe(before.lastErrorCode);
    expect(accountRow(alphaId).lastErrorMessage).toBe(before.lastErrorMessage);
    expect(accountRow(betaId).syncPaused).toBe(1);
    expect(
      (
        database.sqlite
          .prepare("SELECT COUNT(*) AS count FROM domains WHERE account_id = ?")
          .get(alphaId) as { count: number }
      ).count,
    ).toBe(domainsBefore);
    expect(accountRow(alphaId).updatedAt).toBeGreaterThanOrEqual(before.updatedAt);

    const again = await batchRequest({ accountIds: [betaId], paused: true });
    expect(again.statusCode).toBe(200);
    expect(again.json().updated[0]).toMatchObject({ id: betaId, syncPaused: true });
  });

  it("resumes accounts and clears auth-block fields without changing status, check time or domains", async () => {
    const before = accountRow(alphaId);
    const response = await batchRequest({ accountIds: [alphaId], paused: false });
    expect(response.statusCode).toBe(200);
    expect(response.json().updated[0]).toMatchObject({
      id: alphaId,
      syncPaused: false,
      status: "error",
      lastErrorCode: null,
      lastErrorMessage: null,
      lastErrorAt: null,
      lastCheckedAt: fixedCheckedAt.toISOString(),
    });
    const after = accountRow(alphaId);
    expect(after.syncPaused).toBe(0);
    expect(after.lastErrorCode).toBeNull();
    expect(after.lastErrorMessage).toBeNull();
    expect(after.lastErrorAt).toBeNull();
    expect(after.status).toBe(before.status);
    expect(after.lastCheckedAt).toBe(before.lastCheckedAt);
  });

  it("rejects invalid request shapes without modifying accounts", async () => {
    const beforeAlpha = accountRow(alphaId);
    const tooMany = Array.from({ length: 201 }, (_, index) => `missing-${index}`);
    for (const payload of [
      {},
      { accountIds: [alphaId] },
      { accountIds: [], paused: true },
      { accountIds: tooMany, paused: true },
      { accountIds: ["ok", ""], paused: true },
      { accountIds: [42], paused: true },
      { accountIds: [alphaId], paused: "true" },
    ]) {
      const response = await batchRequest(payload);
      expect(response.statusCode).toBe(400);
      expect(response.json().error.code).toBe("VALIDATION_ERROR");
    }
    expect(accountRow(alphaId)).toEqual(beforeAlpha);
  });

  it("rejects missing ids atomically and leaves existing accounts untouched", async () => {
    const beforeAlpha = accountRow(alphaId);
    const beforeBeta = accountRow(betaId);
    const response = await batchRequest({
      accountIds: [alphaId, "missing-account", betaId],
      paused: true,
    });
    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe("NOT_FOUND");
    expect(response.json().error.details).toEqual({ missingIds: ["missing-account"] });
    expect(accountRow(alphaId)).toEqual(beforeAlpha);
    expect(accountRow(betaId)).toEqual(beforeBeta);
  });

  it("rejects mock accounts atomically and leaves live accounts untouched", async () => {
    const beforeAlpha = accountRow(alphaId);
    const response = await batchRequest({ accountIds: [alphaId, mockId], paused: true });
    expect(response.statusCode).toBe(422);
    expect(response.json().error.code).toBe("INVALID_ACCOUNT");
    expect(response.json().error.details).toEqual({ accountIds: [mockId] });
    expect(accountRow(alphaId)).toEqual(beforeAlpha);
  });
});
