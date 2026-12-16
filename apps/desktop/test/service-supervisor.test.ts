import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import {
  type ForkServiceOptions,
  ServiceSupervisor,
  type UtilityChild,
} from "../src/service-supervisor.js";
import type {
  HealthResult,
  OpsRuntimeHelpers,
  RuntimeConfig,
  RuntimeRecord,
} from "../src/types.js";

class FakeChild extends EventEmitter implements UtilityChild {
  pid?: number;
  stdout = null;
  stderr = null;
  posted: unknown[] = [];
  killed = false;
  onPostMessage: ((message: unknown) => void) | null = null;

  constructor(pid: number) {
    super();
    this.pid = pid;
  }

  postMessage(message: unknown): void {
    this.posted.push(message);
    this.onPostMessage?.(message);
  }

  kill(): boolean {
    this.killed = true;
    queueMicrotask(() => this.emit("exit", 1));
    return true;
  }

  spawn(): void {
    this.emit("spawn");
  }

  exit(code: number): void {
    this.emit("exit", code);
  }
}

const baseConfig: RuntimeConfig = {
  host: "127.0.0.1",
  port: 8765,
  portAuto: true,
  dataDir: "C:/temp/dd-data",
  dbPath: "C:/temp/dd-data/test.sqlite",
  envPath: "C:/temp/.env",
};

function createHelpers(overrides: Partial<OpsRuntimeHelpers> = {}): OpsRuntimeHelpers {
  return {
    readRuntimeConfig: () => baseConfig,
    fetchHealth: async (config): Promise<HealthResult> => ({
      ok: true,
      status: 200,
      body: { service: "domain-dashboard", status: "ok", database: "ok" },
      url: `http://${config.host}:${config.port}/api/v1/health`,
    }),
    localBaseUrl: (host, port) => `http://${host === "0.0.0.0" ? "127.0.0.1" : host}:${port}`,
    isProcessAlive: () => false,
    readRuntimeRecord: () => null,
    ...overrides,
  };
}

interface HarnessOptions {
  helpers?: Partial<OpsRuntimeHelpers>;
  onUnexpectedExit?: (code: number) => void;
  shutdownTimeoutMs?: number;
  startupTimeoutMs?: number;
  env?: NodeJS.ProcessEnv;
}

function createHarness(options: HarnessOptions = {}) {
  const children: FakeChild[] = [];
  const forkCalls: Array<{ modulePath: string; options: ForkServiceOptions }> = [];
  const logs: string[] = [];
  const helpers = createHelpers(options.helpers);
  const supervisor = new ServiceSupervisor({
    fork: (modulePath, forkOptions) => {
      forkCalls.push({ modulePath, options: forkOptions });
      const child = new FakeChild(1000 + children.length);
      children.push(child);
      queueMicrotask(() => child.spawn());
      return child;
    },
    helpers,
    env: options.env ?? { HOST: "127.0.0.1", PORT: "8765" },
    config: baseConfig,
    serverRoot: "C:/server",
    bootstrapPath: "C:/server/server-entry.cjs",
    serverEntryPath: "C:/server/apps/server/dist/index.js",
    log: (level, message) => {
      logs.push(`${level} ${message}`);
    },
    onUnexpectedExit: options.onUnexpectedExit,
    startupTimeoutMs: options.startupTimeoutMs ?? 500,
    shutdownTimeoutMs: options.shutdownTimeoutMs ?? 80,
    delay: (ms) => new Promise((resolve) => setTimeout(resolve, Math.min(ms, 2))),
  });
  return { supervisor, children, forkCalls, helpers, logs };
}

describe("ServiceSupervisor start", () => {
  it("forks the bootstrap, resolves the actual recorded port and waits for health", async () => {
    const record: RuntimeRecord = {
      pid: 1000,
      host: "127.0.0.1",
      port: 9123,
      startedAt: "2026-12-16T00:00:00.000Z",
    };
    const { supervisor, forkCalls, children } = createHarness({
      helpers: {
        readRuntimeRecord: () => record,
        fetchHealth: vi.fn(async (config) => ({
          ok: config.port === 9123,
          status: 200,
          body: {},
          url: `http://${config.host}:${config.port}/api/v1/health`,
        })),
      },
    });
    const running = await supervisor.start();
    expect(running.pid).toBe(1000);
    expect(running.url).toBe("http://127.0.0.1:9123/");
    expect(forkCalls).toHaveLength(1);
    expect(forkCalls[0]).toMatchObject({
      modulePath: "C:/server/server-entry.cjs",
      options: {
        cwd: "C:/server",
        stdio: "pipe",
        serviceName: "Domain Dashboard Service",
        env: { DD_DESKTOP_SERVER_ENTRY: "C:/server/apps/server/dist/index.js" },
      },
    });
    expect(children).toHaveLength(1);
    expect(supervisor.running).toBe(running);
  });

  it("aborts the child when health checks time out", async () => {
    const { supervisor, children, logs } = createHarness({
      startupTimeoutMs: 20,
      helpers: {
        fetchHealth: async () => {
          throw new Error("connecting");
        },
      },
    });
    await expect(supervisor.start()).rejects.toThrow(/超时/);
    expect(children[0]?.killed).toBe(true);
    expect(supervisor.running).toBeNull();
    expect(logs).toContain("error 本地服务启动健康检查超时");
  });
});

describe("ServiceSupervisor lifecycle messaging", () => {
  it("returns busy details without stopping, then restarts after force and exit code 75", async () => {
    const unexpected: number[] = [];
    const { supervisor, children } = createHarness({
      onUnexpectedExit: (code) => unexpected.push(code),
    });
    const first = await supervisor.start();
    const firstChild = children[0] as FakeChild;
    const busyDetails = { activeSyncRun: false, activeBatches: 1, runningOperations: 0 };
    firstChild.onPostMessage = (message) => {
      const parsed = message as {
        type?: string;
        requestId?: string;
        force?: boolean;
        action?: string;
      };
      if (parsed.type !== "shutdown") return;
      if (parsed.force !== true) {
        queueMicrotask(() => {
          firstChild.emit("message", {
            type: "lifecycle-busy",
            requestId: parsed.requestId,
            details: busyDetails,
          });
        });
        return;
      }
      if (parsed.action === "restart") {
        queueMicrotask(() => firstChild.exit(75));
      }
    };

    const busy = await supervisor.restart(false);
    expect(busy).toEqual({
      ok: false,
      code: "LIFECYCLE_BUSY",
      details: busyDetails,
    });
    expect(firstChild.killed).toBe(false);
    expect(supervisor.running).toBe(first);

    const restarted = await supervisor.restart(true);
    expect(restarted).toEqual({ ok: true, url: "http://127.0.0.1:8765/" });
    expect(children).toHaveLength(2);
    expect(supervisor.running?.child).toBe(children[1]);
    expect(unexpected).toEqual([]);
  });

  it("kills the old child and fails cleanly when restart times out", async () => {
    const { supervisor, children, logs } = createHarness({ shutdownTimeoutMs: 20 });
    await supervisor.start();
    const result = await supervisor.restart(false);
    expect(result).toMatchObject({ ok: false, code: "LIFECYCLE_FAILED" });
    expect(children[0]?.killed).toBe(true);
    expect(supervisor.running).toBeNull();
    expect(logs.some((line) => line.includes("强制结束旧进程"))).toBe(true);
  });

  it("stops gracefully on exit code 0 and suppresses unexpected-exit callbacks", async () => {
    const unexpected: number[] = [];
    const { supervisor } = createHarness({
      onUnexpectedExit: (code) => unexpected.push(code),
    });
    const service = await supervisor.start();
    const child = service.child as FakeChild;
    child.onPostMessage = (message) => {
      const parsed = message as { type?: string };
      if (parsed.type === "shutdown") {
        queueMicrotask(() => child.exit(0));
      }
    };
    const result = await supervisor.stopForQuit(false);
    expect(result).toEqual({ ok: true });
    expect(supervisor.running).toBeNull();
    expect(unexpected).toEqual([]);
  });

  it("force-terminates the service after a stop timeout and still reports quit ready", async () => {
    const unexpected: number[] = [];
    const { supervisor, children, logs } = createHarness({
      shutdownTimeoutMs: 20,
      onUnexpectedExit: (code) => unexpected.push(code),
    });
    await supervisor.start();
    const result = await supervisor.stopForQuit(false);
    expect(result).toEqual({ ok: true });
    expect(children[0]?.killed).toBe(true);
    expect(unexpected).toEqual([]);
    expect(logs.some((line) => line.includes("将强制结束"))).toBe(true);
  });

  it("reports unexpected exits only for a ready service that was not asked to stop", async () => {
    const unexpected: number[] = [];
    const { supervisor, children } = createHarness({
      onUnexpectedExit: (code) => unexpected.push(code),
    });
    await supervisor.start();
    children[0]?.exit(9);
    expect(unexpected).toEqual([9]);
    expect(supervisor.running).toBeNull();

    const second = await supervisor.start();
    expect(children).toHaveLength(2);
    const secondChild = second.child as FakeChild;
    secondChild.onPostMessage = (message) => {
      const parsed = message as { type?: string };
      if (parsed.type === "shutdown") {
        queueMicrotask(() => secondChild.exit(0));
      }
    };
    await supervisor.stopForQuit(false);
    expect(unexpected).toEqual([9]);
  });

  it("rejects concurrent shutdown operations without killing the service", async () => {
    const { supervisor } = createHarness({ shutdownTimeoutMs: 60 });
    await supervisor.start();
    const first = supervisor.requestShutdown("stop", false);
    const second = await supervisor.requestShutdown("restart", false);
    expect(second).toEqual({ type: "in_progress" });
    const firstResult = await first;
    expect(firstResult).toEqual({ type: "error", message: "等待服务停止超时。" });
  });
});
