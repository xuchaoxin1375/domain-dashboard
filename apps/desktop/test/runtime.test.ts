import { describe, expect, it, vi } from "vitest";
import { findLocalActiveService } from "../src/runtime.js";
import type { OpsRuntimeHelpers, RuntimeConfig, RuntimeRecord } from "../src/types.js";

const config: RuntimeConfig = {
  host: "127.0.0.1",
  port: 8765,
  portAuto: true,
  dataDir: "C:/temp/dd-data",
  dbPath: "C:/temp/dd-data/test.sqlite",
  envPath: "C:/temp/.env",
};

const record: RuntimeRecord = {
  pid: 4321,
  host: "127.0.0.1",
  port: 9123,
  startedAt: "2026-12-16T00:00:00.000Z",
};

function createHelpers(overrides: Partial<OpsRuntimeHelpers> = {}): OpsRuntimeHelpers {
  return {
    readRuntimeConfig: () => config,
    fetchHealth: vi.fn(async (target) => ({
      ok: true,
      status: 200,
      body: {},
      url: `http://${target.host}:${target.port}/api/v1/health`,
    })),
    localBaseUrl: (host, port) => `http://${host}:${port}`,
    isProcessAlive: () => true,
    readRuntimeRecord: () => record,
    ...overrides,
  };
}

describe("findLocalActiveService", () => {
  it("finds an active instance only through the runtime record in the shared data directory", async () => {
    const helpers = createHelpers();
    const active = await findLocalActiveService(helpers, config);
    expect(active?.health.ok).toBe(true);
    expect(active?.config).toMatchObject({ host: "127.0.0.1", port: 9123 });
    expect(active?.record).toEqual(record);
    expect(helpers.fetchHealth).toHaveBeenCalledWith({ host: "127.0.0.1", port: 9123 }, 1500);
  });

  it("ignores missing, dead or unhealthy records instead of probing the default port", async () => {
    const noRecord = createHelpers({ readRuntimeRecord: () => null });
    expect(await findLocalActiveService(noRecord, config)).toBeNull();
    expect(noRecord.fetchHealth).not.toHaveBeenCalled();

    const dead = createHelpers({ isProcessAlive: () => false });
    expect(await findLocalActiveService(dead, config)).toBeNull();
    expect(dead.fetchHealth).not.toHaveBeenCalled();

    const unhealthy = createHelpers({
      fetchHealth: async () => ({ ok: false, status: 503, body: null, url: "http://x" }),
    });
    expect(await findLocalActiveService(unhealthy, config)).toBeNull();

    const failed = createHelpers({
      fetchHealth: async () => {
        throw new Error("offline");
      },
    });
    expect(await findLocalActiveService(failed, config)).toBeNull();
  });
});
