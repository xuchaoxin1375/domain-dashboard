import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import type { AppConfig } from "../src/config.js";
import { closeDatabase, openDatabase } from "../src/db/client.js";
import { createMockAccount } from "../src/services/seed.js";

const cleanupDirs: string[] = [];

function makeConfig(mockEnabled: boolean): AppConfig {
  const directory = mkdtempSync(path.join(tmpdir(), "domain-dashboard-mock-policy-"));
  cleanupDirs.push(directory);
  return {
    host: "127.0.0.1",
    port: 0,
    portAuto: true,
    dataDir: directory,
    dbPath: path.join(directory, "test.sqlite"),
    sessionSecret: "test-session-secret-test-session-secret",
    masterKey: Buffer.alloc(32, 13),
    staticRoot: "",
    logger: false,
    authMode: "off",
    lanAccess: false,
    appShell: "browser",
    lifecycleControl: "off",
    mockEnabled,
    accountsDirectory: path.join(directory, "domain_accounts"),
  };
}

async function authHeaders(app: FastifyInstance): Promise<Record<string, string>> {
  const status = await app.inject({ method: "GET", url: "/api/v1/auth/status" });
  expect(status.statusCode).toBe(200);
  const session = status.cookies.find((item) => item.name === "dd_session");
  return {
    cookie: `dd_session=${session?.value ?? ""}`,
    "x-csrf-token": status.json().csrfToken,
  };
}

afterEach(() => {
  while (cleanupDirs.length > 0) {
    rmSync(cleanupDirs.pop() as string, { recursive: true, force: true });
  }
});

describe("mock data policy", () => {
  it("does not seed mock data on default startup", async () => {
    const config = makeConfig(false);
    const app = await buildApp({ config, staticRoot: null });
    try {
      const headers = await authHeaders(app);
      const accounts = await app.inject({ method: "GET", url: "/api/v1/accounts", headers });
      expect(accounts.statusCode).toBe(200);
      expect(accounts.json().items).toEqual([]);

      const domains = await app.inject({
        method: "GET",
        url: "/api/v1/domains?bucket=all",
        headers,
      });
      expect(domains.statusCode).toBe(200);
      expect(domains.json().total).toBe(0);

      const meta = await app.inject({ method: "GET", url: "/api/v1/meta", headers });
      expect(meta.statusCode).toBe(200);
      expect(meta.json().mockMode).toBe(false);
    } finally {
      await app.close();
    }
  });

  it("rejects explicit mock seeding when mock mode is disabled", async () => {
    const config = makeConfig(false);
    await expect(buildApp({ config, seed: true, staticRoot: null })).rejects.toThrow(
      /Mock 模式未开启/,
    );
  });

  it("keeps existing mock accounts readable and removable when mock mode is disabled", async () => {
    const config = makeConfig(true);
    let mockId = "";
    const enabledApp = await buildApp({ config, staticRoot: null });
    try {
      const database = openDatabase(config.dbPath);
      try {
        mockId = createMockAccount(database, {
          provider: "openprovider",
          label: "历史演示账号",
          masterKey: config.masterKey,
          credentials: { apiKey: "mock-key", apiSecret: "mock-secret" },
        }).id;
      } finally {
        closeDatabase(database);
      }
    } finally {
      await enabledApp.close();
    }

    const disabledConfig = { ...config, mockEnabled: false };
    const disabledApp = await buildApp({ config: disabledConfig, staticRoot: null });
    try {
      const headers = await authHeaders(disabledApp);
      const accounts = await disabledApp.inject({
        method: "GET",
        url: "/api/v1/accounts",
        headers,
      });
      expect(accounts.statusCode).toBe(200);
      expect(accounts.json().items.map((item: { id: string }) => item.id)).toContain(mockId);

      const removed = await disabledApp.inject({
        method: "POST",
        url: `/api/v1/accounts/${mockId}/remove`,
        headers,
        payload: {},
      });
      expect(removed.statusCode).toBe(200);
      const after = await disabledApp.inject({
        method: "GET",
        url: "/api/v1/accounts",
        headers,
      });
      expect(after.json().items).toEqual([]);
    } finally {
      await disabledApp.close();
    }
  });

  it("reports mockMode and keeps existing mock account tests working when enabled", async () => {
    const config = makeConfig(true);
    const app = await buildApp({ config, staticRoot: null });
    try {
      const headers = await authHeaders(app);
      const meta = await app.inject({ method: "GET", url: "/api/v1/meta", headers });
      expect(meta.json().mockMode).toBe(true);

      const database = openDatabase(config.dbPath);
      let mockId = "";
      try {
        mockId = createMockAccount(database, {
          provider: "openprovider",
          label: "演示账号",
          masterKey: config.masterKey,
          credentials: { apiKey: "mock-key", apiSecret: "mock-secret" },
        }).id;
      } finally {
        closeDatabase(database);
      }
      const tested = await app.inject({
        method: "POST",
        url: `/api/v1/accounts/${mockId}/test`,
        headers,
        payload: {},
      });
      expect(tested.statusCode).toBe(200);
      expect(tested.json().ok).toBe(true);
    } finally {
      await app.close();
    }
  });
});
