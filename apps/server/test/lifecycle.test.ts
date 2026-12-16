import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import type { AppConfig, AppShell, LifecycleControl } from "../src/config.js";
import { type AppDatabase, closeDatabase, openDatabase } from "../src/db/client.js";
import type { LifecycleHooks } from "../src/routes/lifecycle.js";

const LOCAL_HOST = "127.0.0.1:8765";

interface TestContext {
  app: FastifyInstance;
  database: AppDatabase;
  actions: string[];
  hooks: LifecycleHooks | null;
  dispose: () => Promise<void>;
}

const disposers: Array<() => Promise<void>> = [];

async function openTestApp(
  options: { shell?: AppShell; control?: LifecycleControl; withHandler?: boolean } = {},
): Promise<TestContext> {
  const directory = mkdtempSync(path.join(tmpdir(), "domain-dashboard-lifecycle-"));
  const config: AppConfig = {
    host: "127.0.0.1",
    port: 0,
    portAuto: true,
    dataDir: directory,
    dbPath: path.join(directory, "test.sqlite"),
    sessionSecret: "test-session-secret-test-session-secret",
    masterKey: Buffer.alloc(32, 7),
    staticRoot: "",
    logger: false,
    authMode: "off",
    lanAccess: false,
    appShell: options.shell ?? "webui",
    lifecycleControl: options.control ?? "local",
    mockEnabled: false,
    accountsDirectory: path.join(directory, "domain_accounts"),
  };
  const database = openDatabase(config.dbPath);
  const actions: string[] = [];
  const hooks: LifecycleHooks | null =
    options.withHandler === false ? null : { onShutdown: (action) => actions.push(action) };
  const app = await buildApp({
    config,
    database,
    seed: false,
    staticRoot: null,
    ...(hooks ? { lifecycle: hooks } : {}),
  });
  const dispose = async () => {
    await app.close();
    closeDatabase(database);
    rmSync(directory, { recursive: true, force: true });
  };
  disposers.push(dispose);
  return { app, database, actions, hooks, dispose };
}

async function offSession(app: FastifyInstance): Promise<Record<string, string>> {
  const response = await app.inject({
    method: "GET",
    url: "/api/v1/auth/status",
    remoteAddress: "127.0.0.1",
    headers: { host: LOCAL_HOST },
  });
  expect(response.statusCode).toBe(200);
  const body = response.json() as { csrfToken?: string };
  expect(body.csrfToken).toBeTruthy();
  const session = response.cookies.find((cookie) => cookie.name === "dd_session")?.value;
  expect(session).toBeTruthy();
  return {
    cookie: `dd_session=${session ?? ""}`,
    "x-csrf-token": body.csrfToken ?? "",
    host: LOCAL_HOST,
  };
}

async function waitForShutdown(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 10));
}

afterEach(async () => {
  while (disposers.length > 0) {
    await disposers.pop()?.();
  }
});

describe("runtime capabilities", () => {
  it("reports browser-off, webui-local and managed capabilities", async () => {
    const off = await openTestApp({ shell: "browser", control: "off", withHandler: false });
    const offStatus = await off.app.inject({
      method: "GET",
      url: "/api/v1/auth/status",
      remoteAddress: "127.0.0.1",
      headers: { host: LOCAL_HOST },
    });
    expect(offStatus.json().runtime).toEqual({
      host: "browser",
      actions: { stopService: false, restartService: false },
    });

    const local = await openTestApp({ shell: "webui", control: "local" });
    const localStatus = await local.app.inject({
      method: "GET",
      url: "/api/v1/auth/status",
      remoteAddress: "127.0.0.1",
      headers: { host: LOCAL_HOST },
    });
    expect(localStatus.json().runtime).toEqual({
      host: "webui",
      actions: { stopService: true, restartService: false },
    });

    const managed = await openTestApp({ shell: "webui", control: "managed" });
    const managedStatus = await managed.app.inject({
      method: "GET",
      url: "/api/v1/auth/status",
      remoteAddress: "127.0.0.1",
      headers: { host: LOCAL_HOST },
    });
    expect(managedStatus.json().runtime).toEqual({
      host: "webui",
      actions: { stopService: true, restartService: true },
    });
  });
});

describe("lifecycle endpoint guards", () => {
  it("rejects disabled lifecycle control", async () => {
    const { app } = await openTestApp({ control: "off", withHandler: false });
    const headers = await offSession(app);
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/system/lifecycle",
      remoteAddress: "127.0.0.1",
      headers,
      payload: { action: "stop" },
    });
    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe("LIFECYCLE_DISABLED");
  });

  it("requires CSRF, loopback request address and loopback Host", async () => {
    const { app } = await openTestApp();
    const headers = await offSession(app);

    const noCsrf = await app.inject({
      method: "POST",
      url: "/api/v1/system/lifecycle",
      remoteAddress: "127.0.0.1",
      headers: { cookie: headers.cookie ?? "", host: LOCAL_HOST },
      payload: { action: "stop" },
    });
    expect(noCsrf.statusCode).toBe(403);
    expect(noCsrf.json().error.code).toBe("CSRF_INVALID");

    const badHost = await app.inject({
      method: "POST",
      url: "/api/v1/system/lifecycle",
      remoteAddress: "127.0.0.1",
      headers: { ...headers, host: "evil.example:8765" },
      payload: { action: "stop" },
    });
    expect(badHost.statusCode).toBe(403);
    expect(badHost.json().error.code).toBe("LIFECYCLE_LOCAL_ONLY");

    const remote = await app.inject({
      method: "POST",
      url: "/api/v1/system/lifecycle",
      remoteAddress: "192.168.1.50",
      headers,
      payload: { action: "stop" },
    });
    expect(remote.statusCode).toBe(403);
    expect(remote.json().error.code).toBe("LIFECYCLE_LOCAL_ONLY");
  });

  it("validates request bodies strictly and rejects restart in local mode", async () => {
    const { app } = await openTestApp({ control: "local" });
    const headers = await offSession(app);

    const unknownField = await app.inject({
      method: "POST",
      url: "/api/v1/system/lifecycle",
      remoteAddress: "127.0.0.1",
      headers,
      payload: { action: "stop", extra: true },
    });
    expect(unknownField.statusCode).toBe(400);
    expect(unknownField.json().error.code).toBe("VALIDATION_ERROR");

    const invalidAction = await app.inject({
      method: "POST",
      url: "/api/v1/system/lifecycle",
      remoteAddress: "127.0.0.1",
      headers,
      payload: { action: "reboot" },
    });
    expect(invalidAction.statusCode).toBe(400);
    expect(invalidAction.json().error.code).toBe("VALIDATION_ERROR");

    const restart = await app.inject({
      method: "POST",
      url: "/api/v1/system/lifecycle",
      remoteAddress: "127.0.0.1",
      headers,
      payload: { action: "restart" },
    });
    expect(restart.statusCode).toBe(409);
    expect(restart.json().error.code).toBe("LIFECYCLE_RESTART_UNSUPPORTED");
  });
});

describe("lifecycle execution", () => {
  it("accepts stop once, reports in-progress duplicates and invokes handler", async () => {
    const { app, actions } = await openTestApp({ control: "local" });
    const headers = await offSession(app);

    const accepted = await app.inject({
      method: "POST",
      url: "/api/v1/system/lifecycle",
      remoteAddress: "127.0.0.1",
      headers,
      payload: { action: "stop" },
    });
    expect(accepted.statusCode).toBe(202);
    expect(accepted.headers.connection).toBe("close");
    expect(accepted.json()).toEqual({ accepted: true, action: "stop" });
    await waitForShutdown();
    expect(actions).toEqual(["stop"]);

    const duplicate = await app.inject({
      method: "POST",
      url: "/api/v1/system/lifecycle",
      remoteAddress: "127.0.0.1",
      headers,
      payload: { action: "stop" },
    });
    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json().error.code).toBe("LIFECYCLE_IN_PROGRESS");
    await waitForShutdown();
    expect(actions).toEqual(["stop"]);
  });

  it("accepts restart in managed mode", async () => {
    const { app, actions } = await openTestApp({ control: "managed" });
    const headers = await offSession(app);
    const accepted = await app.inject({
      method: "POST",
      url: "/api/v1/system/lifecycle",
      remoteAddress: "127.0.0.1",
      headers,
      payload: { action: "restart" },
    });
    expect(accepted.statusCode).toBe(202);
    expect(accepted.json()).toEqual({ accepted: true, action: "restart" });
    await waitForShutdown();
    expect(actions).toEqual(["restart"]);
  });

  it("exposes shared busy details to the lifecycle hooks", async () => {
    const { hooks, database } = await openTestApp();
    expect(hooks?.getBusyDetails?.()).toEqual({
      activeSyncRun: false,
      activeBatches: 0,
      runningOperations: 0,
    });
    const now = Date.now();
    database.sqlite
      .prepare(
        `INSERT INTO nameserver_batches
          (id, status, target_nameservers_json, domain_ids_json, batch_size, total_batches, summary_json, created_at, updated_at)
         VALUES (?, 'running', '[]', '[]', 50, 1, '{}', ?, ?)`,
      )
      .run("batch-hook-active", now, now);
    expect(hooks?.getBusyDetails?.()).toEqual({
      activeSyncRun: false,
      activeBatches: 1,
      runningOperations: 0,
    });
  });

  it("returns busy details for active work unless force is true", async () => {
    const { app, database, actions } = await openTestApp({ control: "local" });
    const headers = await offSession(app);
    const now = Date.now();
    database.sqlite
      .prepare(
        `INSERT INTO nameserver_batches
          (id, status, target_nameservers_json, domain_ids_json, batch_size, total_batches, summary_json, created_at, updated_at)
         VALUES (?, 'pending', '[]', '[]', 50, 1, '{}', ?, ?)`,
      )
      .run("batch-active", now, now);
    database.sqlite
      .prepare(
        `INSERT INTO operations (id, action, status, created_at, summary_json)
         VALUES (?, 'nameservers.update', 'queued', ?, '{}')`,
      )
      .run("operation-active", now);

    const blocked = await app.inject({
      method: "POST",
      url: "/api/v1/system/lifecycle",
      remoteAddress: "127.0.0.1",
      headers,
      payload: { action: "stop" },
    });
    expect(blocked.statusCode).toBe(409);
    expect(blocked.json().error.code).toBe("LIFECYCLE_BUSY");
    expect(blocked.json().error.details).toEqual({
      activeSyncRun: false,
      activeBatches: 1,
      runningOperations: 1,
    });
    expect(actions).toEqual([]);

    const forced = await app.inject({
      method: "POST",
      url: "/api/v1/system/lifecycle",
      remoteAddress: "127.0.0.1",
      headers,
      payload: { action: "stop", force: true },
    });
    expect(forced.statusCode).toBe(202);
    await waitForShutdown();
    expect(actions).toEqual(["stop"]);
  });
});
