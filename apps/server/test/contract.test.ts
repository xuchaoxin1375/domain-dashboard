import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ERROR_CODES } from "@domain-dashboard/shared";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp, type RegisteredRoute } from "../src/app.js";
import type { AppConfig } from "../src/config.js";

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
const OPENAPI_SNAPSHOT = path.join(repoRoot, "docs", "design", "openapi.json");
const API_CONTRACT_DOC = path.join(repoRoot, "docs", "design", "api-contract.md");
const HIDDEN_META_ROUTES = new Set(["GET /api/v1/openapi.json"]);

const directory = mkdtempSync(path.join(tmpdir(), "domain-dashboard-contract-"));
const registeredRoutes: RegisteredRoute[] = [];
let app: FastifyInstance;

const config: AppConfig = {
  host: "127.0.0.1",
  port: 0,
  portAuto: true,
  dataDir: directory,
  dbPath: path.join(directory, "contract.sqlite"),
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

function normalizeRoutePath(url: string): string {
  const withoutTrailingSlash = url.length > 1 ? url.replace(/\/+$/, "") : url;
  return withoutTrailingSlash.replace(/:([A-Za-z0-9_]+)/g, "{$1}");
}

function routeKey(method: string, url: string): string {
  return `${method.toUpperCase()} ${normalizeRoutePath(url)}`;
}

function collectDocumentOperations(document: {
  paths?: Record<string, Record<string, unknown>>;
}): Map<string, Record<string, unknown>> {
  const operations = new Map<string, Record<string, unknown>>();
  const methods = ["get", "post", "put", "patch", "delete", "options", "head"];
  for (const [url, pathItem] of Object.entries(document.paths ?? {})) {
    for (const method of methods) {
      const operation = pathItem[method];
      if (operation && typeof operation === "object") {
        operations.set(`${method.toUpperCase()} ${url}`, operation as Record<string, unknown>);
      }
    }
  }
  return operations;
}

beforeAll(async () => {
  app = await buildApp({
    config,
    seed: false,
    staticRoot: null,
    opsControl: { token: "contract-test-placeholder", onShutdown: () => {} },
    onRoute: (route) => registeredRoutes.push(route),
  });
});

afterAll(async () => {
  await app.close();
  rmSync(directory, { recursive: true, force: true });
});

describe("API contract gate", () => {
  it("serves an OpenAPI 3.1 document with no-store caching", async () => {
    const response = await app.inject({ method: "GET", url: "/api/v1/openapi.json" });
    expect(response.statusCode).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    const document = response.json();
    expect(document.openapi).toBe("3.1.0");
    expect(document.info.title).toBe("domain-dashboard API");
  });

  it("covers every registered /api/v1 route in OpenAPI and declares response schemas", async () => {
    const response = await app.inject({ method: "GET", url: "/api/v1/openapi.json" });
    const document = response.json() as { paths?: Record<string, Record<string, unknown>> };
    const operations = collectDocumentOperations(document);

    const expected = new Set<string>();
    for (const route of registeredRoutes) {
      const methods = Array.isArray(route.method) ? route.method : [route.method];
      for (const method of methods) {
        const upper = method.toUpperCase();
        if (upper === "HEAD" || !route.url.startsWith("/api/v1")) continue;
        const key = routeKey(upper, route.url);
        if (HIDDEN_META_ROUTES.has(key)) continue;
        expected.add(key);
      }
    }
    const actual = new Set(operations.keys());
    expect([...expected].filter((key) => !actual.has(key)).sort()).toEqual([]);
    expect([...actual].filter((key) => !expected.has(key)).sort()).toEqual([]);

    const missingResponseContent: string[] = [];
    for (const [key, operation] of operations) {
      const responses = (operation.responses ?? {}) as Record<string, Record<string, unknown>>;
      const successResponses = Object.entries(responses).filter(([status]) =>
        /^2\d\d$/.test(status),
      );
      if (successResponses.length === 0) {
        missingResponseContent.push(key);
        continue;
      }
      for (const [status, responseDefinition] of successResponses) {
        if (status === "204") continue;
        const content = responseDefinition.content as Record<string, unknown> | undefined;
        if (!content || Object.keys(content).length === 0) {
          missingResponseContent.push(`${key} ${status}`);
        }
      }
    }
    expect(missingResponseContent).toEqual([]);
  });

  it("keeps docs/design/openapi.json in sync with the generated document", async () => {
    const response = await app.inject({ method: "GET", url: "/api/v1/openapi.json" });
    const actual = response.json();
    const expected = JSON.parse(readFileSync(OPENAPI_SNAPSHOT, "utf8"));
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      throw new Error(
        "OpenAPI snapshot is stale. Run `pnpm openapi:generate` and review docs/design/openapi.json.",
      );
    }
  });

  it("keeps the API contract error table aligned with shared ERROR_CODES", () => {
    const markdown = readFileSync(API_CONTRACT_DOC, "utf8");
    const errorSection = markdown.split("## 错误模型")[1]?.split("\n## ")[0] ?? "";
    const documented = new Set<string>();
    for (const match of errorSection.matchAll(/^\|\s*[^|]+\|\s*`([A-Z0-9_]+)`\s*\|/gm)) {
      if (match[1]) documented.add(match[1]);
    }
    expect([...documented].sort()).toEqual([...ERROR_CODES].sort());
  });

  it("returns VALIDATION_ERROR details for invalid query parameters", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/domains?pageSize=999",
    });
    expect(response.statusCode).toBe(400);
    const body = response.json() as {
      error: { code: string; details: Array<{ path: Array<string | number>; message: string }> };
    };
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(Array.isArray(body.error.details)).toBe(true);
    expect(body.error.details.some((issue) => issue.path.includes("pageSize"))).toBe(true);
  });

  it("maps Fastify rate-limit errors to the RATE_LIMITED error envelope", async () => {
    let response = await app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      payload: { password: "not-used-in-offline-mode" },
    });
    for (let attempt = 0; attempt < 6 && response.statusCode !== 429; attempt += 1) {
      response = await app.inject({
        method: "POST",
        url: "/api/v1/auth/login",
        payload: { password: "not-used-in-offline-mode" },
      });
    }
    expect(response.statusCode).toBe(429);
    expect(response.json()).toMatchObject({ error: { code: "RATE_LIMITED" } });
  });
});
