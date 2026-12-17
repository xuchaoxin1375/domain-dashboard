import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import type { AppConfig } from "../src/config.js";
import { type AppDatabase, closeDatabase, openDatabase } from "../src/db/client.js";
import { hasNewerBuildArtifacts } from "../src/routes/health.js";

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
    authMode: "off",
    lanAccess: false,
    appShell: "browser",
    lifecycleControl: "off",
    mockEnabled: false,
    accountsDirectory: path.join(directory, "domain_accounts"),
  };
}

async function openApi(options: {
  startedAt: Date;
  buildDir: string;
}): Promise<{ app: FastifyInstance; database: AppDatabase }> {
  const directory = mkdtempSync(path.join(tmpdir(), "domain-dashboard-health-"));
  const config = makeConfig(directory);
  const database = openDatabase(config.dbPath);
  const app = await buildApp({
    config,
    database,
    seed: false,
    staticRoot: null,
    startedAt: options.startedAt,
    serverBuildDir: options.buildDir,
  });
  disposers.push(async () => {
    await app.close();
    closeDatabase(database);
    rmSync(directory, { recursive: true, force: true });
  });
  return { app, database };
}

describe("health build metadata", () => {
  it("returns startedAt and detects build artifacts newer than process start", async () => {
    const directory = mkdtempSync(path.join(tmpdir(), "domain-dashboard-build-"));
    const buildDir = path.join(directory, "dist");
    mkdirSync(path.join(buildDir, "nested"), { recursive: true });
    const buildFile = path.join(buildDir, "nested", "index.js");
    writeFileSync(buildFile, "console.log('built');", "utf8");
    const startedAt = new Date("2026-12-17T10:00:00.000Z");
    writeFileSync(buildFile, "console.log('built');", "utf8");
    utimesSync(
      buildFile,
      new Date("2026-12-17T09:59:00.000Z"),
      new Date("2026-12-17T09:59:00.000Z"),
    );

    const first = await openApi({ startedAt, buildDir });
    const before = await first.app.inject({ method: "GET", url: "/api/v1/health" });
    expect(before.statusCode).toBe(200);
    expect(before.json()).toMatchObject({
      status: "ok",
      service: "domain-dashboard",
      database: "ok",
      startedAt: startedAt.toISOString(),
      buildChanged: false,
    });

    utimesSync(
      buildFile,
      new Date("2026-12-17T10:00:01.000Z"),
      new Date("2026-12-17T10:00:01.000Z"),
    );
    const after = await first.app.inject({ method: "GET", url: "/api/v1/health" });
    expect(after.statusCode).toBe(200);
    expect(after.json()).toMatchObject({
      startedAt: startedAt.toISOString(),
      buildChanged: true,
    });

    expect(hasNewerBuildArtifacts(path.join(directory, "missing"), startedAt.getTime())).toBe(
      false,
    );
    rmSync(directory, { recursive: true, force: true });
  });

  it("rounds uptime from the supplied start time without exposing internals", async () => {
    const directory = mkdtempSync(path.join(tmpdir(), "domain-dashboard-build-empty-"));
    const startedAt = new Date(Date.now() - 5000);
    const { app } = await openApi({ startedAt, buildDir: path.join(directory, "missing") });
    const response = await app.inject({ method: "GET", url: "/api/v1/health" });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.uptimeSeconds).toBeGreaterThanOrEqual(4);
    expect(body.buildChanged).toBe(false);
    expect(JSON.stringify(body)).not.toMatch(/dataDir|buildDir|token|127\.0\.0\.1/i);
    rmSync(directory, { recursive: true, force: true });
  });
});
