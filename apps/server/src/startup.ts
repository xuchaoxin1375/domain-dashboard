import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { assertHostBindable } from "./network/host-bind.js";

export const PORT_AUTO_MAX_ATTEMPTS = 20;
export const RUNTIME_PORT_FILE = "runtime-port.json";
export const INSTANCE_LOCK_FILE = "server.lock";
export const OPS_CONTROL_FILE = "ops-control.json";

export interface RuntimePortRecord {
  pid: number;
  host: string;
  port: number;
  startedAt: string;
}

export interface OpsControlRecord {
  pid: number;
  token: string;
}

interface InstanceLockRecord {
  pid: number;
  startedAt: string;
}

export interface InstanceLock {
  path: string;
  release(): void;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function portCandidates(
  preferredPort: number,
  auto: boolean,
  maxAttempts = PORT_AUTO_MAX_ATTEMPTS,
): number[] {
  if (!Number.isInteger(preferredPort) || preferredPort < 1 || preferredPort > 65535) {
    throw new Error(`Invalid preferred port: ${preferredPort}`);
  }
  const attempts = Number.isInteger(maxAttempts) && maxAttempts > 0 ? maxAttempts : 1;
  if (!auto) return [preferredPort];
  const candidates: number[] = [];
  for (let port = preferredPort; port <= 65535 && candidates.length < attempts; port += 1) {
    candidates.push(port);
  }
  return candidates;
}

export function isProcessAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

export function runtimePortPath(dataDir: string): string {
  return path.join(dataDir, RUNTIME_PORT_FILE);
}

export function instanceLockPath(dataDir: string): string {
  return path.join(dataDir, INSTANCE_LOCK_FILE);
}

export function opsControlPath(dataDir: string): string {
  return path.join(dataDir, OPS_CONTROL_FILE);
}

export function readOpsControlRecord(dataDir: string): OpsControlRecord | null {
  try {
    const parsed = JSON.parse(
      fs.readFileSync(opsControlPath(dataDir), "utf8"),
    ) as Partial<OpsControlRecord>;
    if (
      typeof parsed.pid === "number" &&
      Number.isInteger(parsed.pid) &&
      parsed.pid > 0 &&
      typeof parsed.token === "string" &&
      parsed.token.length >= 16
    ) {
      return { pid: parsed.pid, token: parsed.token };
    }
  } catch {
    // Missing or malformed ops control record is treated as absent.
  }
  return null;
}

export function writeOpsControlRecord(dataDir: string, record: OpsControlRecord): void {
  fs.mkdirSync(dataDir, { recursive: true });
  const target = opsControlPath(dataDir);
  const temp = `${target}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(temp, JSON.stringify(record, null, 2), { mode: 0o600 });
    fs.rmSync(target, { force: true });
    fs.renameSync(temp, target);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

export function removeOpsControlRecord(dataDir: string): void {
  fs.rmSync(opsControlPath(dataDir), { force: true });
}

export function clearOpsControlRecordForPid(dataDir: string, pid = process.pid): void {
  const record = readOpsControlRecord(dataDir);
  if (record?.pid === pid) {
    removeOpsControlRecord(dataDir);
  }
}

export function readRuntimePortRecord(dataDir: string): RuntimePortRecord | null {
  try {
    const parsed = JSON.parse(
      fs.readFileSync(runtimePortPath(dataDir), "utf8"),
    ) as Partial<RuntimePortRecord>;
    if (
      typeof parsed.pid === "number" &&
      Number.isInteger(parsed.pid) &&
      parsed.pid > 0 &&
      typeof parsed.host === "string" &&
      parsed.host.trim() !== "" &&
      typeof parsed.port === "number" &&
      Number.isInteger(parsed.port) &&
      parsed.port > 0 &&
      parsed.port <= 65535 &&
      typeof parsed.startedAt === "string"
    ) {
      return {
        pid: parsed.pid,
        host: parsed.host,
        port: parsed.port,
        startedAt: parsed.startedAt,
      };
    }
  } catch {
    // Missing or malformed runtime record is treated as absent.
  }
  return null;
}

export function writeRuntimePortRecord(dataDir: string, record: RuntimePortRecord): void {
  fs.mkdirSync(dataDir, { recursive: true });
  const target = runtimePortPath(dataDir);
  const temp = `${target}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(temp, JSON.stringify(record, null, 2), { mode: 0o600 });
    fs.rmSync(target, { force: true });
    fs.renameSync(temp, target);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

export function removeRuntimePortRecord(dataDir: string): void {
  fs.rmSync(runtimePortPath(dataDir), { force: true });
}

export function clearRuntimePortRecord(dataDir: string, pid = process.pid): void {
  const record = readRuntimePortRecord(dataDir);
  if (record?.pid === pid) {
    removeRuntimePortRecord(dataDir);
  }
}

function readInstanceLock(lockPath: string): InstanceLockRecord | null {
  try {
    const parsed = JSON.parse(fs.readFileSync(lockPath, "utf8")) as Partial<InstanceLockRecord>;
    if (
      typeof parsed.pid === "number" &&
      Number.isInteger(parsed.pid) &&
      parsed.pid > 0 &&
      typeof parsed.startedAt === "string"
    ) {
      return { pid: parsed.pid, startedAt: parsed.startedAt };
    }
  } catch {
    // Malformed or partially written lock is handled by the caller.
  }
  return null;
}

function busyInstanceError(dataDir: string, pid: number): Error {
  const runtime = readRuntimePortRecord(dataDir);
  const portHint = runtime?.pid === pid ? `，实际端口 ${runtime.port}` : "";
  return new Error(
    `已有本服务实例在运行（PID ${pid}${portHint}）。同一数据目录不能启动多个实例，请先停止旧实例或使用其他 DD_DATA_DIR。`,
  );
}

export async function acquireInstanceLock(dataDir: string): Promise<InstanceLock> {
  fs.mkdirSync(dataDir, { recursive: true });
  const lockPath = instanceLockPath(dataDir);
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      const fd = fs.openSync(lockPath, "wx", 0o600);
      try {
        fs.writeFileSync(
          fd,
          JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }, null, 2),
          "utf8",
        );
      } finally {
        fs.closeSync(fd);
      }
      let released = false;
      return {
        path: lockPath,
        release() {
          if (released) return;
          released = true;
          try {
            if (readInstanceLock(lockPath)?.pid === process.pid) {
              fs.rmSync(lockPath, { force: true });
            }
          } catch {
            // Best-effort cleanup; stale locks are handled on next startup.
          }
        },
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
        throw error;
      }
      const existing = readInstanceLock(lockPath);
      if (existing) {
        if (isProcessAlive(existing.pid)) {
          throw busyInstanceError(dataDir, existing.pid);
        }
        fs.rmSync(lockPath, { force: true });
        continue;
      }
      let ageMs = 0;
      try {
        ageMs = Date.now() - fs.statSync(lockPath).mtimeMs;
      } catch {
        // The lock disappeared; retry acquiring it.
        continue;
      }
      if (ageMs > 2000) {
        fs.rmSync(lockPath, { force: true });
        continue;
      }
      await delay(100);
      const retry = readInstanceLock(lockPath);
      if (retry) {
        if (isProcessAlive(retry.pid)) {
          throw busyInstanceError(dataDir, retry.pid);
        }
        fs.rmSync(lockPath, { force: true });
        continue;
      }
      throw new Error(`实例锁文件状态异常: ${lockPath}；请确认没有其他实例运行后删除该文件重试。`);
    }
  }
  throw new Error(`无法获取实例锁: ${lockPath}`);
}

function probeHost(host: string): string {
  const trimmed = host.trim().replace(/^\[|\]$/g, "");
  if (trimmed === "0.0.0.0") return "127.0.0.1";
  if (trimmed === "::") return "::1";
  return trimmed;
}

// On Windows a wildcard listener (0.0.0.0:PORT) and a loopback listener
// (127.0.0.1:PORT) can bind the same port; Fastify listen() may succeed while
// client traffic is still routed to the existing service. Probe the address
// clients will use before binding so an already-listening port is always
// treated as occupied, not only when listen() returns EADDRINUSE.
export function isPortListening(host: string, port: number, timeoutMs = 300): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: probeHost(host), port });
    let settled = false;
    const finish = (listening: boolean) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(listening);
    };
    socket.setTimeout(timeoutMs, () => finish(false));
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
  });
}

function portInUseError(host: string, port: number): NodeJS.ErrnoException {
  return Object.assign(new Error(`listen EADDRINUSE: address already in use ${host}:${port}`), {
    code: "EADDRINUSE",
  });
}

export interface ListenOptions {
  host: string;
  preferredPort: number;
  auto: boolean;
  maxAttempts?: number;
}

export async function listenWithFallback(
  app: FastifyInstance,
  options: ListenOptions,
): Promise<number> {
  assertHostBindable(options.host);
  const candidates = portCandidates(
    options.preferredPort,
    options.auto,
    options.maxAttempts ?? PORT_AUTO_MAX_ATTEMPTS,
  );
  let lastError: unknown;
  for (const port of candidates) {
    if (await isPortListening(options.host, port)) {
      lastError = portInUseError(options.host, port);
      continue;
    }
    try {
      await app.listen({ host: options.host, port });
      return port;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EADDRINUSE") {
        throw error;
      }
      lastError = error;
    }
  }
  const lastPort = candidates[candidates.length - 1] ?? options.preferredPort;
  const range =
    candidates.length > 1
      ? `${candidates[0]}-${lastPort}`
      : `${candidates[0] ?? options.preferredPort}`;
  const failure = new Error(
    candidates.length > 1
      ? `无法监听端口 ${options.host}:${range}（范围内端口均被占用）`
      : `无法监听端口 ${options.host}:${range}（端口被占用）`,
  );
  (failure as Error & { cause?: unknown }).cause = lastError;
  throw failure;
}
