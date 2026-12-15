// scripts/windows-launcher.mjs - Start/stop launcher for the Windows portable package.
// Invoked by start.cmd/stop.cmd with the bundled runtime or a system Node.js 24.x.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  checkPortAvailable,
  fetchHealth,
  isSupportedNodeVersion,
  localBaseUrl,
  readRuntimeConfig,
} from "./ops.mjs";

const SCRIPT_PATH = fileURLToPath(import.meta.url);
const APP_ROOT = path.resolve(path.dirname(SCRIPT_PATH), "..");
const SERVER_ENTRY = path.join(APP_ROOT, "apps", "server", "dist", "index.js");
const LOCAL_APP_DATA = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
const PROFILE_ROOT = path.join(LOCAL_APP_DATA, "domain-dashboard");
const DATA_DIR = path.join(PROFILE_ROOT, "data");
const LOG_DIR = path.join(PROFILE_ROOT, "logs");
const PID_FILE = path.join(PROFILE_ROOT, "server.pid");
const PROFILE_ENV = path.join(PROFILE_ROOT, ".env");

export const HELP = `windows-launcher.mjs - Windows 便携包启动与停止入口

用法
  node scripts/windows-launcher.mjs <start|stop|status>
  -h, --help

说明
  - start 会在后台启动服务并打开默认浏览器；服务已在运行时只打开浏览器。
  - stop 会根据运行记录停止由启动器启动的服务进程。
  - 数据保存在 %LOCALAPPDATA%\\domain-dashboard\\data，日志保存在同级 logs 目录。
  - 退出码：0 成功，1 运行失败，2 用法错误。
`;

class UsageError extends Error {
  constructor(message) {
    super(message);
    this.name = "UsageError";
  }
}

export function parseLauncherArgs(argv) {
  if (argv.length === 0) {
    throw new UsageError("缺少命令");
  }
  const first = argv[0];
  if (first === "--help" || first === "-h" || first === "help") {
    return { command: null, help: true };
  }
  if (!["start", "stop", "status"].includes(first)) {
    throw new UsageError(`未知命令: ${first}`);
  }
  try {
    const { values } = parseArgs({
      args: argv.slice(1),
      options: { help: { type: "boolean", short: "h" } },
      allowPositionals: false,
      strict: true,
    });
    if (values.help) {
      return { command: null, help: true };
    }
    return { command: first, help: false };
  } catch (error) {
    throw new UsageError(error instanceof Error ? error.message : String(error));
  }
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function assertNodeSupported() {
  if (!isSupportedNodeVersion(process.versions.node)) {
    throw new Error(`需要 Node.js 24.x，当前为 v${process.versions.node}`);
  }
}

function loadProfileEnv() {
  fs.mkdirSync(PROFILE_ROOT, { recursive: true });
  if (fs.existsSync(PROFILE_ENV)) {
    if (typeof process.loadEnvFile !== "function") {
      throw new Error("当前 Node 不支持 process.loadEnvFile，请使用 Node.js 24.x");
    }
    process.loadEnvFile(PROFILE_ENV);
  }
  process.env.DD_DATA_DIR = DATA_DIR;
}

function openBrowser(url) {
  if (process.env.DD_NO_BROWSER) return;
  const comspec = process.env.ComSpec || "cmd.exe";
  const result = spawnSync(comspec, ["/d", "/s", "/c", `start "" "${url}"`], {
    windowsHide: true,
    stdio: "ignore",
  });
  if (result.error) {
    process.stderr.write(`无法自动打开浏览器，请手动访问: ${url}\n`);
  }
}

function isProcessRunning(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === "EPERM";
  }
}

async function commandStart() {
  assertNodeSupported();
  loadProfileEnv();
  const config = readRuntimeConfig(APP_ROOT, process.env);
  const baseUrl = `${localBaseUrl(config.host, config.port)}/`;
  let existing = null;
  try {
    existing = await fetchHealth(config, 1500);
  } catch {
    existing = null;
  }
  if (existing?.ok) {
    process.stdout.write(`服务已在运行：${baseUrl}\n`);
    openBrowser(baseUrl);
    return 0;
  }
  if (!fs.existsSync(SERVER_ENTRY)) {
    throw new Error(`缺少服务文件: ${SERVER_ENTRY}`);
  }
  const portState = await checkPortAvailable(config.host, config.port);
  if (!portState.available) {
    throw new Error(
      `端口 ${config.host}:${config.port} 已被其他进程占用（${portState.code ?? "unknown"}），请先关闭占用程序。`,
    );
  }
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(LOG_DIR, { recursive: true });
  const outLog = path.join(LOG_DIR, "server.out.log");
  const errLog = path.join(LOG_DIR, "server.err.log");
  const outFd = fs.openSync(outLog, "a");
  const errFd = fs.openSync(errLog, "a");
  let child;
  try {
    child = spawn(process.execPath, [SERVER_ENTRY], {
      cwd: APP_ROOT,
      env: process.env,
      detached: true,
      windowsHide: true,
      stdio: ["ignore", outFd, errFd],
    });
  } finally {
    fs.closeSync(outFd);
    fs.closeSync(errFd);
  }
  let exited = false;
  let exitInfo = "";
  let spawnError = null;
  child.once("exit", (code, signal) => {
    exited = true;
    exitInfo = signal ? `signal ${signal}` : `code ${String(code)}`;
  });
  child.once("error", (error) => {
    spawnError = error;
  });
  if (child.pid) {
    fs.writeFileSync(
      PID_FILE,
      JSON.stringify(
        {
          pid: child.pid,
          host: config.host,
          port: config.port,
          startedAt: new Date().toISOString(),
        },
        null,
        2,
      ),
      "utf8",
    );
  }
  child.unref();

  let healthy = false;
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (spawnError || exited) break;
    await delay(250);
    try {
      const health = await fetchHealth(config, 1000);
      if (health.ok) {
        healthy = true;
        break;
      }
    } catch {
      // Server is still starting.
    }
  }
  if (!healthy) {
    if (child.pid && !exited) {
      try {
        child.kill();
      } catch {
        // Ignore races if the child already exited.
      }
    }
    fs.rmSync(PID_FILE, { force: true });
    const detail = spawnError
      ? spawnError.message
      : exited
        ? `服务提前退出（${exitInfo}）`
        : "健康检查超时";
    throw new Error(`服务启动失败：${detail}。请查看日志目录: ${LOG_DIR}`);
  }
  process.stdout.write(`服务已启动：${baseUrl}\n数据目录：${DATA_DIR}\n日志目录：${LOG_DIR}\n`);
  openBrowser(baseUrl);
  return 0;
}

async function commandStop() {
  assertNodeSupported();
  loadProfileEnv();
  const config = readRuntimeConfig(APP_ROOT, process.env);
  let pid = null;
  if (fs.existsSync(PID_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(PID_FILE, "utf8"));
      if (Number.isInteger(parsed.pid) && parsed.pid > 0) {
        pid = parsed.pid;
      }
    } catch {
      pid = null;
    }
  }
  if (!pid) {
    let healthOk = false;
    try {
      healthOk = (await fetchHealth(config, 1200)).ok;
    } catch {
      healthOk = false;
    }
    if (healthOk) {
      throw new Error(
        `服务正在运行，但未找到进程记录: ${PID_FILE}；请在任务管理器中结束占用端口 ${config.port} 的进程`,
      );
    }
    process.stdout.write("服务未在运行。\n");
    return 0;
  }
  if (!isProcessRunning(pid)) {
    fs.rmSync(PID_FILE, { force: true });
    process.stdout.write("服务未在运行（已清理过期进程记录）。\n");
    return 0;
  }
  try {
    process.kill(pid, "SIGTERM");
  } catch (error) {
    if (error?.code !== "ESRCH") {
      throw new Error(
        `无法停止进程 ${pid}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
  let stopped = false;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    await delay(250);
    if (!isProcessRunning(pid)) {
      stopped = true;
      break;
    }
  }
  if (!stopped) {
    throw new Error(`进程 ${pid} 未在预期时间内退出，请在任务管理器中手动结束。`);
  }
  fs.rmSync(PID_FILE, { force: true });
  process.stdout.write(`服务已停止（PID ${pid}）。\n`);
  return 0;
}

async function commandStatus() {
  assertNodeSupported();
  loadProfileEnv();
  const config = readRuntimeConfig(APP_ROOT, process.env);
  const result = await fetchHealth(config, 3000).catch(() => null);
  if (!result?.ok) {
    throw new Error(`服务未运行或健康检查失败: ${localBaseUrl(config.host, config.port)}/`);
  }
  process.stdout.write(`地址: ${result.url}\n`);
  process.stdout.write(`状态: ${String(result.body?.status ?? "unknown")}\n`);
  process.stdout.write(`数据库: ${String(result.body?.database ?? "unknown")}\n`);
  if (result.body?.version !== undefined) {
    process.stdout.write(`版本: ${String(result.body.version)}\n`);
  }
  return 0;
}

async function main(argv) {
  const { command, help } = parseLauncherArgs(argv);
  if (help) {
    process.stdout.write(HELP);
    return 0;
  }
  switch (command) {
    case "start":
      return commandStart();
    case "stop":
      return commandStop();
    case "status":
      return commandStatus();
    default:
      throw new UsageError(`未知命令: ${String(command)}`);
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
      process.stderr.write(`windows-launcher: ${message}\n`);
      if (usage) {
        process.stderr.write("运行 node scripts/windows-launcher.mjs --help 查看用法。\n");
      }
      process.exitCode = usage ? 2 : 1;
    });
}
