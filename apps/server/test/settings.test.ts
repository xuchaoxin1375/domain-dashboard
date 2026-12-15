import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import type { AppConfig } from "../src/config.js";
import { closeDatabase, openDatabase } from "../src/db/client.js";
import { getSetting, setSetting } from "../src/db/settings.js";

const dir = mkdtempSync(path.join(tmpdir(), "domain-dashboard-settings-"));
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
  spaceshipConfigPath: path.join(dir, "spaceship_config.csv"),
  accountsDirectory: path.join(dir, "domain_accounts"),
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

async function authenticate(target: FastifyInstance): Promise<void> {
  const login = await target.inject({
    method: "POST",
    url: "/api/v1/auth/login",
    payload: { password: "test-password-123" },
  });
  expect(login.statusCode).toBe(200);
  csrf = (login.json() as { csrfToken: string }).csrfToken;
  const session = login.cookies.find((item) => item.name === "dd_session");
  expect(session?.value).toBeTruthy();
  cookie = `dd_session=${session?.value ?? ""}`;
}

beforeAll(async () => {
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
  rmSync(dir, { recursive: true, force: true });
});

describe("settings API", () => {
  it("requires authentication and CSRF for settings access", async () => {
    const anonymous = await app.inject({ method: "GET", url: "/api/v1/settings" });
    expect(anonymous.statusCode).toBe(401);
    const noCsrf = await app.inject({
      method: "PATCH",
      url: "/api/v1/settings",
      headers: readHeaders(),
      payload: { sync: { skipFreshMinutes: 30 } },
    });
    expect(noCsrf.statusCode).toBe(403);
    expect(noCsrf.json().error.code).toBe("CSRF_INVALID");
  });

  it("returns defaults, validates updates and persists them across restarts", async () => {
    const initial = await app.inject({
      method: "GET",
      url: "/api/v1/settings",
      headers: readHeaders(),
    });
    expect(initial.statusCode).toBe(200);
    expect(initial.json()).toEqual({ sync: { skipFreshMinutes: 0 } });

    for (const payload of [
      { sync: { skipFreshMinutes: -1 } },
      { sync: { skipFreshMinutes: 1441 } },
      { sync: { skipFreshMinutes: 1.5 } },
      { sync: { skipFreshMinutes: "60" } },
      { sync: {} },
      {},
      { sync: { skipFreshMinutes: 60, extra: true } },
      { sync: { skipFreshMinutes: 60 }, auth: { password_hash: "x" } },
    ]) {
      const invalid = await app.inject({
        method: "PATCH",
        url: "/api/v1/settings",
        headers: writeHeaders(),
        payload,
      });
      expect(invalid.statusCode).toBe(400);
      expect(invalid.json().error.code).toBe("VALIDATION_ERROR");
    }
    const unchanged = await app.inject({
      method: "GET",
      url: "/api/v1/settings",
      headers: readHeaders(),
    });
    expect(unchanged.json()).toEqual({ sync: { skipFreshMinutes: 0 } });

    const updated = await app.inject({
      method: "PATCH",
      url: "/api/v1/settings",
      headers: writeHeaders(),
      payload: { sync: { skipFreshMinutes: 60 } },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toEqual({ sync: { skipFreshMinutes: 60 } });

    const saved = await app.inject({
      method: "GET",
      url: "/api/v1/settings",
      headers: readHeaders(),
    });
    expect(saved.json()).toEqual({ sync: { skipFreshMinutes: 60 } });

    await app.close();
    const database = openDatabase(config.dbPath);
    expect(getSetting(database, "sync.skipFreshMinutes")).toBe("60");
    closeDatabase(database);

    app = await buildApp({ config, seed: false, staticRoot: null });
    await authenticate(app);
    const afterRestart = await app.inject({
      method: "GET",
      url: "/api/v1/settings",
      headers: readHeaders(),
    });
    expect(afterRestart.statusCode).toBe(200);
    expect(afterRestart.json()).toEqual({ sync: { skipFreshMinutes: 60 } });
  });

  it("falls back to default when a stored value is corrupted and overwrites on save", async () => {
    await app.close();
    const database = openDatabase(config.dbPath);
    setSetting(database, "sync.skipFreshMinutes", "not-a-number");
    closeDatabase(database);

    app = await buildApp({ config, seed: false, staticRoot: null });
    await authenticate(app);
    const corrupted = await app.inject({
      method: "GET",
      url: "/api/v1/settings",
      headers: readHeaders(),
    });
    expect(corrupted.statusCode).toBe(200);
    expect(corrupted.json()).toEqual({ sync: { skipFreshMinutes: 0 } });

    const repaired = await app.inject({
      method: "PATCH",
      url: "/api/v1/settings",
      headers: writeHeaders(),
      payload: { sync: { skipFreshMinutes: 30 } },
    });
    expect(repaired.statusCode).toBe(200);
    expect(repaired.json()).toEqual({ sync: { skipFreshMinutes: 30 } });
  });
});
