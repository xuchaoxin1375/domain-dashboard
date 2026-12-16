import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import type { AppConfig } from "../src/config.js";

const directory = mkdtempSync(path.join(tmpdir(), "domain-dashboard-static-"));
const staticRoot = path.join(directory, "dist");
const assetPath = path.join(staticRoot, "assets", "index-abc123.js");
const assetBody = `export const payload = "${"a".repeat(4096)}";\n`;

const config: AppConfig = {
  host: "127.0.0.1",
  port: 0,
  portAuto: true,
  dataDir: directory,
  dbPath: path.join(directory, "test.sqlite"),
  sessionSecret: "test-session-secret-test-session-secret",
  masterKey: Buffer.alloc(32, 3),
  staticRoot,
  logger: false,
  authMode: "off",
  lanAccess: false,
  appShell: "browser",
  lifecycleControl: "off",
  mockEnabled: true,
  accountsDirectory: path.join(directory, "domain_accounts"),
};

let app: FastifyInstance;

beforeAll(async () => {
  mkdirSync(path.dirname(assetPath), { recursive: true });
  writeFileSync(path.join(staticRoot, "index.html"), "<!doctype html><title>test</title>");
  writeFileSync(assetPath, assetBody);
  app = await buildApp({ config, seed: true });
});

afterAll(async () => {
  await app.close();
  rmSync(directory, { recursive: true, force: true });
});

describe("static asset compression", () => {
  it("serves large hashed assets with gzip and Vary", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/assets/index-abc123.js",
      headers: { "accept-encoding": "gzip" },
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers["content-encoding"]).toBe("gzip");
    expect(String(response.headers.vary).toLowerCase()).toContain("accept-encoding");
    expect(gunzipSync(response.rawPayload).toString("utf8")).toBe(assetBody);
  });

  it("compresses large JSON API responses", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/domains?pageSize=200",
      headers: { "accept-encoding": "gzip" },
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers["content-encoding"]).toBe("gzip");
    expect(String(response.headers.vary).toLowerCase()).toContain("accept-encoding");
    const payload = JSON.parse(gunzipSync(response.rawPayload).toString("utf8"));
    expect(payload.items).toHaveLength(200);
  });

  it("falls back to identity without Accept-Encoding", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/assets/index-abc123.js",
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers["content-encoding"]).toBeUndefined();
    expect(response.body).toBe(assetBody);
  });

  it("keeps conditional requests working for compressed assets", async () => {
    const first = await app.inject({
      method: "GET",
      url: "/assets/index-abc123.js",
      headers: { "accept-encoding": "gzip" },
    });
    const etag = first.headers.etag;
    expect(etag).toBeTruthy();

    const cached = await app.inject({
      method: "GET",
      url: "/assets/index-abc123.js",
      headers: { "accept-encoding": "gzip", "if-none-match": etag as string },
    });

    expect(cached.statusCode).toBe(304);
    expect(cached.rawPayload.length).toBe(0);
  });
});
