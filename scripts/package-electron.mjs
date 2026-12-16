// scripts/package-electron.mjs - Build the Windows x64 NSIS installer for domain-dashboard.
// Usage: node scripts/package-electron.mjs --help
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { isSupportedNodeVersion, isSupportedPnpmVersion } from "./ops.mjs";
import { assertNoForbiddenPayloadFiles, REPO_ROOT, sha256File } from "./package-windows.mjs";

const SCRIPT_PATH = fileURLToPath(import.meta.url);
export const ELECTRON_VERSION = "45.7.0";
const ELECTRON_PACKAGE_DIR = path.join(REPO_ROOT, "apps", "desktop", "node_modules", "electron");
const ELECTRON_DIST_DIR = path.join(ELECTRON_PACKAGE_DIR, "dist");
const ELECTRON_EXE = path.join(ELECTRON_DIST_DIR, "electron.exe");
const ELECTRON_BUILDER_CLI = path.join(REPO_ROOT, "node_modules", "electron-builder", "cli.js");
const DESKTOP_DIST_DIR = path.join(REPO_ROOT, "apps", "desktop", "dist");
const APP_EXECUTABLE_NAME = "domain-dashboard";
const PRODUCT_NAME = "Domain Dashboard";

export const HELP = `package-electron.mjs - 生成 Electron Windows 桌面应用 NSIS 安装器

用法
  node scripts/package-electron.mjs [选项]
  pnpm package:electron [-- 选项]

选项
  --out <目录>        产物输出目录（默认 dist/windows）
  --skip-build        跳过 pnpm install 与 pnpm build，直接使用现有构建产物
  --keep-work         失败或成功后保留临时工作目录，便于排查
  -h, --help          显示帮助

说明
  - 构建端要求 Windows x64、Node.js 24.x、pnpm 12.x；需要已安装 Electron 与
    electron-builder 依赖，并具备可用的 Electron 运行时（apps/desktop/node_modules/electron/dist）。
  - 产物为 <out>/domain-dashboard-<version>-win-x64-setup.exe 与同名 .sha256。
  - 服务端载荷位于安装后 resources/server，使用 Electron 内置 Node 运行；
    首版不签名、不自动更新，卸载保留 %LOCALAPPDATA%\\domain-dashboard。
  - 退出码：0 成功，1 运行失败，2 用法错误。

示例
  pnpm package:electron
  pnpm package:electron -- --skip-build
  node scripts/package-electron.mjs --out /path/to/release
`;

class UsageError extends Error {
  constructor(message) {
    super(message);
    this.name = "UsageError";
  }
}

export function parsePackageArgs(argv) {
  try {
    const { values } = parseArgs({
      args: argv,
      options: {
        out: { type: "string" },
        "skip-build": { type: "boolean" },
        "keep-work": { type: "boolean" },
        help: { type: "boolean", short: "h" },
      },
      allowPositionals: false,
      strict: true,
    });
    if (values.help) {
      return { help: true, outDir: null, skipBuild: false, keepWork: false };
    }
    return {
      help: false,
      outDir: values.out ? path.resolve(values.out) : path.join(REPO_ROOT, "dist", "windows"),
      skipBuild: Boolean(values["skip-build"]),
      keepWork: Boolean(values["keep-work"]),
    };
  } catch (error) {
    if (error instanceof UsageError) throw error;
    throw new UsageError(error instanceof Error ? error.message : String(error));
  }
}

export function artifactFileName(version) {
  return `domain-dashboard-${version}-win-x64-setup.exe`;
}

export function appPackageJson(version) {
  return {
    name: "domain-dashboard",
    productName: PRODUCT_NAME,
    version,
    description: "本地单用户域名控制台",
    author: "domain-dashboard",
    license: "MIT",
    private: true,
    type: "commonjs",
    main: "dist/main.js",
  };
}

export function builderConfig({ stageRoot, outputDir, electronDist }) {
  return {
    appId: "com.domaindashboard.desktop",
    productName: PRODUCT_NAME,
    directories: {
      output: outputDir,
      buildResources: path.join(stageRoot, "build"),
    },
    files: ["package.json", "dist/**/*"],
    // electron-builder 复制 extraResources 时默认排除 node_modules；
    // 服务端载荷的依赖必须单独映射到 server/node_modules，不能合并回 server 条目。
    extraResources: [
      {
        from: path.join(stageRoot, "server"),
        to: "server",
      },
      {
        from: path.join(stageRoot, "server", "node_modules"),
        to: "server/node_modules",
      },
    ],
    asar: true,
    electronVersion: ELECTRON_VERSION,
    electronDist,
    electronFuses: {
      runAsNode: false,
      enableNodeOptionsEnvironmentVariable: false,
      enableNodeCliInspectArguments: false,
    },
    win: {
      target: [{ target: "nsis", arch: ["x64"] }],
      executableName: APP_EXECUTABLE_NAME,
      requestedExecutionLevel: "asInvoker",
      icon: path.join(stageRoot, "build", "icon.ico"),
    },
    nsis: {
      oneClick: true,
      perMachine: false,
      createDesktopShortcut: true,
      createStartMenuShortcut: true,
      runAfterFinish: true,
      deleteAppDataOnUninstall: false,
      artifactName: `domain-dashboard-\${version}-win-x64-setup.\${ext}`,
    },
  };
}

function walkFiles(dir, prefix = "") {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const relativePath = prefix ? path.join(prefix, entry.name) : entry.name;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(fullPath, relativePath));
    } else {
      results.push(relativePath);
    }
  }
  return results;
}

export function validateElectronPayload(stageRoot) {
  const appRoot = path.join(stageRoot, "app");
  const serverRoot = path.join(stageRoot, "server");
  const requiredApp = [
    "package.json",
    "dist/main.js",
    "dist/preload.cjs",
    "dist/error.html",
    "dist/icon.ico",
  ];
  const requiredServer = [
    "apps/server/dist/index.js",
    "apps/server/drizzle",
    "apps/server/package.json",
    "apps/web/dist/index.html",
    "node_modules/better-sqlite3/prebuilds/win32-x64.node",
    "node_modules/@domain-dashboard/shared/dist/index.js",
    "scripts/ops.mjs",
    "server-entry.cjs",
    "LICENSE",
  ];
  for (const relativePath of requiredApp) {
    if (!fs.existsSync(path.join(appRoot, relativePath))) {
      throw new Error(`桌面应用缺少必要文件: app/${relativePath}`);
    }
  }
  for (const relativePath of requiredServer) {
    if (!fs.existsSync(path.join(serverRoot, relativePath))) {
      throw new Error(`服务端载荷缺少必要文件: server/${relativePath}`);
    }
  }
  const drizzleDir = path.join(serverRoot, "apps/server/drizzle");
  if (!fs.readdirSync(drizzleDir).some((name) => name.endsWith(".sql"))) {
    throw new Error("服务端载荷缺少数据库迁移文件");
  }
  if (!fs.existsSync(path.join(stageRoot, "build", "icon.ico"))) {
    throw new Error("载荷缺少安装包图标: build/icon.ico");
  }
  assertNoForbiddenPayloadFiles(serverRoot);
  assertNoForbiddenPayloadFiles(appRoot);
  for (const root of [appRoot, serverRoot]) {
    for (const relativePath of walkFiles(root)) {
      if (path.basename(relativePath).toLowerCase() === "node.exe") {
        throw new Error(`Electron 载荷不应包含独立 Node 运行时: ${relativePath}`);
      }
    }
  }
}

function preflight() {
  if (process.platform !== "win32" || process.arch !== "x64") {
    throw new Error("首版仅支持在 Windows x64 上构建 Electron 桌面应用");
  }
  if (!isSupportedNodeVersion(process.versions.node)) {
    throw new Error(`需要 Node.js 24.x，当前为 v${process.versions.node}`);
  }
  const pnpm = getPnpmVersion();
  if (!pnpm.ok) {
    throw new Error("缺少可用的 pnpm；需要 pnpm 12.x，可执行 npm i -g pnpm@12");
  }
  if (!isSupportedPnpmVersion(pnpm.version)) {
    throw new Error(`需要 pnpm 12.x，当前为 ${pnpm.version || "未知版本"}`);
  }
  if (!fs.existsSync(ELECTRON_EXE)) {
    throw new Error(
      `缺少 Electron 运行时：${ELECTRON_EXE}。先执行 pnpm install；若 Electron 二进制未下载，执行 node apps/desktop/node_modules/electron/install.js（国内网络可同时设置 ELECTRON_MIRROR 与 ELECTRON_CUSTOM_DIR，见 docs/runbook.md）。`,
    );
  }
  if (!fs.existsSync(ELECTRON_BUILDER_CLI)) {
    throw new Error(`缺少 electron-builder CLI：${ELECTRON_BUILDER_CLI}。先执行 pnpm install`);
  }
  const electronPackage = JSON.parse(
    fs.readFileSync(path.join(ELECTRON_PACKAGE_DIR, "package.json"), "utf8"),
  );
  if (electronPackage.version !== ELECTRON_VERSION) {
    throw new Error(
      `Electron 版本不一致：期望 ${ELECTRON_VERSION}，实际 ${electronPackage.version}；同步更新 package.json、package-electron.mjs 与设计文档`,
    );
  }
}

function getPnpmVersion() {
  const result = spawnSync(process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", "pnpm --version"], {
    cwd: REPO_ROOT,
    env: process.env,
    encoding: "utf8",
    windowsHide: true,
    windowsVerbatimArguments: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.error || result.status !== 0) {
    return { ok: false, version: null };
  }
  return { ok: true, version: (result.stdout ?? "").trim() };
}

function quoteCmdArg(value) {
  if (/^[A-Za-z0-9_./:=@+-]+$/.test(value)) return value;
  return `"${String(value).replaceAll('"', '\\"')}"`;
}

function runCmd(commandLine, { label }) {
  const result = spawnSync(process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", commandLine], {
    cwd: REPO_ROOT,
    env: process.env,
    stdio: "inherit",
    windowsHide: true,
    windowsVerbatimArguments: true,
  });
  if (result.error) {
    throw new Error(`${label} 启动失败: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(`${label} 失败，退出码 ${result.status ?? "unknown"}`);
  }
}

function runPnpmInherited(args, label) {
  runCmd(["pnpm", ...args].map(quoteCmdArg).join(" "), { label });
}

function readProjectVersion() {
  const packageJson = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "package.json"), "utf8"));
  if (typeof packageJson.version !== "string" || packageJson.version.trim() === "") {
    throw new Error("无法从根 package.json 读取版本号");
  }
  return packageJson.version;
}

function assertBuildOutputs() {
  const required = [
    "apps/server/dist/index.js",
    "apps/server/package.json",
    "apps/server/drizzle",
    "apps/web/dist/index.html",
    "scripts/ops.mjs",
    "apps/desktop/dist/main.js",
    "apps/desktop/dist/preload.cjs",
    "apps/desktop/dist/server-entry.cjs",
    "apps/desktop/dist/error.html",
    "apps/desktop/dist/icon.ico",
  ];
  for (const relativePath of required) {
    if (!fs.existsSync(path.join(REPO_ROOT, relativePath))) {
      throw new Error(`缺少构建产物或源文件: ${relativePath}（先执行 pnpm build）`);
    }
  }
  const drizzleDir = path.join(REPO_ROOT, "apps/server/drizzle");
  if (!fs.readdirSync(drizzleDir).some((name) => name.endsWith(".sql"))) {
    throw new Error("apps/server/drizzle 中没有 SQL 迁移文件");
  }
}

function buildProject(skipBuild) {
  if (skipBuild) {
    process.stderr.write("package-electron: 跳过 pnpm install / pnpm build（使用现有构建产物）\n");
    return;
  }
  process.stderr.write("package-electron: 安装依赖（pnpm install --frozen-lockfile）\n");
  runPnpmInherited(["install", "--frozen-lockfile"], "pnpm install");
  process.stderr.write("package-electron: 构建项目（pnpm build）\n");
  runPnpmInherited(["build"], "pnpm build");
}

function deployProductionDependencies(workRoot) {
  const deployDir = path.join(workRoot, "deploy");
  process.stderr.write("package-electron: 收集服务端生产依赖（pnpm deploy --prod）\n");
  runPnpmInherited(
    [
      "--config.node-linker=hoisted",
      "deploy",
      "--filter",
      "@domain-dashboard/server",
      "--prod",
      "--frozen-lockfile",
      deployDir,
    ],
    "pnpm deploy",
  );
  const nodeModulesDir = path.join(deployDir, "node_modules");
  if (!fs.existsSync(nodeModulesDir)) {
    throw new Error("pnpm deploy 未生成 node_modules");
  }
  return nodeModulesDir;
}

function copyServerPayload(stageRoot, nodeModulesDir) {
  const serverRoot = path.join(stageRoot, "server");
  fs.mkdirSync(path.join(serverRoot, "apps", "server"), { recursive: true });
  fs.mkdirSync(path.join(serverRoot, "apps", "web"), { recursive: true });
  fs.mkdirSync(path.join(serverRoot, "scripts"), { recursive: true });

  fs.cpSync(path.join(REPO_ROOT, "apps/server/dist"), path.join(serverRoot, "apps/server/dist"), {
    recursive: true,
  });
  fs.cpSync(
    path.join(REPO_ROOT, "apps/server/drizzle"),
    path.join(serverRoot, "apps/server/drizzle"),
    { recursive: true },
  );
  fs.copyFileSync(
    path.join(REPO_ROOT, "apps/server/package.json"),
    path.join(serverRoot, "apps/server/package.json"),
  );
  fs.cpSync(path.join(REPO_ROOT, "apps/web/dist"), path.join(serverRoot, "apps/web/dist"), {
    recursive: true,
  });
  fs.cpSync(nodeModulesDir, path.join(serverRoot, "node_modules"), { recursive: true });
  fs.copyFileSync(
    path.join(REPO_ROOT, "scripts/ops.mjs"),
    path.join(serverRoot, "scripts/ops.mjs"),
  );
  fs.copyFileSync(path.join(REPO_ROOT, "LICENSE"), path.join(serverRoot, "LICENSE"));
  fs.copyFileSync(
    path.join(DESKTOP_DIST_DIR, "server-entry.cjs"),
    path.join(serverRoot, "server-entry.cjs"),
  );

  const betterSqliteDir = path.join(serverRoot, "node_modules", "better-sqlite3");
  const prebuildsDir = path.join(betterSqliteDir, "prebuilds");
  if (!fs.existsSync(path.join(prebuildsDir, "win32-x64.node"))) {
    throw new Error("生产依赖中缺少 better-sqlite3 的 win32-x64 预编译绑定");
  }
  for (const name of fs.readdirSync(prebuildsDir)) {
    if (name !== "win32-x64.node") {
      fs.rmSync(path.join(prebuildsDir, name), { force: true });
    }
  }
  for (const name of ["deps", "src", "binding.gyp"]) {
    fs.rmSync(path.join(betterSqliteDir, name), { recursive: true, force: true });
  }
}

function stageDesktopApp(stageRoot, version) {
  const appRoot = path.join(stageRoot, "app");
  fs.mkdirSync(path.join(appRoot, "dist"), { recursive: true });
  fs.cpSync(DESKTOP_DIST_DIR, path.join(appRoot, "dist"), { recursive: true });
  fs.writeFileSync(
    path.join(appRoot, "package.json"),
    `${JSON.stringify(appPackageJson(version), null, 2)}\n`,
    "utf8",
  );
  fs.mkdirSync(path.join(stageRoot, "build"), { recursive: true });
  fs.copyFileSync(
    path.join(DESKTOP_DIST_DIR, "icon.ico"),
    path.join(stageRoot, "build", "icon.ico"),
  );
}

function replaceFile(sourcePath, destPath) {
  const tempDest = `${destPath}.tmp-${process.pid}-${Date.now()}`;
  try {
    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    fs.copyFileSync(sourcePath, tempDest);
    fs.rmSync(destPath, { force: true });
    fs.renameSync(tempDest, destPath);
  } finally {
    fs.rmSync(tempDest, { force: true });
  }
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address !== "object") {
        server.close();
        reject(new Error("无法获取可用端口"));
        return;
      }
      const port = address.port;
      server.close(() => resolve(port));
    });
  });
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function waitForExit(child, timeoutMs) {
  if (child.exitCode !== null || child.signalCode !== null) {
    return Promise.resolve({ exited: true, code: child.exitCode });
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = (exited, code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.removeListener("exit", onExit);
      resolve({ exited, code: code ?? null });
    };
    const onExit = (code) => finish(true, code);
    const timer = setTimeout(() => finish(false, null), timeoutMs);
    child.once("exit", onExit);
  });
}

export function assertFreshDataHasNoMock(dbPath) {
  if (!fs.existsSync(dbPath)) {
    throw new Error(`数据库不存在: ${dbPath}`);
  }
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const accountCount = Number(
      db.prepare("SELECT COUNT(*) AS count FROM provider_accounts").get().count,
    );
    const mockAccountCount = Number(
      db.prepare("SELECT COUNT(*) AS count FROM provider_accounts WHERE kind = 'mock'").get().count,
    );
    const domainCount = Number(db.prepare("SELECT COUNT(*) AS count FROM domains").get().count);
    const seedMarker = db
      .prepare("SELECT value FROM settings WHERE key = 'mock.seed_version'")
      .get();
    if (accountCount !== 0 || mockAccountCount !== 0 || domainCount !== 0 || seedMarker) {
      throw new Error(
        `全新数据目录不应自动产生 Mock 或种子数据（账号 ${accountCount}，Mock 账号 ${mockAccountCount}，域名 ${domainCount}，种子标记 ${seedMarker ? "存在" : "无"}）`,
      );
    }
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("全新数据目录不应")) throw error;
    throw new Error(
      `检查全新数据目录 Mock 数据失败: ${error instanceof Error ? error.message : String(error)}`,
    );
  } finally {
    db.close();
  }
}

async function fetchHealth(port, timeoutMs = 1500) {
  const response = await fetch(`http://127.0.0.1:${port}/api/v1/health`, {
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
  return {
    ok:
      response.ok &&
      Boolean(
        body &&
          body.service === "domain-dashboard" &&
          body.status === "ok" &&
          body.database === "ok",
      ),
    status: response.status,
    body,
  };
}

async function runServerPayloadSmoke(stageRoot, workRoot) {
  const serverRoot = path.join(stageRoot, "server");
  const port = await getFreePort();
  const dataDir = path.join(workRoot, "smoke-server-data");
  const env = {
    ...process.env,
    ELECTRON_RUN_AS_NODE: "1",
    HOST: "127.0.0.1",
    PORT: String(port),
    DD_DATA_DIR: dataDir,
    DD_ACCOUNTS_DIR: path.join(dataDir, "accounts"),
    DD_AUTH_MODE: "off",
    DD_APP_SHELL: "electron",
    DD_LIFECYCLE_CONTROL: "off",
    LOG_LEVEL: "warn",
  };
  delete env.DD_DB_PATH;
  delete env.DD_LAN_ACCESS;
  const child = spawn(ELECTRON_EXE, [path.join(serverRoot, "apps", "server", "dist", "index.js")], {
    cwd: serverRoot,
    env,
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  let output = "";
  child.stdout.on("data", (chunk) => {
    if (output.length < 4000) output += chunk.toString("utf8");
  });
  child.stderr.on("data", (chunk) => {
    if (output.length < 4000) output += chunk.toString("utf8");
  });
  let exitedCode = null;
  child.once("exit", (code) => {
    exitedCode = code ?? -1;
  });
  try {
    let healthy = false;
    for (let attempt = 0; attempt < 80; attempt += 1) {
      if (exitedCode !== null) break;
      await delay(250);
      try {
        const health = await fetchHealth(port, 1000);
        if (health.ok) {
          healthy = true;
          break;
        }
      } catch {
        // Server is still starting.
      }
    }
    if (!healthy) {
      throw new Error(
        `服务端载荷冒烟失败（退出码 ${exitedCode ?? "超时"}）: ${output.slice(-1000)}`,
      );
    }
    const home = await fetch(`http://127.0.0.1:${port}/`, {
      signal: AbortSignal.timeout(3000),
    });
    if (!home.ok) {
      throw new Error(`服务端载荷首页返回 HTTP ${home.status}`);
    }
    if (
      !fs.existsSync(path.join(dataDir, "domain-dashboard.sqlite")) ||
      !fs.existsSync(path.join(dataDir, "master.key"))
    ) {
      throw new Error("服务端载荷启动后未创建预期的数据库或 master.key");
    }
    assertFreshDataHasNoMock(path.join(dataDir, "domain-dashboard.sqlite"));
    process.stderr.write("package-electron: 服务端载荷冒烟测试通过（全新数据目录无 Mock 种子）\n");
  } finally {
    if (exitedCode === null) {
      child.kill();
      await waitForExit(child, 3000);
    }
  }
}

async function runAppSmoke(unpackedDir, workRoot) {
  const exePath = path.join(unpackedDir, `${APP_EXECUTABLE_NAME}.exe`);
  if (!fs.existsSync(exePath)) {
    const candidates = fs.existsSync(unpackedDir)
      ? fs.readdirSync(unpackedDir).filter((name) => name.toLowerCase().endsWith(".exe"))
      : [];
    throw new Error(
      `解包应用缺少可执行文件: ${exePath}（目录内 exe: ${candidates.join(", ") || "无"}）`,
    );
  }
  const localAppData = path.join(workRoot, "smoke-localappdata");
  const appData = path.join(workRoot, "smoke-appdata");
  fs.mkdirSync(localAppData, { recursive: true });
  fs.mkdirSync(appData, { recursive: true });
  const profileRoot = path.join(localAppData, "domain-dashboard");
  const port = await getFreePort();
  const env = {
    ...process.env,
    LOCALAPPDATA: localAppData,
    APPDATA: appData,
    HOST: "127.0.0.1",
    PORT: String(port),
    DD_PORT_AUTO: "0",
    DD_AUTH_MODE: "off",
    DD_LIFECYCLE_CONTROL: "off",
    DD_ACCOUNTS_DIR: path.join(profileRoot, "accounts"),
    LOG_LEVEL: "warn",
  };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.DD_DB_PATH;
  delete env.DD_LAN_ACCESS;

  // Windows 上关闭窗口的冒烟依赖 CloseMainWindow() 命中可见主窗口；
  // windowsHide: true 会让窗口没有可命中的句柄，导致退出验证卡住。
  const appProcess = spawn(exePath, [], {
    cwd: unpackedDir,
    env,
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: false,
  });
  let appOutput = "";
  appProcess.stdout.on("data", (chunk) => {
    if (appOutput.length < 4000) appOutput += chunk.toString("utf8");
  });
  appProcess.stderr.on("data", (chunk) => {
    if (appOutput.length < 4000) appOutput += chunk.toString("utf8");
  });
  let appExited = false;
  let appExitCode = null;
  appProcess.once("exit", (code) => {
    appExited = true;
    appExitCode = code;
  });
  let servicePid = null;
  try {
    let healthy = false;
    for (let attempt = 0; attempt < 120; attempt += 1) {
      if (appExited) break;
      await delay(250);
      try {
        const health = await fetchHealth(port, 1000);
        if (health.ok) {
          healthy = true;
          break;
        }
      } catch {
        // App and utility process are still starting.
      }
    }
    if (!healthy) {
      const logsDir = path.join(profileRoot, "logs");
      const desktopLog = fs.existsSync(path.join(logsDir, "desktop.log"))
        ? fs.readFileSync(path.join(logsDir, "desktop.log"), "utf8").slice(-1200)
        : "";
      throw new Error(
        `解包应用冒烟失败（退出码 ${String(appExitCode ?? "超时")}）: ${appOutput.slice(-800)} ${desktopLog}`,
      );
    }
    const home = await fetch(`http://127.0.0.1:${port}/`, {
      signal: AbortSignal.timeout(3000),
    });
    if (!home.ok) {
      throw new Error(`解包应用首页返回 HTTP ${home.status}`);
    }
    const runtimeRecordPath = path.join(profileRoot, "data", "runtime-port.json");
    let runtimeRecord = null;
    for (let attempt = 0; attempt < 20; attempt += 1) {
      if (fs.existsSync(runtimeRecordPath)) {
        try {
          runtimeRecord = JSON.parse(fs.readFileSync(runtimeRecordPath, "utf8"));
          break;
        } catch {
          runtimeRecord = null;
        }
      }
      await delay(100);
    }
    if (!runtimeRecord || runtimeRecord.port !== port) {
      throw new Error(`解包应用未写出预期运行记录: ${JSON.stringify(runtimeRecord)}`);
    }
    servicePid = runtimeRecord.pid;
    for (const relativePath of [
      "data/domain-dashboard.sqlite",
      "data/master.key",
      "logs/desktop.log",
    ]) {
      if (!fs.existsSync(path.join(profileRoot, relativePath))) {
        throw new Error(`解包应用启动后缺少文件: ${relativePath}`);
      }
    }
    assertFreshDataHasNoMock(path.join(profileRoot, "data", "domain-dashboard.sqlite"));

    const second = spawn(exePath, [], {
      cwd: unpackedDir,
      env,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: false,
    });
    const secondExit = await waitForExit(second, 15000);
    if (!secondExit.exited) {
      second.kill();
      throw new Error("第二个桌面应用实例未在预期时间内退出");
    }
    if (secondExit.code !== 0) {
      throw new Error(`第二个桌面应用实例退出码异常: ${String(secondExit.code)}`);
    }
    const recordAfterSecond = JSON.parse(fs.readFileSync(runtimeRecordPath, "utf8"));
    if (recordAfterSecond.pid !== servicePid) {
      throw new Error("第二个桌面应用实例改变了运行中的服务进程");
    }

    await delay(500);
    const closeResult = spawnSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        `$p = Get-Process -Id ${appProcess.pid} -ErrorAction SilentlyContinue; if ($p) { [void]$p.CloseMainWindow() }`,
      ],
      { encoding: "utf8", windowsHide: true },
    );
    if (closeResult.error) {
      throw new Error(`请求关闭桌面窗口失败: ${closeResult.error.message}`);
    }
    const closeExit = await waitForExit(appProcess, 20000);
    if (!closeExit.exited) {
      throw new Error("桌面应用未在窗口关闭后退出");
    }
    if (closeExit.code !== 0) {
      throw new Error(`桌面应用退出码异常: ${String(closeExit.code)}`);
    }
    await delay(200);
    if (fs.existsSync(runtimeRecordPath)) {
      throw new Error("桌面应用退出后仍残留 runtime-port.json");
    }
    if (fs.existsSync(path.join(profileRoot, "data", "server.lock"))) {
      throw new Error("桌面应用退出后仍残留 server.lock");
    }
    let serviceAlive = false;
    if (Number.isInteger(servicePid) && servicePid > 0) {
      try {
        process.kill(servicePid, 0);
        serviceAlive = true;
      } catch {
        serviceAlive = false;
      }
    }
    if (serviceAlive) {
      throw new Error(`桌面应用退出后服务子进程仍在运行（PID ${servicePid}）`);
    }
    process.stderr.write(
      "package-electron: 解包应用冒烟测试通过（健康、无 Mock 种子、单实例与关闭清理）\n",
    );
  } finally {
    if (!appExited) {
      appProcess.kill();
      await waitForExit(appProcess, 3000);
    }
    if (Number.isInteger(servicePid) && servicePid > 0) {
      try {
        process.kill(servicePid, 0);
        process.kill(servicePid);
      } catch {
        // Service already stopped.
      }
    }
  }
}

function findInstallerArtifact(outputDir, expectedName) {
  const expectedPath = path.join(outputDir, expectedName);
  if (fs.existsSync(expectedPath)) return expectedPath;
  const candidates = fs.existsSync(outputDir)
    ? fs.readdirSync(outputDir).filter((name) => name.toLowerCase().endsWith(".exe"))
    : [];
  throw new Error(
    `electron-builder 未生成预期安装器 ${expectedName}；输出目录内 exe: ${candidates.join(", ") || "无"}`,
  );
}

async function packageElectron(args) {
  preflight();
  const version = readProjectVersion();
  const installerName = artifactFileName(version);
  process.stderr.write(`package-electron: 开始生成 ${installerName}（输出: ${args.outDir}）\n`);
  buildProject(args.skipBuild);
  assertBuildOutputs();
  const workRoot = fs.mkdtempSync(path.join(os.tmpdir(), "domain-dashboard-electron-"));
  try {
    const stageRoot = path.join(workRoot, "stage");
    fs.mkdirSync(stageRoot, { recursive: true });
    const nodeModulesDir = deployProductionDependencies(workRoot);
    copyServerPayload(stageRoot, nodeModulesDir);
    stageDesktopApp(stageRoot, version);
    validateElectronPayload(stageRoot);
    process.stderr.write("package-electron: 载荷校验通过\n");
    await runServerPayloadSmoke(stageRoot, workRoot);

    const builderOutputDir = path.join(workRoot, "builder-out");
    const configPath = path.join(workRoot, "electron-builder.json");
    fs.writeFileSync(
      configPath,
      `${JSON.stringify(
        builderConfig({
          stageRoot,
          outputDir: builderOutputDir,
          electronDist: ELECTRON_DIST_DIR,
        }),
        null,
        2,
      )}\n`,
      "utf8",
    );
    process.stderr.write("package-electron: 调用 electron-builder 生成 NSIS 安装器\n");
    const builder = spawnSync(
      process.execPath,
      [
        ELECTRON_BUILDER_CLI,
        "--win",
        "nsis",
        "--x64",
        "--projectDir",
        path.join(stageRoot, "app"),
        "--config",
        configPath,
        "--publish",
        "never",
      ],
      {
        cwd: REPO_ROOT,
        env: process.env,
        stdio: "inherit",
        windowsHide: true,
      },
    );
    if (builder.error) {
      throw new Error(`electron-builder 启动失败: ${builder.error.message}`);
    }
    if (builder.status !== 0) {
      throw new Error(`electron-builder 失败，退出码 ${builder.status ?? "unknown"}`);
    }
    const unpackedDir = path.join(builderOutputDir, "win-unpacked");
    await runAppSmoke(unpackedDir, workRoot);
    const builtInstaller = findInstallerArtifact(builderOutputDir, installerName);
    const hash = sha256File(builtInstaller);
    const checksumPath = path.join(workRoot, `${installerName}.sha256`);
    fs.writeFileSync(checksumPath, `${hash}  ${installerName}\n`, "utf8");

    const finalInstaller = path.join(args.outDir, installerName);
    const finalChecksum = path.join(args.outDir, `${installerName}.sha256`);
    replaceFile(builtInstaller, finalInstaller);
    replaceFile(checksumPath, finalChecksum);
    const sizeMb = (fs.statSync(finalInstaller).size / 1024 / 1024).toFixed(1);
    process.stdout.write(
      `Electron Windows 安装器已生成\n  安装器: ${finalInstaller}\n  大小: ${sizeMb} MB\n  SHA-256: ${hash}\n  校验文件: ${finalChecksum}\n`,
    );
  } finally {
    if (args.keepWork) {
      process.stderr.write(`package-electron: 保留临时工作目录 ${workRoot}\n`);
    } else {
      fs.rmSync(workRoot, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
    }
  }
}

export async function main(argv) {
  const args = parsePackageArgs(argv);
  if (args.help) {
    process.stdout.write(HELP);
    return 0;
  }
  await packageElectron(args);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(SCRIPT_PATH)) {
  main(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      const usage = error instanceof UsageError;
      const message = error instanceof Error ? error.message : String(error);
      process.stderr.write(`package-electron: ${message}\n`);
      if (usage) {
        process.stderr.write("运行 node scripts/package-electron.mjs --help 查看用法。\n");
      }
      process.exitCode = usage ? 2 : 1;
    });
}
