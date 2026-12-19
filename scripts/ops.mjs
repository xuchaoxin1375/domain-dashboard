// scripts/ops.mjs - Cross-platform local deployment and operations CLI for domain-dashboard.
// Usage: node scripts/ops.mjs --help
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const SCRIPT_PATH = fileURLToPath(import.meta.url);
const SCRIPT_DIR = path.dirname(SCRIPT_PATH);
export const REPO_ROOT = path.resolve(SCRIPT_DIR, "..");
const SERVER_ENTRY = path.join(REPO_ROOT, "apps", "server", "dist", "index.js");
const SERVER_BUILD_DIR = path.dirname(SERVER_ENTRY);
const LOCKFILE = path.join(REPO_ROOT, "pnpm-lock.yaml");
const ENV_PATH = path.join(REPO_ROOT, ".env");
const ENV_EXAMPLE = path.join(REPO_ROOT, ".env.example");
const NODE_MAJOR = 24;
const PNPM_MAJOR = 12;
const DEFAULT_PORT = 8765;
const DEFAULT_HOST = "127.0.0.1";
const PORT_AUTO_MAX_ATTEMPTS = 20;
const RUNTIME_PORT_FILE = "runtime-port.json";
const INSTANCE_LOCK_FILE = "server.lock";
const OPS_CONTROL_FILE = "ops-control.json";
const SERVICE_ID = "domain-dashboard";

export const HELP = `ops.mjs - domain-dashboard 本地部署与运维脚本

用法
  node scripts/ops.mjs <命令> [选项]
  pnpm ops <命令> [选项]

命令
  check       检查 Node.js/pnpm 版本、目录权限、构建状态与端口占用
  setup       如不存在则从 .env.example 创建 .env，然后安装依赖并构建
  start       以前台进程启动已构建的服务（支持 --lan、--no-lan、--host、--port）
  stop        安全停止由运行记录与实例锁确认的本服务实例（支持 --force）
  restart     先停止当前本服务实例，再按本次选项以前台进程重新启动（支持 --lan、--no-lan、--host、--port、--force）
  status      请求健康与认证状态，输出服务状态、模式、地址、入口、启动时间与构建状态（支持 --json）
  backup      停止服务后备份数据目录（默认 data/）
  restore     停止服务后从备份恢复数据目录
  cleanup-mock 预览或删除 Mock 账号与演示域名（默认只预览）
  update      停止服务、备份数据、拉取代码、安装依赖并构建

选项
  -o, --out <目录>         backup 的备份根目录，必须在仓库之外
  --from <目录>            restore 的备份来源目录
  --safety-out <目录>      restore 覆盖当前数据前的安全备份根目录；当前数据存在时必填
  --backup-out <目录>      update 或 cleanup-mock --apply 的备份根目录；update 在数据目录存在时必填
  --apply                  cleanup-mock：实际删除 Mock 账号与域名（需要同时提供 --backup-out）
  --lan                    start/restart：以局域网模式启动（绑定 0.0.0.0 + password 认证）
  --no-lan                 start/restart：临时强制仅回环地址（127.0.0.1），忽略环境/.env 的 DD_LAN_ACCESS 与 HOST
  --host <地址>            start/restart：覆盖本次监听地址；非回环地址强制 password 认证
  --port <端口>            start/restart：覆盖本次首选端口（1-65535 的整数）
  --force                  stop/restart：忽略运行中任务保护，允许优雅关闭超时后强制结束进程；失效固定地址实例需 --force 才按记录信号回收
  --json                   status：仅输出单个稳定 JSON 对象
  -h, --help               显示帮助

说明
  - 脚本自动按自身位置定位仓库根目录，可在任意目录执行；相对选项路径按当前目录解析。
  - check 只读取配置和状态，不写入文件；.env 不存在时使用默认的回环免密配置。
  - setup 使用 pnpm install --frozen-lockfile 安装锁定依赖，再执行 pnpm build；不会覆盖已有 .env。
  - start/restart 要求已执行过 setup 或 pnpm build；使用当前 Node 进程启动服务，按 Ctrl+C 停止。
  - start/restart 的命令行选项只影响本次启动，不改写 .env；优先级：命令行 > 环境变量 > .env。
  - --lan 与 --no-lan 互斥；--no-lan 也不能与非回环 --host 组合，非法组合在停止旧实例前以退出码 2 失败。
  - 固定监听地址预检：非回环、非通配的字面 IP 必须属于本机当前接口，否则 start/restart/check 失败并列出当前本机 IPv4；长期局域网运行建议用 --lan 绑定 0.0.0.0（IP 变更后仍可访问）。
  - stop/restart 只在运行记录 PID 存活、健康接口确认属于本服务且实例锁 PID 一致时执行；通过本机运维控制通道优雅关闭；存在运行中任务时默认拒绝，显式 --force 才继续并可能中断任务。
  - 运行记录的固定监听地址已不属于本机时，仅当 PID、实例锁与运维控制记录一致且显式 --force 时回退操作系统信号并清理状态；不一致时拒绝且不结束进程。
  - 旧实例没有本机运维控制通道时默认拒绝；显式 --force 才回退操作系统信号并提示未确认优雅关闭。
  - restart 不传 --lan/--no-lan/--host/--port 时保持当前实例的监听地址、端口与认证模式；显式传入时按本次选项启动并覆盖环境与 .env 中的对应配置；没有运行实例时等同 start。
  - status 读取运行记录、健康与认证状态；未运行、记录过期/损坏、固定监听地址失效（host_changed）、不可达或缺少可验证记录时退出码为 1，--json 仍输出带 reason 的单个对象。
  - 默认启用端口自动退避（PORT 起最多 20 个端口）；DD_PORT_AUTO=0 可禁用，服务实际端口记录在数据的 runtime-port.json。
  - backup/restore/update 检测到本服务实例在运行（含退避端口或实例锁）时会拒绝执行，请先停止服务。
  - cleanup-mock 默认只读预览；--apply 要求服务已停止并提供仓库之外的备份目录，先备份再删除 kind=mock 的账号及其域名，真实账号不受影响。
  - 可用 DD_DATA_DIR 指向 Electron/便携包的 profile 数据目录（如 %LOCALAPPDATA%/domain-dashboard/data），再配合 DB 相关命令使用。
  - 备份包含 master.key 与账号凭据，请妥善保管，不要提交到仓库或公开分享。
  - 退出码：0 成功，1 运行失败，2 用法错误。

示例
  node scripts/ops.mjs check
  node scripts/ops.mjs setup
  node scripts/ops.mjs start
  node scripts/ops.mjs start --lan
  node scripts/ops.mjs start --no-lan --port 9000
  node scripts/ops.mjs stop
  node scripts/ops.mjs stop --force
  node scripts/ops.mjs restart --lan --port 8765
  node scripts/ops.mjs status
  node scripts/ops.mjs status --json
  node scripts/ops.mjs backup --out /path/to/backup
  node scripts/ops.mjs restore --from /path/to/backup/domain-dashboard-20261215-103000 --safety-out /path/to/backup
  node scripts/ops.mjs cleanup-mock
  node scripts/ops.mjs cleanup-mock --apply --backup-out /path/to/backup
  node scripts/ops.mjs update --backup-out /path/to/backup
`;

export class UsageError extends Error {
  constructor(message) {
    super(message);
    this.name = "UsageError";
  }
}

const START_MODE_OPTIONS = {
  lan: { type: "boolean" },
  "no-lan": { type: "boolean" },
  host: { type: "string" },
  port: { type: "string" },
};

const COMMAND_OPTIONS = {
  check: {},
  setup: {},
  start: START_MODE_OPTIONS,
  stop: { force: { type: "boolean" } },
  restart: { ...START_MODE_OPTIONS, force: { type: "boolean" } },
  status: { json: { type: "boolean" } },
  backup: {
    out: { type: "string", short: "o" },
  },
  restore: {
    from: { type: "string" },
    "safety-out": { type: "string" },
  },
  "cleanup-mock": {
    apply: { type: "boolean" },
    "backup-out": { type: "string" },
  },
  update: {
    "backup-out": { type: "string" },
  },
};

export function parseCliArgs(argv) {
  if (argv.length === 0) {
    throw new UsageError("缺少命令");
  }
  const first = argv[0];
  if (first === "--help" || first === "-h" || first === "help") {
    return { command: null, help: true, options: {} };
  }
  if (first.startsWith("-")) {
    throw new UsageError(`未知选项: ${first}`);
  }
  const commandOptions = COMMAND_OPTIONS[first];
  if (!commandOptions) {
    throw new UsageError(`未知命令: ${first}`);
  }
  try {
    const { values } = parseArgs({
      args: argv.slice(1),
      options: {
        ...commandOptions,
        help: { type: "boolean", short: "h" },
      },
      allowPositionals: false,
      strict: true,
    });
    if (values.help) {
      return { command: first, help: true, options: {} };
    }
    return { command: first, help: false, options: values };
  } catch (error) {
    throw new UsageError(error instanceof Error ? error.message : String(error));
  }
}

export function parseVersion(text) {
  if (typeof text !== "string") return null;
  const match = text
    .trim()
    .replace(/^v/i, "")
    .match(/^(\d+)\.(\d+)\.(\d+)/);
  if (!match) return null;
  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]) };
}

export function isSupportedNodeVersion(text) {
  return parseVersion(text)?.major === NODE_MAJOR;
}

export function isSupportedPnpmVersion(text) {
  return parseVersion(text)?.major === PNPM_MAJOR;
}

function parseBooleanEnv(value, name, defaultValue) {
  if (value === undefined || value.trim() === "") return defaultValue;
  const normalized = value.trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(normalized)) return true;
  if (["0", "false", "no", "off"].includes(normalized)) return false;
  throw new Error(`${name} 值无效: "${value}"，请使用 1 或 0`);
}

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
const WILDCARD_HOSTS = new Set(["0.0.0.0", "::", "[::]"]);

export function isLoopbackHost(host) {
  return LOOPBACK_HOSTS.has(String(host).trim().toLowerCase());
}

function normalizeHostIp(host) {
  const trimmed = String(host)
    .trim()
    .replace(/^\[|\]$/g, "")
    .toLowerCase();
  const zoneIndex = trimmed.indexOf("%");
  return zoneIndex >= 0 ? trimmed.slice(0, zoneIndex) : trimmed;
}

export function listLocalIPv4Addresses(interfaces = os.networkInterfaces()) {
  const addresses = new Set();
  for (const entries of Object.values(interfaces)) {
    for (const entry of entries ?? []) {
      if (entry.family !== "IPv4" || entry.internal) continue;
      if (entry.address.startsWith("169.254.")) continue;
      addresses.add(entry.address);
    }
  }
  return [...addresses].sort();
}

export function classifyListenHost(host, interfaces = os.networkInterfaces()) {
  const trimmed = String(host).trim();
  const normalized = normalizeHostIp(trimmed);
  if (
    WILDCARD_HOSTS.has(trimmed.toLowerCase()) ||
    normalized === "0.0.0.0" ||
    normalized === "::"
  ) {
    return "wildcard";
  }
  if (isLoopbackHost(trimmed)) return "loopback";
  if (net.isIP(normalized) === 0) return "hostname";
  const addresses = new Set();
  for (const entries of Object.values(interfaces)) {
    for (const entry of entries ?? []) {
      const address = normalizeHostIp(entry.address);
      if (!address) continue;
      addresses.add(address);
      if (address.startsWith("::ffff:")) addresses.add(address.slice(7));
    }
  }
  return addresses.has(normalized) ? "local" : "nonlocal";
}

export function isNonLocalFixedHost(host, interfaces = os.networkInterfaces()) {
  return classifyListenHost(host, interfaces) === "nonlocal";
}

export function hostBindErrorMessage(host, interfaces = os.networkInterfaces()) {
  const current = listLocalIPv4Addresses(interfaces);
  const currentText = current.length > 0 ? current.join("、") : "无";
  return `监听地址 ${String(host).trim()} 不属于本机任何网络接口（当前本机 IPv4: ${currentText}）。Windows 可能允许绑定非本机地址，但请求会发往局域网中持有该地址的设备；请改用 --lan 或 DD_LAN_ACCESS=1 绑定 0.0.0.0（IP 变更后仍可访问），或改用当前本机 IP。`;
}

function assertStartHostBindable(config, hostFromCli) {
  if (!isNonLocalFixedHost(config.host)) return;
  const message = hostBindErrorMessage(config.host);
  if (hostFromCli) throw new UsageError(message);
  throw new Error(message);
}

export function parseStartOptions(options = {}) {
  const lan = options.lan === true;
  const noLan = options["no-lan"] === true || options.noLan === true;
  if (lan && noLan) {
    throw new UsageError("--lan 与 --no-lan 互斥；请只保留一个选项");
  }
  let host;
  if (options.host !== undefined) {
    host = typeof options.host === "string" ? options.host.trim() : "";
    if (!host) {
      throw new UsageError("--host 需要非空地址");
    }
  }
  if (lan && host !== undefined && isLoopbackHost(host)) {
    throw new UsageError(
      `--lan 不能与回环地址 --host "${host}" 组合；请省略 --host 或使用非回环地址`,
    );
  }
  if (noLan && host !== undefined && !isLoopbackHost(host)) {
    throw new UsageError(
      `--no-lan 不能与非回环地址 --host "${host}" 组合；请省略 --host、使用回环地址或改用 --lan`,
    );
  }
  let port;
  if (options.port !== undefined) {
    const raw = String(options.port).trim();
    if (!/^\d+$/.test(raw)) {
      throw new UsageError(`无效的 --port "${options.port}"：需要 1-65535 之间的整数`);
    }
    port = Number(raw);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new UsageError(`无效的 --port "${options.port}"：需要 1-65535 之间的整数`);
    }
  }
  const overrides = {};
  const args = [];
  if (lan) {
    overrides.lan = true;
    args.push("--lan");
  }
  if (noLan) {
    overrides.noLan = true;
    args.push("--no-lan");
  }
  if (host !== undefined) {
    overrides.host = host;
    args.push("--host", host);
  }
  if (port !== undefined) {
    overrides.port = port;
    args.push("--port", String(port));
  }
  return { overrides, args };
}

export function readRuntimeConfig(repoRoot, env = process.env, overrides = {}) {
  const dataDir = path.resolve(repoRoot, env.DD_DATA_DIR ?? "data");
  const dbPath = env.DD_DB_PATH
    ? path.resolve(repoRoot, env.DD_DB_PATH)
    : path.join(dataDir, "domain-dashboard.sqlite");
  const rawPort = Number(env.PORT ?? String(DEFAULT_PORT));
  const envPort =
    Number.isInteger(rawPort) && rawPort > 0 && rawPort <= 65535 ? rawPort : DEFAULT_PORT;
  let port = envPort;
  if (overrides.port !== undefined) {
    if (!Number.isInteger(overrides.port) || overrides.port < 1 || overrides.port > 65535) {
      throw new UsageError(`无效的 --port "${overrides.port}"：需要 1-65535 之间的整数`);
    }
    port = overrides.port;
  }
  const portAuto = parseBooleanEnv(env.DD_PORT_AUTO, "DD_PORT_AUTO", true);
  const envLanRequested = parseBooleanEnv(env.DD_LAN_ACCESS, "DD_LAN_ACCESS", false);
  const explicitHost = env.HOST?.trim();
  const noLan = overrides.noLan === true;
  const lan = overrides.lan === true;
  if (lan && noLan) {
    throw new UsageError("--lan 与 --no-lan 互斥；请只保留一个选项");
  }
  const overrideHost =
    typeof overrides.host === "string" && overrides.host.trim() !== ""
      ? overrides.host.trim()
      : undefined;
  if (noLan && overrideHost !== undefined && !isLoopbackHost(overrideHost)) {
    throw new UsageError(
      `--no-lan 不能与非回环地址 --host "${overrideHost}" 组合；请省略 --host、使用回环地址或改用 --lan`,
    );
  }
  if (!noLan && overrideHost !== undefined && envLanRequested && isLoopbackHost(overrideHost)) {
    throw new Error(
      `DD_LAN_ACCESS=1 cannot be combined with a loopback --host ("${overrideHost}"). Remove DD_LAN_ACCESS or set a non-loopback --host.`,
    );
  }
  let host;
  if (noLan) {
    host = overrideHost ?? DEFAULT_HOST;
  } else {
    host =
      overrideHost ??
      (lan ? "0.0.0.0" : explicitHost || (envLanRequested ? "0.0.0.0" : DEFAULT_HOST));
  }
  return { dataDir, dbPath, port, portAuto, host, envPath: path.join(repoRoot, ".env") };
}

export function portCandidates(preferredPort, auto, maxAttempts = PORT_AUTO_MAX_ATTEMPTS) {
  if (!Number.isInteger(preferredPort) || preferredPort < 1 || preferredPort > 65535) {
    throw new Error(`Invalid preferred port: ${preferredPort}`);
  }
  const attempts = Number.isInteger(maxAttempts) && maxAttempts > 0 ? maxAttempts : 1;
  if (!auto) return [preferredPort];
  const candidates = [];
  for (let port = preferredPort; port <= 65535 && candidates.length < attempts; port += 1) {
    candidates.push(port);
  }
  return candidates;
}

export function runtimePortPath(dataDir) {
  return path.join(dataDir, RUNTIME_PORT_FILE);
}

export function instanceLockPath(dataDir) {
  return path.join(dataDir, INSTANCE_LOCK_FILE);
}

export function opsControlPath(dataDir) {
  return path.join(dataDir, OPS_CONTROL_FILE);
}

export function inspectRuntimeRecord(dataDir) {
  const file = runtimePortPath(dataDir);
  if (!fs.existsSync(file)) {
    return { state: "missing", record: null };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    if (
      Number.isInteger(parsed.pid) &&
      parsed.pid > 0 &&
      typeof parsed.host === "string" &&
      parsed.host.trim() !== "" &&
      Number.isInteger(parsed.port) &&
      parsed.port > 0 &&
      parsed.port <= 65535 &&
      typeof parsed.startedAt === "string"
    ) {
      return {
        state: "valid",
        record: {
          pid: parsed.pid,
          host: parsed.host,
          port: parsed.port,
          startedAt: parsed.startedAt,
        },
      };
    }
  } catch {
    // Malformed runtime record is reported distinctly from absence.
  }
  return { state: "invalid", record: null };
}

export function readOpsControlRecord(dataDir) {
  try {
    const parsed = JSON.parse(fs.readFileSync(opsControlPath(dataDir), "utf8"));
    if (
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

export function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === "EPERM";
  }
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function stopServiceProcess(pid, timeoutMs = 10000, pollMs = 100) {
  if (!Number.isInteger(pid) || pid <= 0) {
    throw new Error(`无效的进程 PID: ${pid}`);
  }
  if (pid === process.pid) {
    throw new Error("拒绝停止 ops 自身进程");
  }
  if (!isProcessAlive(pid)) return true;
  try {
    process.kill(pid, "SIGTERM");
  } catch (error) {
    if (error?.code === "ESRCH") return true;
    throw new Error(
      `无法停止实例 PID ${pid}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  return waitForProcessExit(pid, timeoutMs, pollMs);
}

export async function waitForProcessExit(pid, timeoutMs = 10000, pollMs = 100) {
  if (!Number.isInteger(pid) || pid <= 0) {
    throw new Error(`无效的进程 PID: ${pid}`);
  }
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!isProcessAlive(pid)) return true;
    await delay(pollMs);
  }
  return !isProcessAlive(pid);
}

export async function forceKillProcess(pid, timeoutMs = 5000, pollMs = 100) {
  if (!Number.isInteger(pid) || pid <= 0) {
    throw new Error(`无效的进程 PID: ${pid}`);
  }
  if (pid === process.pid) {
    throw new Error("拒绝强制结束 ops 自身进程");
  }
  if (!isProcessAlive(pid)) return true;
  try {
    process.kill(pid, "SIGKILL");
  } catch (error) {
    if (error?.code === "ESRCH") return true;
    throw new Error(
      `无法强制结束进程 PID ${pid}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  return waitForProcessExit(pid, timeoutMs, pollMs);
}

export function readRuntimeRecord(dataDir) {
  return inspectRuntimeRecord(dataDir).record;
}

export function readInstanceLock(dataDir) {
  try {
    const parsed = JSON.parse(fs.readFileSync(instanceLockPath(dataDir), "utf8"));
    if (Number.isInteger(parsed.pid) && parsed.pid > 0 && typeof parsed.startedAt === "string") {
      return { pid: parsed.pid, startedAt: parsed.startedAt };
    }
  } catch {
    // Missing or malformed instance lock is treated as absent.
  }
  return null;
}

export function clearRuntimeRecordForPid(dataDir, pid) {
  const record = readRuntimeRecord(dataDir);
  if (record?.pid === pid) {
    fs.rmSync(runtimePortPath(dataDir), { force: true });
  }
}

export function clearInstanceLockForPid(dataDir, pid) {
  const lock = readInstanceLock(dataDir);
  if (lock?.pid === pid) {
    fs.rmSync(instanceLockPath(dataDir), { force: true });
  }
}

export function clearOpsControlForPid(dataDir, pid) {
  const control = readOpsControlRecord(dataDir);
  if (control?.pid === pid) {
    fs.rmSync(opsControlPath(dataDir), { force: true });
  }
}

export function clearRuntimeStateForPid(dataDir, pid) {
  clearRuntimeRecordForPid(dataDir, pid);
  clearInstanceLockForPid(dataDir, pid);
  clearOpsControlForPid(dataDir, pid);
}

export async function findActiveService(config, timeoutMs = 1500) {
  const candidates = [];
  const record = readRuntimeRecord(config.dataDir);
  if (record && isProcessAlive(record.pid) && !isNonLocalFixedHost(record.host)) {
    candidates.push({
      config: { ...config, host: record.host, port: record.port },
      record,
    });
  }
  if (!isNonLocalFixedHost(config.host)) {
    candidates.push({ config: { ...config }, record: null });
  }
  const seen = new Set();
  for (const candidate of candidates) {
    const key = `${candidate.config.host}:${candidate.config.port}`;
    if (seen.has(key)) continue;
    seen.add(key);
    try {
      const health = await fetchHealth(candidate.config, timeoutMs);
      if (health.ok) {
        return { health, config: candidate.config, record: candidate.record };
      }
    } catch {
      // Try the next candidate.
    }
  }
  return null;
}

function loadEnv(repoRoot) {
  const envPath = path.join(repoRoot, ".env");
  if (!fs.existsSync(envPath)) {
    return { exists: false, error: null };
  }
  if (typeof process.loadEnvFile !== "function") {
    return { exists: true, error: "当前 Node 不支持 process.loadEnvFile，请使用 Node 24.x" };
  }
  try {
    process.loadEnvFile(envPath);
    return { exists: true, error: null };
  } catch (error) {
    return { exists: true, error: error instanceof Error ? error.message : String(error) };
  }
}

function loadEnvOrThrow(repoRoot) {
  const result = loadEnv(repoRoot);
  if (result.error) {
    throw new Error(`无法加载 .env: ${result.error}`);
  }
  return result;
}

export function isInside(childPath, parentPath) {
  const relative = path.relative(path.resolve(parentPath), path.resolve(childPath));
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

export function backupTimestamp(date = new Date()) {
  const pad = (value) => String(value).padStart(2, "0");
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    "-",
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds()),
  ].join("");
}

function tightenDataPermissions(dir) {
  if (process.platform === "win32") return;
  fs.chmodSync(dir, 0o700);
  for (const name of ["master.key", "session-secret"]) {
    const filePath = path.join(dir, name);
    if (fs.existsSync(filePath)) {
      fs.chmodSync(filePath, 0o600);
    }
  }
}

export function copyDataDir({ dataDir, outDir, repoRoot, now = new Date() }) {
  if (!fs.existsSync(dataDir)) {
    throw new Error(`数据目录不存在: ${dataDir}`);
  }
  if (!fs.statSync(dataDir).isDirectory()) {
    throw new Error(`数据路径不是目录: ${dataDir}`);
  }
  const backupRoot = path.resolve(outDir);
  if (isInside(backupRoot, repoRoot)) {
    throw new Error("备份目录必须位于仓库之外，避免备份文件和密钥被误提交");
  }
  fs.mkdirSync(backupRoot, { recursive: true });
  const targetDir = path.join(backupRoot, `domain-dashboard-${backupTimestamp(now)}`);
  if (fs.existsSync(targetDir)) {
    throw new Error(`备份目标已存在: ${targetDir}`);
  }
  try {
    fs.cpSync(dataDir, targetDir, { recursive: true, preserveTimestamps: true });
    tightenDataPermissions(targetDir);
  } catch (error) {
    fs.rmSync(targetDir, { recursive: true, force: true });
    throw new Error(`复制数据目录失败: ${error instanceof Error ? error.message : String(error)}`);
  }
  return targetDir;
}

function openSqliteDatabase(dbPath, options = {}) {
  if (!fs.existsSync(dbPath)) {
    throw new Error(`数据库不存在: ${dbPath}`);
  }
  try {
    return new DatabaseSync(dbPath, options);
  } catch (error) {
    throw new Error(
      `无法打开数据库 ${dbPath}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

export function listMockAccounts(dbPath) {
  const db = openSqliteDatabase(dbPath, { readOnly: true });
  try {
    return db
      .prepare(
        `SELECT a.id, a.provider, a.label, a.origin, a.mode, COUNT(d.id) AS domain_count
         FROM provider_accounts a
         LEFT JOIN domains d ON d.account_id = a.id
         WHERE a.kind = 'mock'
         GROUP BY a.id
         ORDER BY a.label, a.id`,
      )
      .all()
      .map((row) => ({
        id: String(row.id),
        provider: String(row.provider),
        label: String(row.label),
        origin: String(row.origin),
        mode: String(row.mode),
        domainCount: Number(row.domain_count),
      }));
  } catch (error) {
    throw new Error(
      `读取 Mock 数据失败: ${error instanceof Error ? error.message : String(error)}`,
    );
  } finally {
    db.close();
  }
}

export function deleteMockData(dbPath) {
  const db = openSqliteDatabase(dbPath);
  try {
    db.exec("BEGIN IMMEDIATE");
    try {
      const domainResult = db
        .prepare(
          "DELETE FROM domains WHERE account_id IN (SELECT id FROM provider_accounts WHERE kind = 'mock')",
        )
        .run();
      const accountResult = db.prepare("DELETE FROM provider_accounts WHERE kind = 'mock'").run();
      db.exec("COMMIT");
      return {
        accountCount: Number(accountResult.changes),
        domainCount: Number(domainResult.changes),
      };
    } catch (error) {
      try {
        db.exec("ROLLBACK");
      } catch {
        // Ignore rollback failures; the original error is more useful.
      }
      throw new Error(
        `删除 Mock 数据失败: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  } finally {
    db.close();
  }
}

export function replaceDataDir(sourceDir, dataDir) {
  const parent = path.dirname(dataDir);
  fs.mkdirSync(parent, { recursive: true });
  const suffix = `${process.pid}-${Date.now()}`;
  const staged = path.join(parent, `.${path.basename(dataDir)}.restore-${suffix}`);
  const old = path.join(parent, `.${path.basename(dataDir)}.old-${suffix}`);
  let movedOld = false;
  try {
    fs.cpSync(sourceDir, staged, { recursive: true, preserveTimestamps: true });
    tightenDataPermissions(staged);
    if (fs.existsSync(dataDir)) {
      fs.renameSync(dataDir, old);
      movedOld = true;
    }
    try {
      fs.renameSync(staged, dataDir);
    } catch (error) {
      if (movedOld && fs.existsSync(old) && !fs.existsSync(dataDir)) {
        fs.renameSync(old, dataDir);
        movedOld = false;
      }
      throw error;
    }
    if (movedOld) {
      fs.rmSync(old, { recursive: true, force: true });
    }
  } finally {
    if (fs.existsSync(staged)) {
      fs.rmSync(staged, { recursive: true, force: true });
    }
  }
}

function formatUrlHost(host) {
  const trimmed = host.trim().replace(/^\[|\]$/g, "");
  if (trimmed === "0.0.0.0") return "127.0.0.1";
  if (trimmed === "::") return "[::1]";
  return trimmed.includes(":") ? `[${trimmed}]` : trimmed;
}

export function localBaseUrl(host, port) {
  return `http://${formatUrlHost(host)}:${port}`;
}

export async function fetchHealth(config, timeoutMs = 3000) {
  const url = `${localBaseUrl(config.host, config.port)}/api/v1/health`;
  const response = await fetch(url, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await response.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = null;
  }
  const ok = Boolean(
    response.ok &&
      body &&
      body.service === SERVICE_ID &&
      body.status === "ok" &&
      body.database === "ok",
  );
  return { ok, status: response.status, body, url };
}

export async function fetchAuthStatus(config, timeoutMs = 3000) {
  const url = `${localBaseUrl(config.host, config.port)}/api/v1/auth/status`;
  const response = await fetch(url, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await response.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = null;
  }
  if (!response.ok || !body || (body.authMode !== "off" && body.authMode !== "password")) {
    throw new Error(`无法读取认证状态（HTTP ${response.status}）`);
  }
  return { authMode: body.authMode, lanAccess: Boolean(body.lanAccess), url };
}

function statusLocalUrl(host, port) {
  if (isLoopbackHost(host) || WILDCARD_HOSTS.has(host.trim())) {
    return `${localBaseUrl(host, port)}/`;
  }
  return null;
}

function statusLanUrls(host, port) {
  const trimmed = host.trim();
  if (!WILDCARD_HOSTS.has(trimmed)) {
    return isLoopbackHost(trimmed) ? [] : [`${localBaseUrl(trimmed, port)}/`];
  }
  const urls = new Set();
  for (const entries of Object.values(os.networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.family !== "IPv4" || entry.internal) continue;
      if (entry.address.startsWith("169.254.")) continue;
      urls.add(`http://${entry.address}:${port}/`);
    }
  }
  return [...urls];
}

function hasNewerServerBuild(startedAtIso) {
  const startedAtMs = Date.parse(startedAtIso);
  if (!Number.isFinite(startedAtMs)) return false;
  const scan = (dir) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return false;
    }
    for (const entry of entries) {
      const entryPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (scan(entryPath)) return true;
        continue;
      }
      if (!entry.isFile()) continue;
      try {
        if (fs.statSync(entryPath).mtimeMs > startedAtMs) return true;
      } catch {
        // Ignore entries removed while a build is running.
      }
    }
    return false;
  };
  return scan(SERVER_BUILD_DIR);
}

export function formatBusyDetails(details) {
  if (!details || typeof details !== "object") return "运行中任务";
  const parts = [];
  if (details.activeSyncRun) parts.push("1 个同步任务");
  if (Number(details.activeBatches) > 0) {
    parts.push(`${Number(details.activeBatches)} 个名称服务器批次`);
  }
  if (Number(details.runningOperations) > 0) {
    parts.push(`${Number(details.runningOperations)} 个名称服务器变更操作`);
  }
  return parts.length > 0 ? parts.join("、") : "运行中任务";
}

export function isLegacyHealthBody(body) {
  return !body || typeof body.startedAt !== "string" || typeof body.buildChanged !== "boolean";
}

export async function requestOpsShutdown(config, token, force = false, timeoutMs = 3000) {
  const url = `${localBaseUrl(config.host, config.port)}/api/v1/system/ops/shutdown`;
  let response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        "x-ops-token": token,
      },
      body: JSON.stringify(force ? { force: true } : {}),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    throw new Error(
      `无法调用本机运维关闭接口（${url}）: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  let body = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  return { status: response.status, ok: response.ok, body, url };
}

function isPortConnectable(host, port, timeoutMs = 400) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    let settled = false;
    const finish = (connected) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(connected);
    };
    socket.setTimeout(timeoutMs, () => finish(false));
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
  });
}

export async function checkPortAvailable(host, port) {
  const probeHost = formatUrlHost(host).replace(/^\[|\]$/g, "");
  if (await isPortConnectable(probeHost, port)) {
    return { available: false, code: "EADDRINUSE" };
  }
  return new Promise((resolve) => {
    const server = net.createServer();
    server.unref();
    const bindHost = host.trim().replace(/^\[|\]$/g, "");
    server.once("error", (error) => {
      resolve({ available: false, code: error.code ?? error.message });
    });
    server.listen({ host: bindHost, port, exclusive: true }, () => {
      server.close(() => resolve({ available: true, code: null }));
    });
  });
}

function pnpmInvocation(args) {
  if (process.platform === "win32") {
    // Fixed internal arguments only; no user input is interpolated here.
    const commandLine = ["pnpm", ...args].join(" ");
    return {
      command: process.env.ComSpec || "cmd.exe",
      args: ["/d", "/s", "/c", commandLine],
    };
  }
  return { command: "pnpm", args };
}

function runPnpmCapture(args) {
  const spec = pnpmInvocation(args);
  const result = spawnSync(spec.command, spec.args, {
    cwd: REPO_ROOT,
    env: process.env,
    encoding: "utf8",
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.error) {
    return { ok: false, stdout: "", stderr: "", error: result.error.message };
  }
  return {
    ok: result.status === 0,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
    error: result.status === 0 ? null : `退出码 ${result.status ?? "unknown"}`,
  };
}

function getPnpmVersion() {
  const result = runPnpmCapture(["--version"]);
  if (!result.ok) {
    return { ok: false, version: null };
  }
  return { ok: true, version: result.stdout.trim() };
}

function runInherited(command, args, { label, env = process.env }) {
  const result = spawnSync(command, args, {
    cwd: REPO_ROOT,
    env,
    stdio: "inherit",
    windowsHide: true,
  });
  if (result.error) {
    throw new Error(`${label} 启动失败: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(`${label} 失败，退出码 ${result.status ?? "unknown"}`);
  }
}

function runPnpmInherited(args, label) {
  const spec = pnpmInvocation(args);
  runInherited(spec.command, spec.args, { label });
}

function runGitCapture(args) {
  const result = spawnSync("git", args, {
    cwd: REPO_ROOT,
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
    encoding: "utf8",
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.error) {
    return { ok: false, stdout: "" };
  }
  return { ok: result.status === 0, stdout: result.stdout ?? "" };
}

function assertNodeSupported() {
  if (!isSupportedNodeVersion(process.versions.node)) {
    throw new Error(`需要 Node.js ${NODE_MAJOR}.x，当前为 v${process.versions.node}`);
  }
}

function requirePnpm() {
  const result = getPnpmVersion();
  if (!result.ok) {
    throw new Error(
      `缺少可用的 pnpm；需要 pnpm ${PNPM_MAJOR}.x，可执行 npm i -g pnpm@${PNPM_MAJOR}`,
    );
  }
  if (!isSupportedPnpmVersion(result.version)) {
    throw new Error(`需要 pnpm ${PNPM_MAJOR}.x，当前为 ${result.version || "未知版本"}`);
  }
  return result.version;
}

function requireNonEmpty(value, flag) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new UsageError(`${flag} 需要非空路径`);
  }
  return value;
}

async function assertServiceStopped(config) {
  const active = await findActiveService(config, 1500);
  if (active) {
    throw new Error(`检测到服务正在运行（${active.health.url}），请先停止服务后再执行此操作`);
  }
  const lock = readInstanceLock(config.dataDir);
  if (lock && isProcessAlive(lock.pid)) {
    const runtime = readRuntimeRecord(config.dataDir);
    const hint = runtime?.pid === lock.pid ? `，实际端口 ${runtime.port}` : "";
    throw new Error(
      `检测到本服务实例仍在运行或启动中（PID ${lock.pid}${hint}），请先停止服务后再执行此操作`,
    );
  }
  if (!config.portAuto) {
    const portState = await checkPortAvailable(config.host, config.port);
    if (!portState.available) {
      throw new Error(
        `监听地址 ${config.host}:${config.port} 仍被占用（${portState.code ?? "unknown"}），无法确认服务已停止，请先停止相关进程`,
      );
    }
  }
}

function printCheck(level, message) {
  process.stdout.write(`${level} ${message}\n`);
}

async function commandCheck() {
  let failures = 0;
  const nodeVersion = process.versions.node;
  if (isSupportedNodeVersion(nodeVersion)) {
    printCheck("[ok]", `Node.js v${nodeVersion}（要求 ${NODE_MAJOR}.x）`);
  } else {
    printCheck("[fail]", `Node.js v${nodeVersion}（要求 ${NODE_MAJOR}.x）`);
    failures += 1;
  }

  const pnpmResult = getPnpmVersion();
  if (!pnpmResult.ok) {
    printCheck(
      "[fail]",
      `pnpm 未安装或不可用（要求 ${PNPM_MAJOR}.x；可执行 npm i -g pnpm@${PNPM_MAJOR}）`,
    );
    failures += 1;
  } else if (!isSupportedPnpmVersion(pnpmResult.version)) {
    printCheck("[fail]", `pnpm ${pnpmResult.version}（要求 ${PNPM_MAJOR}.x）`);
    failures += 1;
  } else {
    printCheck("[ok]", `pnpm ${pnpmResult.version}（要求 ${PNPM_MAJOR}.x）`);
  }

  if (fs.existsSync(LOCKFILE)) {
    printCheck("[ok]", "锁文件 pnpm-lock.yaml 存在");
  } else {
    printCheck("[fail]", "锁文件 pnpm-lock.yaml 缺失");
    failures += 1;
  }

  let repoWritable = true;
  try {
    fs.accessSync(REPO_ROOT, fs.constants.W_OK);
  } catch {
    repoWritable = false;
  }
  if (repoWritable) {
    printCheck("[ok]", `仓库根目录可写: ${REPO_ROOT}`);
  } else {
    printCheck("[fail]", `仓库根目录不可写: ${REPO_ROOT}`);
    failures += 1;
  }

  const envState = loadEnv(REPO_ROOT);
  if (envState.error) {
    printCheck("[fail]", `.env 加载失败: ${envState.error}`);
    failures += 1;
  } else if (envState.exists) {
    printCheck("[ok]", ".env 已存在");
  } else {
    printCheck("[info]", ".env 不存在（setup 会从 .env.example 创建；默认仅回环免密）");
  }

  let config;
  try {
    config = readRuntimeConfig(REPO_ROOT);
  } catch (error) {
    printCheck("[fail]", `运行配置无效: ${error instanceof Error ? error.message : String(error)}`);
    failures += 1;
    config = readRuntimeConfig(REPO_ROOT, {});
  }

  if (fs.existsSync(config.dataDir)) {
    let dataWritable = true;
    try {
      fs.accessSync(config.dataDir, fs.constants.W_OK);
    } catch {
      dataWritable = false;
    }
    if (dataWritable) {
      printCheck("[ok]", `数据目录可写: ${config.dataDir}`);
    } else {
      printCheck("[fail]", `数据目录不可写: ${config.dataDir}`);
      failures += 1;
    }
  } else {
    printCheck("[info]", `数据目录尚未创建: ${config.dataDir}（首次启动创建）`);
  }
  if (!isInside(config.dbPath, config.dataDir)) {
    printCheck(
      "[info]",
      `DD_DB_PATH 位于数据目录之外: ${config.dbPath}（backup 不会自动备份该文件）`,
    );
  }

  if (fs.existsSync(SERVER_ENTRY)) {
    printCheck("[ok]", "构建产物 apps/server/dist/index.js 存在");
  } else {
    printCheck("[info]", "构建产物尚未生成（运行 setup 或 pnpm build）");
  }

  const configHostBindable = !isNonLocalFixedHost(config.host);
  if (!configHostBindable) {
    printCheck("[fail]", hostBindErrorMessage(config.host));
    failures += 1;
  }

  const recordInfo = inspectRuntimeRecord(config.dataDir);
  const staleRecord =
    recordInfo.state === "valid" &&
    recordInfo.record &&
    isProcessAlive(recordInfo.record.pid) &&
    isNonLocalFixedHost(recordInfo.record.host)
      ? recordInfo.record
      : null;
  if (staleRecord) {
    const current = listLocalIPv4Addresses();
    const currentText = current.length > 0 ? current.join("、") : "无";
    printCheck(
      "[fail]",
      `运行记录 PID ${staleRecord.pid} 的固定监听地址 ${staleRecord.host} 已不属于本机（当前本机 IPv4: ${currentText}）；请确认状态后用 pnpm ops restart --lan --force 恢复`,
    );
    failures += 1;
  }

  const activeService = configHostBindable ? await findActiveService(config) : null;
  if (activeService) {
    printCheck("[ok]", `已有本服务在运行: ${activeService.health.url}`);
  } else if (configHostBindable && !staleRecord) {
    const portState = await checkPortAvailable(config.host, config.port);
    if (portState.available) {
      printCheck("[ok]", `端口 ${config.host}:${config.port} 可用`);
    } else if (!config.portAuto) {
      printCheck(
        "[fail]",
        `端口 ${config.host}:${config.port} 已被其他进程占用（${portState.code ?? "unknown"}），且已禁用自动退避`,
      );
      failures += 1;
    } else {
      const candidates = portCandidates(config.port, true).slice(1);
      let nextPort = null;
      for (const candidatePort of candidates) {
        const candidateState = await checkPortAvailable(config.host, candidatePort);
        if (candidateState.available) {
          nextPort = candidatePort;
          break;
        }
      }
      const lastPort = candidates[candidates.length - 1] ?? config.port;
      if (nextPort === null) {
        printCheck(
          "[fail]",
          `端口 ${config.host}:${config.port}-${lastPort} 均被占用，无法自动退避`,
        );
        failures += 1;
      } else {
        printCheck(
          "[info]",
          `端口 ${config.host}:${config.port} 已被其他进程占用（${portState.code ?? "unknown"}）；start 将自动退避，首个可用端口: ${config.host}:${nextPort}`,
        );
      }
    }
  }

  if (failures > 0) {
    process.stderr.write(`ops: 检查发现 ${failures} 项未通过\n`);
    return 1;
  }
  process.stdout.write("检查通过\n");
  return 0;
}

async function commandSetup() {
  assertNodeSupported();
  requirePnpm();
  if (!fs.existsSync(ENV_PATH)) {
    if (!fs.existsSync(ENV_EXAMPLE)) {
      throw new Error(".env 不存在且缺少 .env.example，无法创建配置");
    }
    fs.copyFileSync(ENV_EXAMPLE, ENV_PATH);
    process.stderr.write("ops: 已从 .env.example 创建 .env（保留默认配置）\n");
  } else {
    process.stderr.write("ops: 保留已有 .env\n");
  }
  loadEnvOrThrow(REPO_ROOT);
  process.stderr.write("ops: 安装依赖（pnpm install --frozen-lockfile）\n");
  runPnpmInherited(["install", "--frozen-lockfile"], "pnpm install");
  process.stderr.write("ops: 构建项目（pnpm build）\n");
  runPnpmInherited(["build"], "pnpm build");
  process.stdout.write("安装与构建完成。启动服务: node scripts/ops.mjs start\n");
  return 0;
}

function runServerProcess(config, args, env = process.env) {
  const baseUrl = localBaseUrl(config.host, config.port);
  process.stderr.write(
    config.portAuto
      ? `ops: 启动服务（首选 ${baseUrl}，被占用时自动尝试后续端口；Ctrl+C 停止）\n`
      : `ops: 启动服务 ${baseUrl}（Ctrl+C 停止）\n`,
  );
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [SERVER_ENTRY, ...args], {
      cwd: REPO_ROOT,
      env,
      stdio: "inherit",
      windowsHide: true,
    });
    let settled = false;
    const forwardSignal = () => {
      if (!child.killed) {
        try {
          child.kill("SIGTERM");
        } catch {
          // Ignore races when the child already exited.
        }
      }
    };
    const cleanup = () => {
      process.removeListener("SIGINT", forwardSignal);
      process.removeListener("SIGTERM", forwardSignal);
    };
    process.once("SIGINT", forwardSignal);
    process.once("SIGTERM", forwardSignal);
    child.once("error", (error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(`启动服务失败: ${error.message}`));
    });
    child.once("exit", (code, signal) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(signal ? 1 : (code ?? 1));
    });
  });
}

async function commandStart(options = {}) {
  const startOptions = parseStartOptions(options);
  assertNodeSupported();
  loadEnvOrThrow(REPO_ROOT);
  const config = readRuntimeConfig(REPO_ROOT, process.env, startOptions.overrides);
  assertStartHostBindable(config, startOptions.overrides.host !== undefined);
  if (!fs.existsSync(SERVER_ENTRY)) {
    throw new Error(
      "未找到构建产物 apps/server/dist/index.js，请先执行 node scripts/ops.mjs setup",
    );
  }
  const activeService = await findActiveService(config);
  if (activeService) {
    throw new Error(`服务已在运行: ${activeService.health.url}`);
  }
  if (!config.portAuto) {
    const portState = await checkPortAvailable(config.host, config.port);
    if (!portState.available) {
      throw new Error(
        `监听地址 ${config.host}:${config.port} 不可用（${portState.code ?? "unknown"}），且已禁用自动退避`,
      );
    }
  }
  return runServerProcess(config, startOptions.args, process.env);
}

async function resolvePreservedRestartTarget(config, record) {
  if (isNonLocalFixedHost(record.host)) {
    const current = listLocalIPv4Addresses();
    const currentText = current.length > 0 ? current.join("、") : "无";
    throw new Error(
      `当前实例运行记录中的监听地址 ${record.host} 已不属于本机（当前本机 IPv4: ${currentText}），未停止；请显式传入 --lan --force 或 --lan --host <当前本机IP> --force 后重试`,
    );
  }
  const lanByHost = !isLoopbackHost(record.host);
  let authStatus;
  try {
    authStatus = await fetchAuthStatus(record, 3000);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(
      `无法读取当前实例认证模式（${message}），未停止；请显式传入 --lan/--no-lan/--host/--port 后重试`,
    );
  }
  if (Boolean(authStatus.lanAccess) !== lanByHost) {
    throw new Error(
      "当前实例的监听地址与认证状态不一致（运行记录与 /auth/status 不匹配），未停止；请先确认服务状态或显式传入启动选项",
    );
  }
  if (lanByHost && authStatus.authMode !== "password") {
    throw new Error(
      `当前实例监听非回环地址 ${record.host}，但认证模式为 ${authStatus.authMode}，未停止；请显式传入启动选项`,
    );
  }
  const args = ["--host", record.host, "--port", String(record.port)];
  const env = lanByHost
    ? process.env
    : { ...process.env, DD_LAN_ACCESS: "0", DD_AUTH_MODE: authStatus.authMode };
  return {
    config: { ...config, host: record.host, port: record.port },
    args,
    env,
  };
}

function inspectStaleHostRecord(config) {
  const recordInfo = inspectRuntimeRecord(config.dataDir);
  if (recordInfo.state !== "valid" || !recordInfo.record) return null;
  const record = recordInfo.record;
  if (!isProcessAlive(record.pid) || !isNonLocalFixedHost(record.host)) return null;
  const lock = readInstanceLock(config.dataDir);
  const control = readOpsControlRecord(config.dataDir);
  return {
    record,
    lock,
    control,
    identityMatches: Boolean(
      lock && control && lock.pid === record.pid && control.pid === record.pid,
    ),
  };
}

async function resolveStoppableInstance(config) {
  const active = await findActiveService(config);
  if (!active) {
    const stale = inspectStaleHostRecord(config);
    if (stale) {
      if (!stale.identityMatches) {
        throw new Error(
          `运行记录 PID ${stale.record.pid} 的监听地址 ${stale.record.host} 已不属于本机，但实例锁或本机运维控制记录不一致，未停止；请先确认并手工停止服务`,
        );
      }
      return {
        instance: {
          record: stale.record,
          lock: stale.lock,
          health: null,
          legacy: false,
          staleHost: true,
          config: { ...config, host: stale.record.host, port: stale.record.port },
        },
      };
    }
    return { instance: null };
  }
  const record = active.record;
  if (!record) {
    throw new Error(
      `检测到服务正在运行（${active.health.url}），但无法从 ${runtimePortPath(config.dataDir)} 确认 PID，未停止；请先手工停止服务`,
    );
  }
  const lock = readInstanceLock(config.dataDir);
  if (!lock || lock.pid !== record.pid) {
    throw new Error(
      `服务运行记录（PID ${record.pid}）与实例锁${lock ? `（PID ${lock.pid}）` : "缺失"}不一致，未停止；请先确认并手工停止服务`,
    );
  }
  return {
    instance: {
      record,
      lock,
      health: active.health,
      legacy: isLegacyHealthBody(active.health.body),
      config: { ...config, host: record.host, port: record.port },
    },
  };
}

function cleanupInactiveState(config) {
  const recordInfo = inspectRuntimeRecord(config.dataDir);
  const lock = readInstanceLock(config.dataDir);
  if (recordInfo.state === "invalid") {
    throw new Error(
      `运行记录损坏（${runtimePortPath(config.dataDir)}），未停止任何进程；请手工检查`,
    );
  }
  if (
    lock &&
    isProcessAlive(lock.pid) &&
    !(recordInfo.state === "valid" && recordInfo.record?.pid === lock.pid)
  ) {
    throw new Error(
      `检测到本服务实例仍在运行或启动中（PID ${lock.pid}），但健康检查未通过，未停止；请先确认服务状态`,
    );
  }
  if (recordInfo.state === "valid" && recordInfo.record) {
    const record = recordInfo.record;
    if (isProcessAlive(record.pid)) {
      throw new Error(
        `运行记录 PID ${record.pid} 仍在运行，但健康检查未通过或身份不匹配，未停止；请先确认服务状态`,
      );
    }
    clearRuntimeStateForPid(config.dataDir, record.pid);
    if (lock && isProcessAlive(lock.pid) === false && lock.pid !== record.pid) {
      clearInstanceLockForPid(config.dataDir, lock.pid);
      clearOpsControlForPid(config.dataDir, lock.pid);
    }
    return { staleCleaned: true, stalePid: record.pid };
  }
  if (lock) {
    if (isProcessAlive(lock.pid)) {
      throw new Error(
        `检测到本服务实例仍在运行或启动中（PID ${lock.pid}），但健康检查未通过，未停止；请先确认服务状态`,
      );
    }
    clearInstanceLockForPid(config.dataDir, lock.pid);
    clearOpsControlForPid(config.dataDir, lock.pid);
    return { staleCleaned: true, stalePid: lock.pid };
  }
  return { staleCleaned: false, stalePid: null };
}

async function stopStaleHostInstance(instance, { force = false } = {}) {
  const { record, config: instanceConfig } = instance;
  if (!force) {
    throw new Error(
      `当前实例运行记录中的监听地址 ${record.host} 已不属于本机，无法通过健康接口确认身份；未停止。确认无运行中任务后可加 --force 结束 PID ${record.pid} 并清理运行记录`,
    );
  }
  process.stderr.write(
    `ops: 警告：当前实例监听地址 ${record.host} 已不属于本机，无法确认优雅关闭；已使用 --force，将结束进程 PID ${record.pid} 并清理运行记录\n`,
  );
  const signaled = await stopServiceProcess(record.pid, 10000);
  if (!signaled) {
    const killed = await forceKillProcess(record.pid, 5000);
    if (!killed) {
      throw new Error(`无法结束进程 PID ${record.pid}；请确认进程状态后重试`);
    }
  }
  clearRuntimeStateForPid(instanceConfig.dataDir, record.pid);
}

async function stopVerifiedInstance(instance, { force = false } = {}) {
  const { record, legacy, config: instanceConfig } = instance;
  const dataDir = instanceConfig.dataDir;
  if (instance.staleHost) {
    return stopStaleHostInstance(instance, { force });
  }
  if (legacy) {
    if (!force) {
      throw new Error(
        `当前运行实例（PID ${record.pid}）不支持本机运维控制通道，无法检查运行中任务或确认优雅关闭；未停止。确认无运行中任务后可加 --force 强制停止`,
      );
    }
    process.stderr.write(
      "ops: 警告：当前实例不支持本机运维控制通道，将回退操作系统信号；无法确认优雅关闭\n",
    );
    const signaled = await stopServiceProcess(record.pid, 10000);
    if (!signaled) {
      const killed = await forceKillProcess(record.pid, 5000);
      if (!killed) {
        throw new Error(`无法结束进程 PID ${record.pid}；请确认进程状态后重试`);
      }
    }
    clearRuntimeStateForPid(dataDir, record.pid);
    return;
  }
  const control = readOpsControlRecord(dataDir);
  if (!control || control.pid !== record.pid) {
    throw new Error(
      `无法读取与运行记录匹配的本机运维控制记录（${opsControlPath(dataDir)}）；未停止服务`,
    );
  }
  if (force) {
    process.stderr.write(
      "ops: 警告：已使用 --force，将跳过运行中任务保护，并可能在优雅关闭超时后强制结束进程\n",
    );
  }
  const response = await requestOpsShutdown(instanceConfig, control.token, force);
  const errorCode = response.body?.error?.code;
  if (response.status === 202 && response.body?.accepted === true) {
    // Accepted; wait for the service process to finish graceful shutdown.
  } else if (response.status === 409 && errorCode === "OPS_BUSY") {
    throw new Error(
      `检测到运行中任务（${formatBusyDetails(response.body?.error?.details)}），未停止；确认中断风险后可加 --force 重试`,
    );
  } else if (response.status === 409 && errorCode === "OPS_IN_PROGRESS") {
    throw new Error("服务已在停止过程中；请等待退出后重试");
  } else if (response.status === 401 || response.status === 403) {
    throw new Error(
      `本机运维关闭被拒绝（HTTP ${response.status}${errorCode ? ` ${errorCode}` : ""}）；未停止服务`,
    );
  } else {
    throw new Error(
      `本机运维关闭失败（HTTP ${response.status}${errorCode ? ` ${errorCode}` : ""}）；未停止服务`,
    );
  }
  const exited = await waitForProcessExit(record.pid, 10000);
  if (!exited) {
    if (!force) {
      throw new Error(
        `服务未在 10 秒内退出（PID ${record.pid}）；未强制结束，请检查进程状态后重试`,
      );
    }
    process.stderr.write(
      `ops: 警告：优雅关闭超时（PID ${record.pid}），正在强制结束；运行中任务可能被中断\n`,
    );
    const killed = await forceKillProcess(record.pid, 5000);
    if (!killed) {
      throw new Error(`无法结束进程 PID ${record.pid}；请确认进程状态后重试`);
    }
  }
  clearRuntimeStateForPid(dataDir, record.pid);
}

async function commandStop(options = {}) {
  const force = options.force === true;
  assertNodeSupported();
  loadEnvOrThrow(REPO_ROOT);
  const config = readRuntimeConfig(REPO_ROOT);
  const { instance } = await resolveStoppableInstance(config);
  if (!instance) {
    const cleanup = cleanupInactiveState(config);
    if (cleanup.staleCleaned) {
      process.stdout.write(`服务未在运行（已清理过期记录 PID ${cleanup.stalePid}）。\n`);
    } else {
      process.stdout.write("服务未在运行。\n");
    }
    return 0;
  }
  process.stderr.write(
    `ops: 停止服务（PID ${instance.record.pid}，${localBaseUrl(instance.record.host, instance.record.port)}）\n`,
  );
  await stopVerifiedInstance(instance, { force });
  process.stdout.write(`服务已停止（PID ${instance.record.pid}）。\n`);
  return 0;
}

async function commandRestart(options = {}) {
  const startOptions = parseStartOptions(options);
  const force = options.force === true;
  const hasExplicitOptions =
    options.lan !== undefined ||
    options["no-lan"] !== undefined ||
    options.host !== undefined ||
    options.port !== undefined;
  assertNodeSupported();
  loadEnvOrThrow(REPO_ROOT);
  const config = readRuntimeConfig(REPO_ROOT, process.env, startOptions.overrides);
  assertStartHostBindable(config, startOptions.overrides.host !== undefined);
  if (!fs.existsSync(SERVER_ENTRY)) {
    throw new Error(
      "未找到构建产物 apps/server/dist/index.js，请先执行 node scripts/ops.mjs setup",
    );
  }
  const { instance } = await resolveStoppableInstance(config);
  if (instance) {
    const { record } = instance;
    const preservedTarget = hasExplicitOptions
      ? null
      : await resolvePreservedRestartTarget(config, record);
    if (!config.portAuto && config.port !== record.port) {
      const portState = await checkPortAvailable(config.host, config.port);
      if (!portState.available) {
        throw new Error(
          `目标监听地址 ${config.host}:${config.port} 不可用（${portState.code ?? "unknown"}），且已禁用自动退避；未停止当前实例`,
        );
      }
    }
    process.stderr.write(
      `ops: 停止当前实例（PID ${record.pid}，${localBaseUrl(record.host, record.port)}）\n`,
    );
    await stopVerifiedInstance(instance, { force });
    if (preservedTarget) {
      return runServerProcess(preservedTarget.config, preservedTarget.args, preservedTarget.env);
    }
    return commandStart(options);
  }
  cleanupInactiveState(config);
  return commandStart(options);
}

function finishStatusFailure(json, reason, message) {
  if (json) {
    process.stdout.write(`${JSON.stringify({ running: false, reason, message }, null, 2)}\n`);
  } else {
    process.stderr.write(`ops: ${message}\n`);
  }
  return 1;
}

async function commandStatus(options = {}) {
  const json = options.json === true;
  loadEnvOrThrow(REPO_ROOT);
  const config = readRuntimeConfig(REPO_ROOT);
  const recordInfo = inspectRuntimeRecord(config.dataDir);
  if (recordInfo.state === "invalid") {
    return finishStatusFailure(
      json,
      "invalid_record",
      `运行记录损坏: ${runtimePortPath(config.dataDir)}`,
    );
  }
  if (recordInfo.state === "missing") {
    const lock = readInstanceLock(config.dataDir);
    if (lock && isProcessAlive(lock.pid)) {
      return finishStatusFailure(
        json,
        "unreachable",
        `实例锁显示服务进程（PID ${lock.pid}）仍在运行或启动中，但缺少运行记录且健康检查未通过`,
      );
    }
    const active = await findActiveService(config, 1500);
    if (active) {
      return finishStatusFailure(
        json,
        "unverifiable",
        `检测到本服务健康接口（${active.health.url}）但缺少运行记录，无法验证实例归属`,
      );
    }
    return finishStatusFailure(
      json,
      "not_running",
      `服务未在运行（${localBaseUrl(config.host, config.port)}/）`,
    );
  }
  const record = recordInfo.record;
  if (!isProcessAlive(record.pid)) {
    return finishStatusFailure(json, "stale_record", `运行记录已过期（PID ${record.pid} 未运行）`);
  }
  if (isNonLocalFixedHost(record.host)) {
    const current = listLocalIPv4Addresses();
    const currentText = current.length > 0 ? current.join("、") : "无";
    const hint =
      current.length > 0
        ? `pnpm ops restart --lan --force（或 --lan --host ${current[0]} --force）`
        : "pnpm ops restart --lan --force";
    return finishStatusFailure(
      json,
      "host_changed",
      `运行记录中的监听地址 ${record.host} 已不属于本机（当前本机 IPv4: ${currentText}）；服务进程 PID ${record.pid} 仍在运行但无法通过该地址访问。请确认无运行中任务后执行 ${hint} 重新启动。`,
    );
  }
  const targetConfig = { ...config, host: record.host, port: record.port };
  let health;
  try {
    health = await fetchHealth(targetConfig, 3000);
  } catch (error) {
    return finishStatusFailure(
      json,
      "unreachable",
      `健康检查不可达（${error instanceof Error ? error.message : String(error)}）`,
    );
  }
  if (!health.ok) {
    return finishStatusFailure(
      json,
      "unreachable",
      `健康检查失败（${health.url}，HTTP ${health.status}）`,
    );
  }
  let auth;
  try {
    auth = await fetchAuthStatus(targetConfig, 3000);
  } catch (error) {
    return finishStatusFailure(
      json,
      "unreachable",
      `认证状态不可读取（${error instanceof Error ? error.message : String(error)}）`,
    );
  }
  const body = health.body ?? {};
  const startedAt = typeof body.startedAt === "string" ? body.startedAt : record.startedAt;
  const buildChanged =
    typeof body.buildChanged === "boolean" ? body.buildChanged : hasNewerServerBuild(startedAt);
  const mode = isLoopbackHost(record.host) ? "local" : "lan";
  const payload = {
    running: true,
    status: String(body.status ?? "ok"),
    database: String(body.database ?? "ok"),
    version: body.version !== undefined ? String(body.version) : null,
    uptimeSeconds: typeof body.uptimeSeconds === "number" ? body.uptimeSeconds : null,
    startedAt,
    buildChanged,
    mode,
    bindHost: record.host,
    port: record.port,
    localUrl: statusLocalUrl(record.host, record.port),
    lanUrls: statusLanUrls(record.host, record.port),
    authMode: auth.authMode,
    healthUrl: health.url,
  };
  if (json) {
    process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
    return 0;
  }
  process.stdout.write(`地址: ${payload.healthUrl}\n`);
  process.stdout.write(`状态: ${payload.status}\n`);
  process.stdout.write(`数据库: ${payload.database}\n`);
  if (payload.version !== null) {
    process.stdout.write(`版本: ${payload.version}\n`);
  }
  if (payload.uptimeSeconds !== null) {
    process.stdout.write(`运行时长: ${payload.uptimeSeconds} 秒\n`);
  }
  process.stdout.write(`运行模式: ${payload.mode === "lan" ? "局域网" : "仅本机"}\n`);
  process.stdout.write(`监听地址: ${payload.bindHost}:${payload.port}\n`);
  if (payload.localUrl) {
    process.stdout.write(`本机入口: ${payload.localUrl}\n`);
  }
  if (payload.lanUrls.length > 0) {
    process.stdout.write(`局域网入口: ${payload.lanUrls.join("、")}\n`);
  }
  process.stdout.write(`认证模式: ${payload.authMode === "password" ? "密码" : "免密"}\n`);
  process.stdout.write(`启动时间: ${payload.startedAt}\n`);
  process.stdout.write(`构建状态: ${payload.buildChanged ? "构建已更新，待重启" : "当前"}\n`);
  if (mode === "lan") {
    process.stderr.write(
      "ops: 提示：局域网模式使用 HTTP 不加密，需要密码登录；首次设密只能在服务器本机完成，防火墙需按实际端口放行并限制本地子网。\n",
    );
  }
  return 0;
}

async function commandBackup(options) {
  const outDir = requireNonEmpty(options.out, "--out");
  loadEnvOrThrow(REPO_ROOT);
  const config = readRuntimeConfig(REPO_ROOT);
  if (!fs.existsSync(config.dataDir)) {
    throw new Error(`数据目录不存在，无法备份: ${config.dataDir}`);
  }
  if (!isInside(config.dbPath, config.dataDir)) {
    throw new Error(
      `DD_DB_PATH 位于数据目录之外（${config.dbPath}），backup 不会自动备份该文件；请先调整配置或手动备份`,
    );
  }
  await assertServiceStopped(config);
  const targetDir = copyDataDir({
    dataDir: config.dataDir,
    outDir,
    repoRoot: REPO_ROOT,
  });
  process.stdout.write(`备份完成: ${targetDir}\n`);
  process.stderr.write(
    "ops: 备份包含 master.key 与账号凭据，请妥善保管，不要提交到仓库或公开分享\n",
  );
  return 0;
}

async function commandRestore(options) {
  const fromDir = path.resolve(requireNonEmpty(options.from, "--from"));
  const safetyOut = options["safety-out"]
    ? path.resolve(requireNonEmpty(options["safety-out"], "--safety-out"))
    : null;
  if (!fs.existsSync(fromDir) || !fs.statSync(fromDir).isDirectory()) {
    throw new Error(`备份目录不存在: ${fromDir}`);
  }
  loadEnvOrThrow(REPO_ROOT);
  const config = readRuntimeConfig(REPO_ROOT);
  if (isInside(fromDir, config.dataDir)) {
    throw new Error("不能从当前数据目录内部恢复");
  }
  const backupDbPath = path.join(fromDir, path.basename(config.dbPath));
  if (!fs.existsSync(backupDbPath)) {
    throw new Error(`备份缺少数据库文件: ${backupDbPath}`);
  }
  if (!fs.existsSync(path.join(fromDir, "master.key"))) {
    throw new Error(`备份缺少 master.key: ${fromDir}`);
  }
  if (safetyOut && isInside(safetyOut, fromDir)) {
    throw new Error("--safety-out 不能位于备份来源目录内");
  }
  const dataExists = fs.existsSync(config.dataDir);
  if (dataExists && !safetyOut) {
    throw new UsageError("当前数据目录已存在，restore 需要 --safety-out <目录> 先保存安全备份");
  }
  await assertServiceStopped(config);
  let safetyBackup = null;
  if (dataExists) {
    safetyBackup = copyDataDir({
      dataDir: config.dataDir,
      outDir: safetyOut,
      repoRoot: REPO_ROOT,
    });
    process.stderr.write(`ops: 已保存当前数据备份: ${safetyBackup}\n`);
  }
  try {
    replaceDataDir(fromDir, config.dataDir);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const hint = safetyBackup ? `（当前数据备份: ${safetyBackup}）` : "";
    throw new Error(`恢复数据目录失败: ${message}${hint}`);
  }
  process.stdout.write(`恢复完成: ${fromDir} -> ${config.dataDir}\n`);
  if (safetyBackup) {
    process.stdout.write(`安全备份: ${safetyBackup}\n`);
  }
  process.stdout.write("请启动服务并检查健康接口、账号列表与凭据解密。\n");
  return 0;
}

async function commandCleanupMock(options = {}) {
  const apply = options.apply === true;
  const backupOut = apply
    ? path.resolve(requireNonEmpty(options["backup-out"], "--backup-out"))
    : null;
  loadEnvOrThrow(REPO_ROOT);
  const config = readRuntimeConfig(REPO_ROOT);
  if (!fs.existsSync(config.dbPath)) {
    throw new Error(`数据库不存在: ${config.dbPath}`);
  }
  if (!isInside(config.dbPath, config.dataDir)) {
    throw new Error(
      `DD_DB_PATH 位于数据目录之外（${config.dbPath}），cleanup-mock 无法通过数据目录备份保护该数据库`,
    );
  }
  const accounts = listMockAccounts(config.dbPath);
  const totalDomains = accounts.reduce((sum, account) => sum + account.domainCount, 0);
  if (accounts.length === 0) {
    process.stdout.write(`未发现 Mock 账号（数据库: ${config.dbPath}）\n`);
    return 0;
  }
  process.stdout.write(
    `发现 ${accounts.length} 个 Mock 账号，共 ${totalDomains} 个域名（数据库: ${config.dbPath}）：\n`,
  );
  for (const account of accounts) {
    process.stdout.write(
      `  - ${account.label} | ${account.provider} | ${account.mode} | ${account.origin} | 域名 ${account.domainCount} | ${account.id}\n`,
    );
  }
  if (!apply) {
    process.stdout.write(
      "预览完成，数据库未修改。确认删除请运行：node scripts/ops.mjs cleanup-mock --apply --backup-out <仓库外目录>\n",
    );
    return 0;
  }
  await assertServiceStopped(config);
  const targetDir = copyDataDir({
    dataDir: config.dataDir,
    outDir: backupOut,
    repoRoot: REPO_ROOT,
  });
  process.stderr.write(`ops: 已备份当前数据: ${targetDir}\n`);
  const result = deleteMockData(config.dbPath);
  process.stdout.write(
    `清理完成: 删除 ${result.accountCount} 个 Mock 账号与 ${result.domainCount} 个 Mock 域名\n`,
  );
  process.stdout.write(`数据备份: ${targetDir}\n`);
  return 0;
}

async function commandUpdate(options) {
  assertNodeSupported();
  requirePnpm();
  const backupOut = options["backup-out"]
    ? path.resolve(requireNonEmpty(options["backup-out"], "--backup-out"))
    : null;
  loadEnvOrThrow(REPO_ROOT);
  const config = readRuntimeConfig(REPO_ROOT);
  const dataExists = fs.existsSync(config.dataDir);
  if (dataExists && !backupOut) {
    throw new UsageError("update 需要 --backup-out <目录> 先备份当前数据");
  }
  if (dataExists && !isInside(config.dbPath, config.dataDir)) {
    throw new Error(
      `DD_DB_PATH 位于数据目录之外（${config.dbPath}），update 不会自动备份该文件；请先手动处理`,
    );
  }
  const gitVersion = runGitCapture(["--version"]);
  if (!gitVersion.ok) {
    throw new Error("update 需要 Git，但当前无法执行 git");
  }
  const status = runGitCapture(["status", "--porcelain"]);
  if (!status.ok) {
    throw new Error("无法读取 Git 工作区状态");
  }
  if (status.stdout.trim() !== "") {
    throw new Error("工作区有未提交改动，update 已中止；请先提交、暂存或清理改动的文件");
  }
  await assertServiceStopped(config);
  let backupPath = null;
  if (dataExists) {
    backupPath = copyDataDir({
      dataDir: config.dataDir,
      outDir: backupOut,
      repoRoot: REPO_ROOT,
    });
    process.stderr.write(`ops: 已备份当前数据: ${backupPath}\n`);
  } else {
    process.stderr.write("ops: 未发现数据目录，跳过数据备份\n");
  }
  try {
    process.stderr.write("ops: 拉取代码（git pull --ff-only）\n");
    runInherited("git", ["pull", "--ff-only"], {
      label: "git pull",
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
    });
    process.stderr.write("ops: 安装依赖（pnpm install --frozen-lockfile）\n");
    runPnpmInherited(["install", "--frozen-lockfile"], "pnpm install");
    process.stderr.write("ops: 构建项目（pnpm build）\n");
    runPnpmInherited(["build"], "pnpm build");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const hint = backupPath ? `（数据备份: ${backupPath}）` : "";
    throw new Error(`更新失败: ${message}${hint}`);
  }
  process.stdout.write("更新与构建完成。\n");
  if (backupPath) {
    process.stdout.write(`数据备份: ${backupPath}\n`);
  }
  process.stdout.write("启动服务: node scripts/ops.mjs start\n");
  return 0;
}

export async function main(argv) {
  const { command, help, options } = parseCliArgs(argv);
  if (help) {
    process.stdout.write(HELP);
    return 0;
  }
  switch (command) {
    case "check":
      return commandCheck();
    case "setup":
      return commandSetup();
    case "start":
      return commandStart(options);
    case "stop":
      return commandStop(options);
    case "restart":
      return commandRestart(options);
    case "status":
      return commandStatus(options);
    case "backup":
      return commandBackup(options);
    case "restore":
      return commandRestore(options);
    case "cleanup-mock":
      return commandCleanupMock(options);
    case "update":
      return commandUpdate(options);
    default:
      throw new UsageError(`未知命令: ${command}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(SCRIPT_PATH)) {
  main(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      const usage = error instanceof UsageError;
      const message = error instanceof Error ? error.message : String(error);
      process.stderr.write(`ops: ${message}\n`);
      if (usage) {
        process.stderr.write("运行 node scripts/ops.mjs --help 查看用法。\n");
      }
      process.exitCode = usage ? 2 : 1;
    });
}
