import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import type { AppConfig } from "../src/config.js";

const directory = mkdtempSync(path.join(tmpdir(), "domain-dashboard-lan-"));
const config: AppConfig = {
  host: "0.0.0.0",
  port: 0,
  portAuto: true,
  dataDir: directory,
  dbPath: path.join(directory, "lan.sqlite"),
  sessionSecret: "test-session-secret-test-session-secret",
  masterKey: Buffer.alloc(32, 9),
  staticRoot: "",
  logger: false,
  authMode: "password",
  lanAccess: true,
  appShell: "browser",
  lifecycleControl: "off",
  mockEnabled: false,
  accountsDirectory: path.join(directory, "domain_accounts"),
};

let app: FastifyInstance;
const password = "lan-pass";

beforeAll(async () => {
  app = await buildApp({ config, seed: false, staticRoot: null });
});

afterAll(async () => {
  await app.close();
  rmSync(directory, { recursive: true, force: true });
});

describe("LAN first-run setup", () => {
  it("marks setup as local-only for a LAN request", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/auth/status",
      remoteAddress: "192.168.1.50",
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      authMode: "password",
      lanAccess: true,
      setupRequired: true,
      setupAllowed: false,
      authenticated: false,
      user: null,
    });
  });

  it("rejects setup from a LAN address", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/auth/setup",
      remoteAddress: "192.168.1.50",
      payload: { password },
    });
    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe("SETUP_LOCAL_ONLY");
  });

  it("allows setup from loopback", async () => {
    const status = await app.inject({
      method: "GET",
      url: "/api/v1/auth/status",
      remoteAddress: "127.0.0.1",
    });
    expect(status.json()).toMatchObject({ lanAccess: true, setupAllowed: true });

    const empty = await app.inject({
      method: "POST",
      url: "/api/v1/auth/setup",
      remoteAddress: "127.0.0.1",
      payload: { password: "" },
    });
    expect(empty.statusCode).toBe(400);

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/auth/setup",
      remoteAddress: "127.0.0.1",
      payload: { password },
    });
    expect(response.statusCode).toBe(201);
    expect(response.cookies.find((cookie) => cookie.name === "dd_session")?.value).toBeTruthy();
  });

  it("requires login from LAN after setup", async () => {
    const status = await app.inject({
      method: "GET",
      url: "/api/v1/auth/status",
      remoteAddress: "192.168.1.50",
    });
    expect(status.json()).toMatchObject({
      setupRequired: false,
      setupAllowed: false,
      authenticated: false,
    });

    const login = await app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      remoteAddress: "192.168.1.50",
      payload: { password },
    });
    expect(login.statusCode).toBe(200);
    const session = login.cookies.find((cookie) => cookie.name === "dd_session");
    expect(session?.value).toBeTruthy();

    const domains = await app.inject({
      method: "GET",
      url: "/api/v1/domains",
      remoteAddress: "192.168.1.50",
      headers: { cookie: `dd_session=${session?.value ?? ""}` },
    });
    expect(domains.statusCode).toBe(200);
  });
});
