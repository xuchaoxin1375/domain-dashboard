import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import type { AppConfig } from "../src/config.js";
import { type AppDatabase, closeDatabase, openDatabase } from "../src/db/client.js";

const directory = mkdtempSync(path.join(tmpdir(), "domain-dashboard-import-fresh-"));
const config: AppConfig = {
  host: "127.0.0.1",
  port: 0,
  portAuto: true,
  dataDir: directory,
  dbPath: path.join(directory, "test.sqlite"),
  sessionSecret: "test-session-secret-test-session-secret",
  masterKey: Buffer.alloc(32, 5),
  staticRoot: "",
  logger: false,
  authMode: "off",
  lanAccess: false,
  appShell: "browser",
  lifecycleControl: "off",
  mockEnabled: false,
  accountsDirectory: path.join(directory, "domain_accounts"),
};

let app: FastifyInstance;
let database: AppDatabase;
let authHeaders: Record<string, string> = {};
const csvPath = path.join(config.accountsDirectory, "spaceship.csv");

beforeAll(async () => {
  mkdirSync(config.accountsDirectory, { recursive: true });
  writeFileSync(csvPath, "account,api_key,api_secret\nOld Account,key-old,secret-old\n", "utf8");
  database = openDatabase(config.dbPath);
  app = await buildApp({ config, seed: false, staticRoot: null, database });
  const status = await app.inject({ method: "GET", url: "/api/v1/auth/status" });
  const session = status.cookies.find((item) => item.name === "dd_session");
  authHeaders = {
    cookie: `dd_session=${session?.value ?? ""}`,
    "x-csrf-token": status.json().csrfToken,
  };
});

afterAll(async () => {
  await app.close();
  closeDatabase(database);
  rmSync(directory, { recursive: true, force: true });
});

describe("account import freshness", () => {
  it("returns the latest CSV contents on each request and disables caching", async () => {
    const first = await app.inject({ method: "GET", url: "/api/v1/import/accounts" });
    expect(first.statusCode).toBe(200);
    expect(first.headers["cache-control"]).toBe("no-store");
    const firstFile = first
      .json()
      .files.find((file: { name: string }) => file.name === "spaceship.csv");
    expect(firstFile.rows.map((row: { label: string }) => row.label)).toEqual(["Old Account"]);
    const firstHash = firstFile.rows[0].fileHash;

    writeFileSync(
      csvPath,
      "account,api_key,api_secret\nLatest One,key-1,secret-1\nLatest Two,key-2,secret-2\n",
      "utf8",
    );

    const second = await app.inject({ method: "GET", url: "/api/v1/import/accounts" });
    expect(second.statusCode).toBe(200);
    expect(second.headers["cache-control"]).toBe("no-store");
    const secondFile = second
      .json()
      .files.find((file: { name: string }) => file.name === "spaceship.csv");
    expect(secondFile.rows.map((row: { label: string }) => row.label)).toEqual([
      "Latest One",
      "Latest Two",
    ]);
    expect(secondFile.rows[0].fileHash).not.toBe(firstHash);
  });

  it("lets the user update the account config directory and persists it", async () => {
    const alternate = path.join(directory, "alternate_accounts");
    mkdirSync(alternate, { recursive: true });
    writeFileSync(
      path.join(alternate, "spaceship.csv"),
      "account,api_key,api_secret\nAlternate Account,key-alt,secret-alt\n",
      "utf8",
    );

    const updated = await app.inject({
      method: "PATCH",
      url: "/api/v1/import/accounts/directory",
      headers: authHeaders,
      payload: { directory: alternate },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.headers["cache-control"]).toBe("no-store");
    expect(updated.json().directory).toBe(path.resolve(alternate));
    expect(updated.json().files.map((file: { name: string }) => file.name)).toEqual([
      "spaceship.csv",
    ]);

    const listed = await app.inject({ method: "GET", url: "/api/v1/import/accounts" });
    expect(listed.json().directory).toBe(path.resolve(alternate));
    expect(listed.json().files[0].rows[0].label).toBe("Alternate Account");

    const invalid = await app.inject({
      method: "PATCH",
      url: "/api/v1/import/accounts/directory",
      headers: authHeaders,
      payload: { directory: path.join(directory, "missing-accounts") },
    });
    expect(invalid.statusCode).toBe(404);
    const stillListed = await app.inject({ method: "GET", url: "/api/v1/import/accounts" });
    expect(stillListed.json().directory).toBe(path.resolve(alternate));
  });

  it("imports rows locally without provider requests, test or sync", async () => {
    writeFileSync(
      csvPath,
      "label,account,api_key,api_secret\nLocal Only,local@example.com,key-local,secret-local\n",
      "utf8",
    );
    const setDirectory = await app.inject({
      method: "PATCH",
      url: "/api/v1/import/accounts/directory",
      headers: authHeaders,
      payload: { directory: config.accountsDirectory },
    });
    expect(setDirectory.statusCode).toBe(200);

    const listed = await app.inject({ method: "GET", url: "/api/v1/import/accounts" });
    const file = listed
      .json()
      .files.find((item: { name: string }) => item.name === "spaceship.csv");
    const row = file.rows[0];
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    try {
      const created = await app.inject({
        method: "POST",
        url: "/api/v1/import/accounts/apply",
        headers: authHeaders,
        payload: { file: "spaceship.csv", fileHash: row.fileHash, row: row.row },
      });
      expect(created.statusCode).toBe(201);
      const createdBody = created.json();
      expect(createdBody).toMatchObject({
        action: "created",
        account: {
          label: "Local Only",
          status: "unknown",
          lastCheckedAt: null,
          lastListSyncAt: null,
          domainCount: 0,
        },
      });
      expect(createdBody).not.toHaveProperty("syncError");
      expect(fetchSpy).not.toHaveBeenCalled();

      const accountId = createdBody.account.id as string;
      const syncedAt = new Date("2026-12-01T00:00:00.000Z");
      database.sqlite
        .prepare(
          "UPDATE provider_accounts SET status = 'connected', last_checked_at = ?, last_list_sync_at = ? WHERE id = ?",
        )
        .run(syncedAt.getTime(), syncedAt.getTime(), accountId);
      database.sqlite
        .prepare(
          `INSERT INTO domains (
            id, account_id, provider, name, unicode_name, tld, status_raw, status_norm,
            lifecycle, expires_at, renewal_at, auto_renew, locked, privacy, nameservers_json,
            flags_json, raw_json, last_synced_at, detail_synced_at, sync_error
          ) VALUES ('domain-local-1', ?, 'spaceship', 'example.com', NULL, 'com', 'ACTIVE', 'active',
            NULL, NULL, NULL, 0, 0, 0, '[]', '{}', '{}', ?, NULL, NULL)`,
        )
        .run(accountId, syncedAt.getTime());

      writeFileSync(
        csvPath,
        "label,account,api_key,api_secret\nLocal Only,local@example.com,key-local-2,secret-local-2\n",
        "utf8",
      );
      const listedAgain = await app.inject({ method: "GET", url: "/api/v1/import/accounts" });
      const updatedFile = listedAgain
        .json()
        .files.find((item: { name: string }) => item.name === "spaceship.csv");
      const updatedRow = updatedFile.rows[0];
      expect(updatedRow.action).toBe("update");
      const updated = await app.inject({
        method: "POST",
        url: "/api/v1/import/accounts/apply",
        headers: authHeaders,
        payload: { file: "spaceship.csv", fileHash: updatedRow.fileHash, row: updatedRow.row },
      });
      expect(updated.statusCode).toBe(200);
      const updatedBody = updated.json();
      expect(updatedBody).toMatchObject({
        action: "updated",
        account: {
          id: accountId,
          status: "unknown",
          lastCheckedAt: null,
          lastListSyncAt: syncedAt.toISOString(),
          domainCount: 1,
        },
      });
      expect(updatedBody).not.toHaveProperty("syncError");
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("removes the legacy single-file Spaceship import endpoints", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/import/spaceship/accounts",
    });
    expect(response.statusCode).toBe(404);
    const testEndpoint = await app.inject({
      method: "POST",
      url: "/api/v1/import/accounts/test",
      headers: authHeaders,
      payload: { file: "spaceship.csv", fileHash: "old", row: 1 },
    });
    expect(testEndpoint.statusCode).toBe(404);
  });
});
