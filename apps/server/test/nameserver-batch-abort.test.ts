import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { AppConfig } from "../src/config.js";

const providerState = vi.hoisted(() => ({
  calls: 0,
  mode: "rate_limited" as "rate_limited" | "auth" | "ok",
}));

vi.mock("../src/providers/index.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/providers/index.js")>();
  return {
    ...actual,
    createProvider: () =>
      ({
        updateNameservers: async (_ctx: unknown, _domain: unknown, target: string[]) => {
          providerState.calls += 1;
          if (providerState.mode === "rate_limited") {
            return {
              ok: false,
              errorCode: "PROVIDER_RATE_LIMITED",
              errorMessage: "429 rate limited",
            };
          }
          if (providerState.mode === "auth") {
            return { ok: false, errorCode: "PROVIDER_AUTH", errorMessage: "401 unauthorized" };
          }
          return { ok: true, nameservers: target, providerRequestId: "fake-ok" };
        },
      }) as never,
  };
});

const { buildApp } = await import("../src/app.js");

const dir = mkdtempSync(path.join(tmpdir(), "domain-dashboard-batch-abort-"));
const config: AppConfig = {
  host: "127.0.0.1",
  port: 0,
  portAuto: true,
  dataDir: dir,
  dbPath: path.join(dir, "test.sqlite"),
  sessionSecret: "test-session-secret-test-session-secret",
  masterKey: Buffer.alloc(32, 9),
  staticRoot: "",
  logger: false,
  authMode: "password",
  lanAccess: false,
  appShell: "browser",
  lifecycleControl: "off",
  mockEnabled: true,
  accountsDirectory: path.join(dir, "domain_accounts"),
};

let app: FastifyInstance;
let cookie = "";
let csrf = "";

function authHeaders() {
  return { cookie, "x-csrf-token": csrf };
}

function loginHeader(): Record<string, string> {
  return { cookie };
}

beforeAll(async () => {
  mkdirSync(config.accountsDirectory, { recursive: true });
  writeFileSync(
    path.join(config.accountsDirectory, "openprovider.csv"),
    "label,account,password\nImport OpenProvider,import-user,import-password\n",
    "utf8",
  );
  app = await buildApp({ config, seed: true, staticRoot: null });
  const setup = await app.inject({
    method: "POST",
    url: "/api/v1/auth/setup",
    payload: { password: "test-password-123" },
  });
  expect(setup.statusCode).toBe(201);
  const body = setup.json() as { csrfToken: string };
  csrf = body.csrfToken;
  const session = setup.cookies.find((item) => item.name === "dd_session");
  expect(session?.value).toBeTruthy();
  cookie = `dd_session=${session?.value ?? ""}`;
});

afterAll(async () => {
  await app.close();
  rmSync(dir, { recursive: true, force: true });
});

async function mockDomainIds(count: number): Promise<string[]> {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (let page = 1; page <= 8 && ids.length < count; page += 1) {
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/domains?page=${page}&pageSize=200&sort=name&order=asc&status=active`,
      headers: loginHeader(),
    });
    const items = response.json().items as Array<{
      id: string;
      accountMode: string;
      accountKind: string;
    }>;
    for (const item of items) {
      if (item.accountMode === "read_write" && item.accountKind === "mock" && !seen.has(item.id)) {
        seen.add(item.id);
        ids.push(item.id);
      }
    }
  }
  return ids.slice(0, count);
}

async function waitForOperation(id: string) {
  for (let attempt = 0; attempt < 300; attempt += 1) {
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/operations/${id}`,
      headers: loginHeader(),
    });
    const operation = response.json() as {
      status: string;
      summary: {
        total: number;
        succeeded: number;
        failed: number;
        unknown: number;
        skipped: number;
      };
      items: Array<{ status: string; errorCode: string | null }>;
    };
    if (["succeeded", "partial", "failed", "interrupted"].includes(operation.status)) {
      return operation;
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`Operation ${id} did not finish.`);
}

describe("nameserver batch early abort", () => {
  it("stops after the first rate-limited domain, marks remaining items skipped and pauses", async () => {
    providerState.mode = "rate_limited";
    providerState.calls = 0;
    const ids = await mockDomainIds(60);
    expect(ids).toHaveLength(60);
    const create = await app.inject({
      method: "POST",
      url: "/api/v1/nameservers/batches",
      headers: { ...authHeaders(), "idempotency-key": "batch-abort-rate-001" },
      payload: {
        domainIds: ids,
        targetNameservers: ["ns1.edgehost.net", "ns2.edgehost.net"],
      },
    });
    expect(create.statusCode).toBe(201);
    const batch = create.json();

    const advance = await app.inject({
      method: "POST",
      url: `/api/v1/nameservers/batches/${batch.id}/advance`,
      headers: authHeaders(),
    });
    expect(advance.statusCode).toBe(202);
    const operationId = advance.json().currentOperationId as string;
    const operation = await waitForOperation(operationId);
    expect(providerState.calls).toBe(1);
    expect(operation.status).toBe("failed");
    expect(operation.summary).toEqual({
      total: 50,
      succeeded: 0,
      failed: 1,
      unknown: 0,
      skipped: 49,
    });
    expect(operation.items.filter((item) => item.status === "failed")).toHaveLength(1);
    expect(operation.items.filter((item) => item.status === "skipped")).toHaveLength(49);
    expect(operation.items.find((item) => item.status === "failed")?.errorCode).toBe(
      "PROVIDER_RATE_LIMITED",
    );
    expect(operation.items.find((item) => item.status === "skipped")?.errorCode).toBe(
      "SKIPPED_AFTER_RATE_LIMITED",
    );

    const detail = await app.inject({
      method: "GET",
      url: `/api/v1/nameservers/batches/${batch.id}`,
      headers: loginHeader(),
    });
    expect(detail.statusCode).toBe(200);
    expect(detail.json()).toMatchObject({
      status: "running",
      processedDomains: 0,
      currentOperationStatus: "failed",
      currentSummary: { total: 50, succeeded: 0, failed: 1, unknown: 0, skipped: 49 },
    });

    const list = await app.inject({
      method: "GET",
      url: "/api/v1/nameservers/batches?pageSize=100",
      headers: loginHeader(),
    });
    const listed = list.json().items.find((item: { id: string }) => item.id === batch.id) as {
      currentOperationStatus: string;
      currentSummary: { skipped: number };
    };
    expect(listed.currentOperationStatus).toBe("failed");
    expect(listed.currentSummary.skipped).toBe(49);

    const pause = await app.inject({
      method: "POST",
      url: `/api/v1/nameservers/batches/${batch.id}/advance`,
      headers: authHeaders(),
    });
    expect(pause.statusCode).toBe(202);
    expect(pause.json()).toMatchObject({
      status: "paused",
      pauseCode: "rate_limited",
      processedDomains: 1,
      nextBatchIndex: 1,
      currentOperationStatus: null,
      currentSummary: null,
      summary: { total: 50, succeeded: 0, failed: 1, unknown: 0, skipped: 49 },
    });
    expect(pause.json().pauseMessage).toContain("提前停止当前批");

    providerState.mode = "ok";
    const resume = await app.inject({
      method: "POST",
      url: `/api/v1/nameservers/batches/${batch.id}/resume`,
      headers: authHeaders(),
    });
    expect(resume.statusCode).toBe(200);
    const next = await app.inject({
      method: "POST",
      url: `/api/v1/nameservers/batches/${batch.id}/advance`,
      headers: authHeaders(),
    });
    expect(next.statusCode).toBe(202);
    await waitForOperation(next.json().currentOperationId as string);
    const finish = await app.inject({
      method: "POST",
      url: `/api/v1/nameservers/batches/${batch.id}/advance`,
      headers: authHeaders(),
    });
    expect(finish.statusCode).toBe(202);
    expect(finish.json()).toMatchObject({
      status: "partial",
      processedDomains: 11,
      summary: { total: 60, succeeded: 10, failed: 1, unknown: 0, skipped: 49 },
    });
    expect(providerState.calls).toBe(11);
  }, 30_000);

  it("stops after the first auth failure", async () => {
    providerState.mode = "auth";
    providerState.calls = 0;
    const ids = await mockDomainIds(3);
    const create = await app.inject({
      method: "POST",
      url: "/api/v1/nameservers/batches",
      headers: { ...authHeaders(), "idempotency-key": "batch-abort-auth-001" },
      payload: {
        domainIds: ids,
        targetNameservers: ["ns1.edgehost.net", "ns2.edgehost.net"],
      },
    });
    expect(create.statusCode).toBe(201);
    const batch = create.json();
    const advance = await app.inject({
      method: "POST",
      url: `/api/v1/nameservers/batches/${batch.id}/advance`,
      headers: authHeaders(),
    });
    const operation = await waitForOperation(advance.json().currentOperationId as string);
    expect(providerState.calls).toBe(1);
    expect(operation.summary).toMatchObject({ total: 3, failed: 1, skipped: 2 });
    expect(operation.items.find((item) => item.status === "skipped")?.errorCode).toBe(
      "SKIPPED_AFTER_AUTH",
    );
    const pause = await app.inject({
      method: "POST",
      url: `/api/v1/nameservers/batches/${batch.id}/advance`,
      headers: authHeaders(),
    });
    expect(pause.json()).toMatchObject({ status: "paused", pauseCode: "auth" });
  }, 30_000);
});
