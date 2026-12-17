import fs, { mkdtempSync, rmSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import Fastify from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import {
  acquireInstanceLock,
  clearOpsControlRecordForPid,
  clearRuntimePortRecord,
  instanceLockPath,
  listenWithFallback,
  opsControlPath,
  PORT_AUTO_MAX_ATTEMPTS,
  portCandidates,
  readOpsControlRecord,
  readRuntimePortRecord,
  runtimePortPath,
  writeOpsControlRecord,
  writeRuntimePortRecord,
} from "../src/startup.js";

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "domain-dashboard-startup-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

async function startBlocker(host = "127.0.0.1"): Promise<{ server: net.Server; port: number }> {
  const server = net.createServer();
  await new Promise<void>((resolve) => server.listen(0, host, resolve));
  const address = server.address();
  if (!address || typeof address !== "object") {
    throw new Error("Failed to bind blocker");
  }
  return { server, port: address.port };
}

describe("port fallback", () => {
  it("builds bounded sequential candidates", () => {
    expect(portCandidates(8765, true)).toEqual(
      Array.from({ length: PORT_AUTO_MAX_ATTEMPTS }, (_, index) => 8765 + index),
    );
    expect(portCandidates(8765, false)).toEqual([8765]);
    expect(portCandidates(65530, true)).toEqual([65530, 65531, 65532, 65533, 65534, 65535]);
    expect(portCandidates(8765, true, 3)).toEqual([8765, 8766, 8767]);
    expect(() => portCandidates(0, true)).toThrow(/Invalid preferred port/);
  });

  it("listens on the next port when the preferred port is occupied", async () => {
    const blocker = await startBlocker();
    const app = Fastify();
    try {
      const actual = await listenWithFallback(app, {
        host: "127.0.0.1",
        preferredPort: blocker.port,
        auto: true,
      });
      expect(actual).toBeGreaterThan(blocker.port);
      expect(actual).toBeLessThanOrEqual(Math.min(65535, blocker.port + 19));
      expect(app.server.listening).toBe(true);
    } finally {
      await app.close();
      await new Promise<void>((resolve) => blocker.server.close(() => resolve()));
    }
  });

  it("skips a port already served by a wildcard listener", async () => {
    // Windows allows binding 127.0.0.1:PORT while another process listens on
    // 0.0.0.0:PORT, so listenWithFallback must detect the listener up front.
    const blocker = await startBlocker("0.0.0.0");
    const app = Fastify();
    try {
      const actual = await listenWithFallback(app, {
        host: "127.0.0.1",
        preferredPort: blocker.port,
        auto: true,
      });
      expect(actual).toBeGreaterThan(blocker.port);
      expect(actual).toBeLessThanOrEqual(Math.min(65535, blocker.port + 19));
      expect(app.server.listening).toBe(true);
    } finally {
      await app.close();
      await new Promise<void>((resolve) => blocker.server.close(() => resolve()));
    }
  });

  it("fails without binding when fallback is disabled and a wildcard listener exists", async () => {
    const blocker = await startBlocker("0.0.0.0");
    const app = Fastify();
    try {
      await expect(
        listenWithFallback(app, {
          host: "127.0.0.1",
          preferredPort: blocker.port,
          auto: false,
        }),
      ).rejects.toThrow(/无法监听端口/);
      expect(app.server.listening).toBe(false);
    } finally {
      await app.close().catch(() => undefined);
      await new Promise<void>((resolve) => blocker.server.close(() => resolve()));
    }
  });

  it("fails when fallback is disabled or all candidates are occupied", async () => {
    const blocker = await startBlocker();
    const disabledApp = Fastify();
    const exhaustedApp = Fastify();
    try {
      await expect(
        listenWithFallback(disabledApp, {
          host: "127.0.0.1",
          preferredPort: blocker.port,
          auto: false,
        }),
      ).rejects.toThrow(/无法监听端口/);
      await expect(
        listenWithFallback(exhaustedApp, {
          host: "127.0.0.1",
          preferredPort: blocker.port,
          auto: true,
          maxAttempts: 1,
        }),
      ).rejects.toThrow(/无法监听端口/);
    } finally {
      await disabledApp.close().catch(() => undefined);
      await exhaustedApp.close().catch(() => undefined);
      await new Promise<void>((resolve) => blocker.server.close(() => resolve()));
    }
  });
});

describe("single instance lock", () => {
  it("rejects a second instance and releases cleanly", async () => {
    const dir = makeTempDir();
    const lock = await acquireInstanceLock(dir);
    expect(fs.existsSync(instanceLockPath(dir))).toBe(true);
    await expect(acquireInstanceLock(dir)).rejects.toThrow(/已有本服务实例/);
    lock.release();
    expect(fs.existsSync(instanceLockPath(dir))).toBe(false);
    const second = await acquireInstanceLock(dir);
    second.release();
  });

  it("replaces a stale lock left by a dead process", async () => {
    const dir = makeTempDir();
    fs.writeFileSync(
      instanceLockPath(dir),
      JSON.stringify({ pid: 2147483647, startedAt: new Date().toISOString() }),
      "utf8",
    );
    const lock = await acquireInstanceLock(dir);
    expect(fs.existsSync(lock.path)).toBe(true);
    lock.release();
  });
});

describe("runtime port record", () => {
  it("writes, reads and clears the record only for the owning pid", () => {
    const dir = makeTempDir();
    writeRuntimePortRecord(dir, {
      pid: process.pid,
      host: "127.0.0.1",
      port: 8766,
      startedAt: "2026-12-15T00:00:00.000Z",
    });
    expect(readRuntimePortRecord(dir)).toEqual({
      pid: process.pid,
      host: "127.0.0.1",
      port: 8766,
      startedAt: "2026-12-15T00:00:00.000Z",
    });
    expect(fs.existsSync(runtimePortPath(dir))).toBe(true);
    clearRuntimePortRecord(dir, process.pid + 1);
    expect(fs.existsSync(runtimePortPath(dir))).toBe(true);
    clearRuntimePortRecord(dir, process.pid);
    expect(fs.existsSync(runtimePortPath(dir))).toBe(false);
    expect(readRuntimePortRecord(dir)).toBeNull();
  });

  it("treats malformed records as absent", () => {
    const dir = makeTempDir();
    fs.writeFileSync(runtimePortPath(dir), "{bad json", "utf8");
    expect(readRuntimePortRecord(dir)).toBeNull();
    fs.writeFileSync(runtimePortPath(dir), JSON.stringify({ pid: 1, host: "", port: 99999 }));
    expect(readRuntimePortRecord(dir)).toBeNull();
  });
});

describe("ops control record", () => {
  it("writes, reads and clears the control token only for the owning pid", () => {
    const dir = makeTempDir();
    const token = "test-ops-token-0123456789abcdef";
    expect(readOpsControlRecord(dir)).toBeNull();
    writeOpsControlRecord(dir, { pid: process.pid, token });
    expect(readOpsControlRecord(dir)).toEqual({ pid: process.pid, token });
    expect(fs.existsSync(opsControlPath(dir))).toBe(true);
    clearOpsControlRecordForPid(dir, process.pid + 1);
    expect(readOpsControlRecord(dir)).toEqual({ pid: process.pid, token });
    clearOpsControlRecordForPid(dir, process.pid);
    expect(readOpsControlRecord(dir)).toBeNull();
    expect(fs.existsSync(opsControlPath(dir))).toBe(false);
  });

  it("rejects malformed or short-token records", () => {
    const dir = makeTempDir();
    fs.writeFileSync(opsControlPath(dir), "{bad json", "utf8");
    expect(readOpsControlRecord(dir)).toBeNull();
    fs.writeFileSync(opsControlPath(dir), JSON.stringify({ pid: 1, token: "short" }), "utf8");
    expect(readOpsControlRecord(dir)).toBeNull();
  });
});
