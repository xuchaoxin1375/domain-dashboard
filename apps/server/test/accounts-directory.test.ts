import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { type AppConfig, repoRoot } from "../src/config.js";

const dir = mkdtempSync(path.join(os.tmpdir(), "domain-dashboard-directory-picker-"));
const accountsDir = path.join(dir, "accounts");
const emptyDir = path.join(accountsDir, "empty");
const subDir = path.join(accountsDir, "sub");
const unreadableDir = path.join(dir, "unreadable");
const accountsFile = path.join(dir, "not-a-directory.txt");
const missingDir = path.join(dir, "missing");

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
  authMode: "password",
  lanAccess: false,
  appShell: "browser",
  lifecycleControl: "off",
  mockEnabled: false,
  accountsDirectory: accountsDir,
};

let app: FastifyInstance;
let cookie = "";
let csrf = "";

function readHeaders(): Record<string, string> {
  return { cookie };
}

function writeHeaders(): Record<string, string> {
  return { cookie, "x-csrf-token": csrf };
}

beforeAll(async () => {
  mkdirSync(emptyDir, { recursive: true });
  mkdirSync(subDir, { recursive: true });
  mkdirSync(unreadableDir, { recursive: true });
  writeFileSync(path.join(accountsDir, "one.csv"), "provider\nspaceship\n", "utf8");
  writeFileSync(path.join(accountsDir, "two.CSV"), "provider\nhostinger\n", "utf8");
  writeFileSync(path.join(accountsDir, "note.txt"), "not csv", "utf8");
  writeFileSync(path.join(subDir, "nested.csv"), "provider\n", "utf8");
  writeFileSync(accountsFile, "not a directory", "utf8");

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
});

afterAll(async () => {
  await app.close();
  try {
    if (process.platform !== "win32") chmodSync(unreadableDir, 0o755);
  } catch {
    /* Temp cleanup ignores platform chmod errors. */
  }
  rmSync(dir, { recursive: true, force: true });
});

describe("account directory validation", () => {
  it("requires authentication and CSRF for validation", async () => {
    const anonymous = await app.inject({
      method: "POST",
      url: "/api/v1/settings/accounts-directory/validate",
      payload: { directory: accountsDir },
    });
    expect(anonymous.statusCode).toBe(401);
    const noCsrf = await app.inject({
      method: "POST",
      url: "/api/v1/settings/accounts-directory/validate",
      headers: readHeaders(),
      payload: { directory: accountsDir },
    });
    expect(noCsrf.statusCode).toBe(403);
    expect(noCsrf.json().error.code).toBe("CSRF_INVALID");
  });

  it("validates existing directories, counts CSV files and reports normalized paths", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/settings/accounts-directory/validate",
      headers: writeHeaders(),
      payload: { directory: `  ${accountsDir}  ` },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      valid: true,
      status: "ok",
      input: accountsDir,
      directory: path.resolve(accountsDir),
      message: "目录可用",
      csvFileCount: 2,
    });

    const relative = path.relative(repoRoot, accountsDir);
    const relativeResponse = await app.inject({
      method: "POST",
      url: "/api/v1/settings/accounts-directory/validate",
      headers: writeHeaders(),
      payload: { directory: relative },
    });
    expect(relativeResponse.statusCode).toBe(200);
    expect(relativeResponse.json()).toMatchObject({
      valid: true,
      status: "ok",
      input: relative,
      directory: path.resolve(repoRoot, relative),
      csvFileCount: 2,
    });
  });

  it("returns structured invalid states for missing paths and files", async () => {
    const missing = await app.inject({
      method: "POST",
      url: "/api/v1/settings/accounts-directory/validate",
      headers: writeHeaders(),
      payload: { directory: missingDir },
    });
    expect(missing.statusCode).toBe(200);
    expect(missing.json()).toEqual({
      valid: false,
      status: "not_found",
      input: missingDir,
      directory: path.resolve(missingDir),
      message: `目录不存在：${path.resolve(missingDir)}`,
      csvFileCount: null,
    });

    const notDirectory = await app.inject({
      method: "POST",
      url: "/api/v1/settings/accounts-directory/validate",
      headers: writeHeaders(),
      payload: { directory: accountsFile },
    });
    expect(notDirectory.statusCode).toBe(200);
    expect(notDirectory.json()).toMatchObject({
      valid: false,
      status: "not_directory",
      directory: path.resolve(accountsFile),
      csvFileCount: null,
    });
    expect(notDirectory.json().message).toContain("不是目录");

    for (const payload of [
      { directory: "" },
      { directory: "x".repeat(4097) },
      { directory: 123 },
      { directory: accountsDir, extra: true },
    ]) {
      const malformed = await app.inject({
        method: "POST",
        url: "/api/v1/settings/accounts-directory/validate",
        headers: writeHeaders(),
        payload,
      });
      expect(malformed.statusCode).toBe(400);
      expect(malformed.json().error.code).toBe("VALIDATION_ERROR");
    }
  });

  it.skipIf(process.platform === "win32")("reports unreadable directories", async () => {
    chmodSync(unreadableDir, 0o000);
    try {
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/settings/accounts-directory/validate",
        headers: writeHeaders(),
        payload: { directory: unreadableDir },
      });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({
        valid: false,
        status: "unreadable",
        csvFileCount: null,
      });
      expect(response.json().message).toContain("无法读取目录");
    } finally {
      chmodSync(unreadableDir, 0o755);
    }
  });

  it("rejects invalid directories when saving settings or import directories", async () => {
    const settingsMissing = await app.inject({
      method: "PATCH",
      url: "/api/v1/settings",
      headers: writeHeaders(),
      payload: { accounts: { directory: missingDir } },
    });
    expect(settingsMissing.statusCode).toBe(404);
    expect(settingsMissing.json().error.code).toBe("CONFIG_NOT_FOUND");

    const settingsFile = await app.inject({
      method: "PATCH",
      url: "/api/v1/settings",
      headers: writeHeaders(),
      payload: { accounts: { directory: accountsFile } },
    });
    expect(settingsFile.statusCode).toBe(404);
    expect(settingsFile.json().error.code).toBe("CONFIG_NOT_FOUND");
    expect(settingsFile.json().error.message).toContain("不是目录");

    const importFile = await app.inject({
      method: "PATCH",
      url: "/api/v1/import/accounts/directory",
      headers: writeHeaders(),
      payload: { directory: accountsFile },
    });
    expect(importFile.statusCode).toBe(404);
    expect(importFile.json().error.code).toBe("CONFIG_NOT_FOUND");

    const unchanged = await app.inject({
      method: "GET",
      url: "/api/v1/settings",
      headers: readHeaders(),
    });
    expect(unchanged.json().accounts.directory).toBe(path.resolve(accountsDir));
  });

  it.skipIf(process.platform === "win32")(
    "rejects unreadable directories when saving",
    async () => {
      chmodSync(unreadableDir, 0o000);
      try {
        const settingsResponse = await app.inject({
          method: "PATCH",
          url: "/api/v1/settings",
          headers: writeHeaders(),
          payload: { accounts: { directory: unreadableDir } },
        });
        expect(settingsResponse.statusCode).toBe(404);
        expect(settingsResponse.json().error.code).toBe("CONFIG_NOT_FOUND");
        expect(settingsResponse.json().error.message).toContain("无法读取");

        const importResponse = await app.inject({
          method: "PATCH",
          url: "/api/v1/import/accounts/directory",
          headers: writeHeaders(),
          payload: { directory: unreadableDir },
        });
        expect(importResponse.statusCode).toBe(404);
        expect(importResponse.json().error.code).toBe("CONFIG_NOT_FOUND");
      } finally {
        chmodSync(unreadableDir, 0o755);
      }
    },
  );
});
