import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import type { AppConfig } from "../src/config.js";
import { type AppDatabase, closeDatabase, openDatabase } from "../src/db/client.js";
import { isSameHostRequest } from "../src/network/local.js";

const TOKEN = "ops-test-token-0123456789abcdef";
const LOCAL_HOST = "127.0.0.1:8765";
const disposers: Array<() => Promise<void>> = [];

afterEach(async () => {
  while (disposers.length > 0) await disposers.pop()?.();
});

function makeConfig(directory: string): AppConfig {
  return {
    host: "127.0.0.1",
    port: 0,
    portAuto: true,
    dataDir: directory,
    dbPath: path.join(directory, "test.sqlite"),
    sessionSecret: "test-session-secret-test-session-secret",
    masterKey: Buffer.alloc(32, 7),
    staticRoot: "",
    logger: false,
    authMode: "password",
    lanAccess: false,
    appShell: "browser",
    lifecycleControl: "off",
    mockEnabled: false,
    accountsDirectory: path.join(directory, "domain_accounts"),
  };
}

async function openOpsApp(): Promise<{
  app: FastifyInstance;
  database: AppDatabase;
  actions: string[];
}> {
  const directory = mkdtempSync(path.join(tmpdir(), "domain-dashboard-ops-"));
  const config = makeConfig(directory);
  const database = openDatabase(config.dbPath);
  const actions: string[] = [];
  const app = await buildApp({
    config,
    database,
    seed: false,
    staticRoot: null,
    opsControl: {
      token: TOKEN,
      onShutdown: () => actions.push("stop"),
    },
  });
  disposers.push(async () => {
    await app.close();
    closeDatabase(database);
    rmSync(directory, { recursive: true, force: true });
  });
  return { app, database, actions };
}

async function postShutdown(
  app: FastifyInstance,
  options: {
    token?: string;
    remoteAddress?: string;
    host?: string;
    payload?: unknown;
  } = {},
) {
  return app.inject({
    method: "POST",
    url: "/api/v1/system/ops/shutdown",
    remoteAddress: options.remoteAddress ?? "127.0.0.1",
    headers: {
      host: options.host ?? LOCAL_HOST,
      ...(options.token !== undefined ? { "x-ops-token": options.token } : {}),
    },
    ...(options.payload !== undefined ? { payload: options.payload as object } : {}),
  });
}

async function waitForShutdown(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 10));
}

describe("same-host ops request guard", () => {
  it("accepts loopback and same-machine fixed-address requests only", () => {
    expect(
      isSameHostRequest({
        remoteAddress: "127.0.0.1",
        localAddress: "127.0.0.1",
        hostHeader: "127.0.0.1:8765",
      }),
    ).toBe(true);
    expect(
      isSameHostRequest({
        remoteAddress: "::ffff:127.0.0.1",
        localAddress: "::ffff:127.0.0.1",
        hostHeader: "localhost:8765",
      }),
    ).toBe(true);
    expect(
      isSameHostRequest({
        remoteAddress: "192.168.1.22",
        localAddress: "192.168.1.22",
        hostHeader: "192.168.1.22:8765",
      }),
    ).toBe(true);
    expect(
      isSameHostRequest({
        remoteAddress: "192.168.1.50",
        localAddress: "192.168.1.22",
        hostHeader: "192.168.1.22:8765",
      }),
    ).toBe(false);
    expect(
      isSameHostRequest({
        remoteAddress: "127.0.0.1",
        localAddress: "127.0.0.1",
        hostHeader: "evil.example:8765",
      }),
    ).toBe(false);
    expect(
      isSameHostRequest({
        remoteAddress: "127.0.0.1",
        localAddress: undefined,
        hostHeader: "127.0.0.1:8765",
      }),
    ).toBe(true);
  });
});

describe("POST /api/v1/system/ops/shutdown", () => {
  it("requires the ops token and a same-host request", async () => {
    const { app, actions } = await openOpsApp();

    const missing = await postShutdown(app, { payload: {} });
    expect(missing.statusCode).toBe(401);
    expect(missing.json().error.code).toBe("OPS_AUTH_REQUIRED");
    expect(missing.headers["cache-control"]).toBe("no-store");
    expect(missing.body).not.toContain(TOKEN);

    const wrong = await postShutdown(app, { token: `${TOKEN}-wrong`, payload: {} });
    expect(wrong.statusCode).toBe(401);
    expect(wrong.json().error.code).toBe("OPS_AUTH_REQUIRED");

    const remote = await postShutdown(app, {
      token: TOKEN,
      remoteAddress: "192.168.1.50",
      payload: {},
    });
    expect(remote.statusCode).toBe(403);
    expect(remote.json().error.code).toBe("OPS_LOCAL_ONLY");

    const badHost = await postShutdown(app, {
      token: TOKEN,
      host: "evil.example:8765",
      payload: {},
    });
    expect(badHost.statusCode).toBe(403);
    expect(badHost.json().error.code).toBe("OPS_LOCAL_ONLY");

    const badBody = await postShutdown(app, { token: TOKEN, payload: { force: "yes" } });
    expect(badBody.statusCode).toBe(400);
    expect(badBody.json().error.code).toBe("VALIDATION_ERROR");

    const unknownBody = await postShutdown(app, { token: TOKEN, payload: { force: false, x: 1 } });
    expect(unknownBody.statusCode).toBe(400);
    await waitForShutdown();
    expect(actions).toEqual([]);
  });

  it("reports busy work atomically and allows explicit force", async () => {
    const { app, database, actions } = await openOpsApp();
    const now = Date.now();
    database.sqlite
      .prepare(
        `INSERT INTO nameserver_batches
          (id, status, target_nameservers_json, domain_ids_json, batch_size, total_batches, summary_json, created_at, updated_at)
         VALUES (?, 'running', '[]', '[]', 50, 1, '{}', ?, ?)`,
      )
      .run("batch-ops-busy", now, now);
    database.sqlite
      .prepare(
        `INSERT INTO operations (id, action, status, created_at, summary_json)
         VALUES (?, 'nameservers.update', 'queued', ?, '{}')`,
      )
      .run("operation-ops-busy", now);

    const busy = await postShutdown(app, { token: TOKEN, payload: {} });
    expect(busy.statusCode).toBe(409);
    expect(busy.json().error).toMatchObject({
      code: "OPS_BUSY",
      details: { activeSyncRun: false, activeBatches: 1, runningOperations: 1 },
    });
    await waitForShutdown();
    expect(actions).toEqual([]);

    const forced = await postShutdown(app, { token: TOKEN, payload: { force: true } });
    expect(forced.statusCode).toBe(202);
    expect(forced.json()).toEqual({ accepted: true });
    expect(forced.headers.connection).toBe("close");
    expect(forced.headers["cache-control"]).toBe("no-store");

    const duplicate = await postShutdown(app, { token: TOKEN, payload: {} });
    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json().error.code).toBe("OPS_IN_PROGRESS");
    await waitForShutdown();
    expect(actions).toEqual(["stop"]);
  });

  it("accepts a clean shutdown without requiring browser auth or CSRF", async () => {
    const { app, actions } = await openOpsApp();
    const accepted = await postShutdown(app, { token: TOKEN, payload: {} });
    expect(accepted.statusCode).toBe(202);
    expect(accepted.json()).toEqual({ accepted: true });
    await waitForShutdown();
    expect(actions).toEqual(["stop"]);
  });
});
