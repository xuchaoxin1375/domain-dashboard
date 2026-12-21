import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import type { AppConfig } from "../src/config.js";
import { type AppDatabase, closeDatabase, openDatabase } from "../src/db/client.js";
import { providerAccounts } from "../src/db/schema.js";
import { providerCapabilities } from "../src/providers/index.js";
import { encryptCredentials } from "../src/security/credentials.js";
import { insertMockDomains } from "../src/services/seed.js";

const dir = mkdtempSync(path.join(tmpdir(), "domain-dashboard-config-edit-"));
const config: AppConfig = {
  host: "127.0.0.1",
  port: 0,
  portAuto: true,
  dataDir: dir,
  dbPath: path.join(dir, "test.sqlite"),
  sessionSecret: "test-session-secret-test-session-secret",
  masterKey: Buffer.alloc(32, 17),
  staticRoot: "",
  logger: false,
  authMode: "off",
  lanAccess: false,
  appShell: "browser",
  lifecycleControl: "off",
  mockEnabled: true,
  accountsDirectory: path.join(dir, "accounts"),
};

let app: FastifyInstance;
let database: AppDatabase;
let headers: Record<string, string> = {};

function csvPath(name: string): string {
  return path.join(config.accountsDirectory, name);
}

function writeCsv(name: string, content: string): void {
  writeFileSync(csvPath(name), content, "utf8");
}

function insertManualLiveAccount(input: {
  provider: "namesilo" | "openprovider" | "hostinger";
  label: string;
  credentials: { apiKey: string; apiSecret: string; accountId?: string };
  domainInventory?: string[];
}): string {
  const id = randomUUID();
  const now = new Date();
  database.db
    .insert(providerAccounts)
    .values({
      id,
      providerId: input.provider,
      kind: "live",
      origin: "manual",
      label: input.label,
      mode: "read_write",
      credentialsCiphertext: encryptCredentials(input.credentials, config.masterKey),
      capabilitiesJson: JSON.stringify(providerCapabilities(input.provider)),
      domainInventoryJson: JSON.stringify(input.domainInventory ?? []),
      status: "unknown",
      createdAt: now,
      updatedAt: now,
    })
    .run();
  return id;
}

async function getImportList() {
  const response = await app.inject({
    method: "GET",
    url: "/api/v1/import/accounts",
    headers,
  });
  expect(response.statusCode).toBe(200);
  return response.json() as {
    files: Array<{
      name: string;
      fileHash: string;
      rows: Array<{ label: string; action: string; row: number }>;
    }>;
    removedAccounts: Array<{ accountId: string }>;
    unmanagedAccounts: Array<{
      accountId: string;
      label: string;
      provider: string;
      domainCount: number;
    }>;
    localSummary: { manualAccounts: number };
  };
}

beforeAll(async () => {
  mkdirSync(config.accountsDirectory, { recursive: true });
  database = openDatabase(config.dbPath);
  app = await buildApp({ config, seed: false, staticRoot: null, database });
  const status = await app.inject({ method: "GET", url: "/api/v1/auth/status" });
  expect(status.statusCode).toBe(200);
  headers = {
    cookie: `dd_session=${status.cookies.find((item) => item.name === "dd_session")?.value ?? ""}`,
    "x-csrf-token": status.json().csrfToken,
  };
});

beforeEach(() => {
  database.sqlite.prepare("DELETE FROM domains").run();
  database.sqlite.prepare("DELETE FROM provider_accounts").run();
  for (const file of ["namesilo.csv", "spaceship.csv", "openprovider.csv"]) {
    rmSync(csvPath(file), { force: true });
  }
});

afterAll(async () => {
  await app.close();
  closeDatabase(database);
  rmSync(dir, { recursive: true, force: true });
});

describe("account CSV row editing and creation", () => {
  it("replaces a row, preserves format and keeps blank sensitive columns", async () => {
    const original = "\uFEFFaccount,password,api_key\r\nAlpha,p@ss,key-a\r\nBeta,p2,key-b\r\n";
    writeCsv("namesilo.csv", original);
    const list = await getImportList();
    const file = list.files.find((item) => item.name === "namesilo.csv");
    if (!file) throw new Error("namesilo.csv missing");

    const response = await app.inject({
      method: "PATCH",
      url: "/api/v1/import/accounts/rows",
      headers,
      payload: {
        file: "namesilo.csv",
        fileHash: file.fileHash,
        row: 1,
        values: ["Alpha2", "", "key-new,quoted"],
      },
    });
    expect(response.statusCode).toBe(200);
    const updated = readFileSync(csvPath("namesilo.csv"), "utf8");
    expect(updated).toBe(
      '\uFEFFaccount,password,api_key\r\nAlpha2,p@ss,"key-new,quoted"\r\nBeta,p2,key-b\r\n',
    );
    const body = response.json() as {
      files: Array<{
        name: string;
        fileHash: string;
        preview: { rows: string[][] };
      }>;
    };
    const updatedFile = body.files.find((item) => item.name === "namesilo.csv");
    expect(updatedFile?.preview.rows[0]).toEqual(["Alpha2", "••••••", "••••••"]);
    expect(JSON.stringify(response.json())).not.toContain("p@ss");
    expect(JSON.stringify(response.json())).not.toContain("key-new");
    expect(
      database.sqlite.prepare("SELECT COUNT(*) AS count FROM provider_accounts").get(),
    ).toEqual({ count: 0 });

    const stale = await app.inject({
      method: "PATCH",
      url: "/api/v1/import/accounts/rows",
      headers,
      payload: {
        file: "namesilo.csv",
        fileHash: file.fileHash,
        row: 1,
        values: ["Stale", "", "key-stale"],
      },
    });
    expect(stale.statusCode).toBe(409);
    expect(stale.json().error.code).toBe("CONFIG_CHANGED");
    expect(readFileSync(csvPath("namesilo.csv"), "utf8")).toBe(updated);
  });

  it("appends new rows and rejects invalid rows without touching files", async () => {
    writeCsv("namesilo.csv", "account,password,api_key\nAlpha,p@ss,key-a\n");
    const list = await getImportList();
    const file = list.files.find((item) => item.name === "namesilo.csv");
    if (!file) throw new Error("namesilo.csv missing");

    const created = await app.inject({
      method: "POST",
      url: "/api/v1/import/accounts/rows",
      headers,
      payload: {
        file: "namesilo.csv",
        fileHash: file.fileHash,
        values: ["Gamma", "pass", "key-gamma"],
      },
    });
    expect(created.statusCode).toBe(200);
    expect(readFileSync(csvPath("namesilo.csv"), "utf8")).toBe(
      "account,password,api_key\nAlpha,p@ss,key-a\nGamma,pass,key-gamma\n",
    );
    const createdFile = (created.json().files as typeof list.files).find(
      (item) => item.name === "namesilo.csv",
    );
    expect(createdFile?.rows.map((row) => row.label)).toEqual(["Alpha", "Gamma"]);
    expect(JSON.stringify(created.json())).not.toContain("key-gamma");

    const newHash = createdFile?.fileHash ?? "";
    const before = readFileSync(csvPath("namesilo.csv"), "utf8");
    for (const payload of [
      {
        file: "namesilo.csv",
        fileHash: newHash,
        values: ["Only One", "", ""],
      },
      {
        file: "namesilo.csv",
        fileHash: newHash,
        values: ["", "", ""],
      },
      {
        file: "namesilo.csv",
        fileHash: newHash,
        values: ["Too", "many", "columns", "here"],
      },
      {
        file: "../namesilo.csv",
        fileHash: newHash,
        values: ["Escape", "", "key"],
      },
    ]) {
      const invalid = await app.inject({
        method: "POST",
        url: "/api/v1/import/accounts/rows",
        headers,
        payload,
      });
      expect([400, 422]).toContain(invalid.statusCode);
    }
    expect(readFileSync(csvPath("namesilo.csv"), "utf8")).toBe(before);
  });

  it("validates provider-specific row requirements", async () => {
    writeCsv(
      "openprovider.csv",
      "account,password,endpoint\nuser,pass,api.openprovider.eu/v1/auth/login\n",
    );
    const list = await getImportList();
    const file = list.files.find((item) => item.name === "openprovider.csv");
    if (!file) throw new Error("openprovider.csv missing");
    const invalidEndpoint = await app.inject({
      method: "PATCH",
      url: "/api/v1/import/accounts/rows",
      headers,
      payload: {
        file: "openprovider.csv",
        fileHash: file.fileHash,
        row: 1,
        values: ["user", "pass", "evil.example.com"],
      },
    });
    expect(invalidEndpoint.statusCode).toBe(422);
    expect(invalidEndpoint.json().error.code).toBe("VALIDATION_ERROR");
    expect(readFileSync(csvPath("openprovider.csv"), "utf8")).toContain(
      "api.openprovider.eu/v1/auth/login",
    );
  });
});

describe("unmanaged account adoption into CSV", () => {
  it("lists and writes a manual live account into the provider CSV while preserving local data", async () => {
    insertManualLiveAccount({
      provider: "namesilo",
      label: "Manual NameSilo",
      credentials: { apiKey: "manual-secret-key", apiSecret: "" },
    });
    const manualId = (
      database.sqlite.prepare("SELECT id FROM provider_accounts WHERE origin = 'manual'").get() as {
        id: string;
      }
    ).id;
    insertMockDomains(database, {
      accountId: manualId,
      provider: "namesilo",
      seed: "manual-account",
      count: 1,
      now: new Date(),
    });
    writeCsv(
      "namesilo.csv",
      "account,password,api_key\nExisting,,existing-key\nOther,,other-key\n",
    );

    const before = await getImportList();
    expect(before.unmanagedAccounts).toMatchObject([
      { accountId: manualId, label: "Manual NameSilo", provider: "namesilo", domainCount: 1 },
    ]);
    expect(before.removedAccounts).toEqual([]);

    const adopted = await app.inject({
      method: "POST",
      url: "/api/v1/import/accounts/adopt",
      headers,
      payload: { accountId: manualId },
    });
    expect(adopted.statusCode).toBe(200);
    const body = adopted.json() as Awaited<ReturnType<typeof getImportList>>;
    expect(body.unmanagedAccounts).toEqual([]);
    expect(body.removedAccounts).toEqual([]);
    expect(JSON.stringify(body)).not.toContain("manual-secret-key");
    expect(readFileSync(csvPath("namesilo.csv"), "utf8")).toBe(
      "account,password,api_key\nExisting,,existing-key\nOther,,other-key\nManual NameSilo,,manual-secret-key\n",
    );
    const file = body.files.find((item) => item.name === "namesilo.csv");
    expect(file?.rows.find((row) => row.label === "Manual NameSilo")).toMatchObject({
      action: "unchanged",
    });
    const accountRow = database.sqlite
      .prepare("SELECT id, origin FROM provider_accounts WHERE id = ?")
      .get(manualId) as { id: string; origin: string };
    expect(accountRow).toEqual({ id: manualId, origin: "config" });
    expect(
      database.sqlite
        .prepare("SELECT COUNT(*) AS count FROM domains WHERE account_id = ?")
        .get(manualId),
    ).toEqual({ count: 1 });
  });

  it("rejects mock, config and unsupported manual accounts without changing files or origin", async () => {
    const manualId = insertManualLiveAccount({
      provider: "hostinger",
      label: "No File Hostinger",
      credentials: { apiKey: "hostinger-token", apiSecret: "" },
    });
    const mockId = (() => {
      const id = randomUUID();
      const now = new Date();
      database.db
        .insert(providerAccounts)
        .values({
          id,
          providerId: "namesilo",
          kind: "mock",
          origin: "manual",
          label: "Mock",
          mode: "read_write",
          credentialsCiphertext: encryptCredentials(
            { apiKey: "mock-key", apiSecret: "mock-secret" },
            config.masterKey,
          ),
          capabilitiesJson: "{}",
          status: "connected",
          createdAt: now,
          updatedAt: now,
        })
        .run();
      return id;
    })();

    const noFile = await app.inject({
      method: "POST",
      url: "/api/v1/import/accounts/adopt",
      headers,
      payload: { accountId: manualId },
    });
    expect(noFile.statusCode).toBe(422);
    expect(noFile.json().error.code).toBe("CONFIG_INVALID");
    expect(
      (
        database.sqlite
          .prepare("SELECT origin FROM provider_accounts WHERE id = ?")
          .get(manualId) as {
          origin: string;
        }
      ).origin,
    ).toBe("manual");

    const mock = await app.inject({
      method: "POST",
      url: "/api/v1/import/accounts/adopt",
      headers,
      payload: { accountId: mockId },
    });
    expect(mock.statusCode).toBe(422);
    expect(mock.json().error.code).toBe("INVALID_ACCOUNT");

    writeCsv("namesilo.csv", "account,password\nExisting,pass\n");
    insertManualLiveAccount({
      provider: "namesilo",
      label: "Another NameSilo",
      credentials: { apiKey: "another-key", apiSecret: "" },
    });
    const missingColumnManual = insertManualLiveAccount({
      provider: "namesilo",
      label: "Missing Key Column",
      credentials: { apiKey: "manual-key", apiSecret: "" },
    });
    const beforeFile = readFileSync(csvPath("namesilo.csv"), "utf8");
    const invalid = await app.inject({
      method: "POST",
      url: "/api/v1/import/accounts/adopt",
      headers,
      payload: { accountId: missingColumnManual },
    });
    expect(invalid.statusCode).toBe(422);
    expect(invalid.json().error.code).toBe("CONFIG_INVALID");
    expect(readFileSync(csvPath("namesilo.csv"), "utf8")).toBe(beforeFile);
    expect(
      (
        database.sqlite
          .prepare("SELECT origin FROM provider_accounts WHERE id = ?")
          .get(missingColumnManual) as { origin: string }
      ).origin,
    ).toBe("manual");
  });
});
