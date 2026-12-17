import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import type { AppConfig } from "../src/config.js";
import { type AppDatabase, closeDatabase, openDatabase } from "../src/db/client.js";

const dir = mkdtempSync(path.join(tmpdir(), "domain-dashboard-account-reconcile-"));
const accountsDir = path.join(dir, "domain_accounts");
const csvPath = path.join(accountsDir, "spaceship.csv");
const header = "label,account,api_key,api_secret";

const config: AppConfig = {
  host: "127.0.0.1",
  port: 0,
  portAuto: true,
  dataDir: dir,
  dbPath: path.join(dir, "test.sqlite"),
  sessionSecret: "test-session-secret-test-session-secret",
  masterKey: Buffer.alloc(32, 11),
  staticRoot: "",
  logger: false,
  authMode: "off",
  lanAccess: false,
  appShell: "browser",
  lifecycleControl: "off",
  mockEnabled: true,
  accountsDirectory: accountsDir,
};

let app: FastifyInstance;
let database: AppDatabase;
let headers: Record<string, string> = {};

function writeCsv(lines: string[]): void {
  writeFileSync(csvPath, `${[header, ...lines].join("\n")}\n`, "utf8");
}

function insertDomain(accountId: string, domainId: string, name: string): void {
  database.sqlite
    .prepare(
      `INSERT INTO domains (
        id, account_id, provider, name, unicode_name, tld, status_raw, status_norm,
        lifecycle, expires_at, renewal_at, auto_renew, locked, privacy, nameservers_json,
        flags_json, raw_json, last_synced_at, detail_synced_at, sync_error
      ) VALUES (?, ?, 'spaceship', ?, NULL, 'com', 'ACTIVE', 'active',
        NULL, NULL, NULL, 0, 0, 0, '[]', '{}', '{}', ?, NULL, NULL)`,
    )
    .run(domainId, accountId, name, Date.now());
}

function domainCount(accountId: string): number {
  return (
    database.sqlite
      .prepare("SELECT COUNT(*) AS count FROM domains WHERE account_id = ?")
      .get(accountId) as { count: number }
  ).count;
}

async function getImportList() {
  const response = await app.inject({ method: "GET", url: "/api/v1/import/accounts", headers });
  expect(response.statusCode).toBe(200);
  return response.json();
}

async function applyRow(row: { file: string; fileHash: string; row: number }) {
  return app.inject({
    method: "POST",
    url: "/api/v1/import/accounts/apply",
    headers,
    payload: { file: row.file, fileHash: row.fileHash, row: row.row },
  });
}

async function removeAccountRequest(
  accountId: string,
  payload: { removeConfigRow?: boolean; verifyConfigAbsent?: boolean },
) {
  return app.inject({
    method: "POST",
    url: `/api/v1/accounts/${accountId}/remove`,
    headers,
    payload,
  });
}

beforeAll(async () => {
  mkdirSync(accountsDir, { recursive: true });
  writeFileSync(
    csvPath,
    `${header},mode\nAlpha,a,key-a,secret-a,read_only\nBeta,b,key-b,secret-b,\n`,
    "utf8",
  );
  database = openDatabase(config.dbPath);
  app = await buildApp({ config, seed: false, staticRoot: null, database });
  const status = await app.inject({ method: "GET", url: "/api/v1/auth/status" });
  const session = status.cookies.find((item) => item.name === "dd_session");
  headers = {
    cookie: `dd_session=${session?.value ?? ""}`,
    "x-csrf-token": status.json().csrfToken,
  };
});

afterAll(async () => {
  await app.close();
  closeDatabase(database);
  rmSync(dir, { recursive: true, force: true });
});

describe("account config reconcile, rename and removal guard", () => {
  let alphaId = "";
  let betaId = "";
  let mockId = "";

  it("recognizes a CSV label rename, updates the label and keeps domains and sync history", async () => {
    const initial = await getImportList();
    const initialRows = initial.files[0].rows as Array<{
      label: string;
      file: string;
      fileHash: string;
      row: number;
    }>;
    const alphaRow = initialRows.find((row) => row.label === "Alpha");
    const betaRow = initialRows.find((row) => row.label === "Beta");
    if (!alphaRow || !betaRow) throw new Error("missing initial rows");
    const alphaResponse = await applyRow(alphaRow);
    expect(alphaResponse.statusCode).toBe(201);
    alphaId = alphaResponse.json().account.id as string;
    const betaResponse = await applyRow(betaRow);
    expect(betaResponse.statusCode).toBe(201);
    betaId = betaResponse.json().account.id as string;

    insertDomain(alphaId, "domain-alpha-1", "alpha.example");
    const lastSync = new Date("2026-12-01T08:00:00.000Z");
    database.sqlite
      .prepare("UPDATE provider_accounts SET last_list_sync_at = ? WHERE id = ?")
      .run(lastSync.getTime(), alphaId);

    writeCsv(["Alpine,a,key-a,secret-a", "Beta,b,key-b,secret-b"]);
    const listed = await getImportList();
    const rows = listed.files[0].rows as Array<{
      label: string;
      action: string;
      existingAccountId: string | null;
      renamedFrom: string | null;
      mode: string;
      message: string | null;
      file: string;
      fileHash: string;
      row: number;
    }>;
    const renamed = rows.find((row) => row.label === "Alpine");
    expect(renamed).toMatchObject({
      action: "update",
      existingAccountId: alphaId,
      renamedFrom: "Alpha",
      mode: "read_only",
    });
    expect(renamed?.message).toContain("标签");
    expect(listed.removedAccounts).toEqual([]);

    if (!renamed) throw new Error("missing renamed row");
    const applied = await applyRow(renamed);
    expect(applied.statusCode).toBe(200);
    expect(applied.json()).toMatchObject({
      action: "updated",
      account: {
        id: alphaId,
        label: "Alpine",
        mode: "read_only",
        domainCount: 1,
        lastListSyncAt: lastSync.toISOString(),
      },
    });
    expect(domainCount(alphaId)).toBe(1);
    const after = await getImportList();
    expect(after.removedAccounts).toEqual([]);
    const afterRows = after.files[0].rows as Array<{
      label: string;
      action: string;
      renamedFrom: string | null;
    }>;
    expect(afterRows.find((row) => row.label === "Alpine")).toMatchObject({
      action: "unchanged",
      renamedFrom: null,
    });
  });

  it("rejects removals when verified config no longer proves the account is absent", async () => {
    const mock = await app.inject({
      method: "POST",
      url: "/api/v1/accounts",
      headers,
      payload: { provider: "spaceship", kind: "mock", label: "Manual Mock", mode: "read_write" },
    });
    expect(mock.statusCode).toBe(201);
    mockId = mock.json().id as string;

    const mockGuard = await removeAccountRequest(mockId, { verifyConfigAbsent: true });
    expect(mockGuard.statusCode).toBe(422);
    expect(mockGuard.json().error.code).toBe("INVALID_ACCOUNT");

    writeCsv(["Beta,b,key-b,secret-b"]);
    const listed = await getImportList();
    expect(listed.removedAccounts.map((item: { accountId: string }) => item.accountId)).toEqual([
      alphaId,
    ]);

    const bothFlags = await removeAccountRequest(alphaId, {
      removeConfigRow: true,
      verifyConfigAbsent: true,
    });
    expect(bothFlags.statusCode).toBe(400);
    expect(bothFlags.json().error.code).toBe("VALIDATION_ERROR");

    writeCsv(["Alpine,a,key-a,secret-a", "Beta,b,key-b,secret-b"]);
    const presentAgain = await removeAccountRequest(alphaId, { verifyConfigAbsent: true });
    expect(presentAgain.statusCode).toBe(409);
    expect(presentAgain.json().error.code).toBe("CONFIG_CHANGED");
    expect(domainCount(alphaId)).toBe(1);

    writeCsv(["Beta,b,key-b,secret-b"]);
    writeFileSync(path.join(accountsDir, "unknown.csv"), "account,password\nuser,pass\n", "utf8");
    const brokenConfig = await removeAccountRequest(alphaId, { verifyConfigAbsent: true });
    expect(brokenConfig.statusCode).toBe(409);
    expect(brokenConfig.json().error.code).toBe("CONFIG_UNVERIFIED");
    expect(domainCount(alphaId)).toBe(1);

    rmSync(path.join(accountsDir, "unknown.csv"));
    const backupDir = path.join(dir, "domain_accounts_backup");
    renameSync(accountsDir, backupDir);
    try {
      const missingDirectory = await removeAccountRequest(alphaId, { verifyConfigAbsent: true });
      expect(missingDirectory.statusCode).toBe(404);
      expect(missingDirectory.json().error.code).toBe("CONFIG_NOT_FOUND");
      expect(domainCount(alphaId)).toBe(1);
    } finally {
      renameSync(backupDir, accountsDir);
    }

    const removed = await removeAccountRequest(alphaId, { verifyConfigAbsent: true });
    expect(removed.statusCode).toBe(200);
    expect(removed.json()).toMatchObject({
      accountId: alphaId,
      label: "Alpine",
      domainCount: 1,
      configRow: { removed: false, file: null, row: null },
    });
    expect(domainCount(alphaId)).toBe(0);
    const accounts = await app.inject({ method: "GET", url: "/api/v1/accounts", headers });
    const ids = accounts.json().items.map((item: { id: string }) => item.id);
    expect(ids).not.toContain(alphaId);
    expect(ids).toContain(betaId);
    expect(ids).toContain(mockId);
  });
});
