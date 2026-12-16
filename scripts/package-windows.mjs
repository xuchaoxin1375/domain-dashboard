// scripts/package-windows.mjs - Build the Windows x64 portable package for domain-dashboard.
// Usage: node scripts/package-windows.mjs --help
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { isSupportedNodeVersion, isSupportedPnpmVersion } from "./ops.mjs";

const SCRIPT_PATH = fileURLToPath(import.meta.url);
const SCRIPT_DIR = path.dirname(SCRIPT_PATH);
export const REPO_ROOT = path.resolve(SCRIPT_DIR, "..");
const NODE_VERSION = "24.21.0";
const NODE_ZIP_NAME = `node-v${NODE_VERSION}-win-x64.zip`;
const NODE_ZIP_URL = `https://nodejs.org/dist/v${NODE_VERSION}/${NODE_ZIP_NAME}`;
const NODE_ZIP_SHA256 = "158f7685b44de51f6c0df1d153526cbcd3e1bc739a8dfc607721cef75de9e541";

export const HELP = `package-windows.mjs - 生成 Windows x64 便携包

用法
  node scripts/package-windows.mjs [选项]
  pnpm package:windows [-- 选项]

选项
  --runtime <bundled|system>  bundled 内置 Node ${NODE_VERSION} win-x64 运行时（默认）；
                              system 不内置运行时，要求目标机器 PATH 中有 Node.js 24.x
  --out <目录>                产物输出目录（默认 dist/windows）
  --node-zip <文件>           使用本地已下载的官方 Node win-x64 zip，仅用于 bundled
  --skip-build                跳过 pnpm install 与 pnpm build，直接使用现有构建产物
  -h, --help                  显示帮助

说明
  - 构建端要求 Windows x64、Node.js 24.x、pnpm 12.x；bundled 模式需要访问
    ${NODE_ZIP_URL}（或通过 --node-zip 提供同版本文件），并校验 SHA-256。
  - 产物为 <out>/domain-dashboard-<version>-win-x64[-system-node].zip 与同名 .sha256。
  - 首版仅生成便携包；Inno Setup 安装包暂未包含。
  - 退出码：0 成功，1 运行失败，2 用法错误。

示例
  pnpm package:windows
  pnpm package:windows -- --runtime system
  node scripts/package-windows.mjs --skip-build --runtime system --out /path/to/release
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
        runtime: { type: "string" },
        out: { type: "string" },
        "node-zip": { type: "string" },
        "skip-build": { type: "boolean" },
        help: { type: "boolean", short: "h" },
      },
      allowPositionals: false,
      strict: true,
    });
    if (values.help) {
      return { help: true, runtime: null, outDir: null, nodeZip: null, skipBuild: false };
    }
    const runtime = values.runtime ?? "bundled";
    if (!["bundled", "system"].includes(runtime)) {
      throw new UsageError(`--runtime 只支持 bundled 或 system，收到: ${runtime}`);
    }
    if (values["node-zip"] && runtime === "system") {
      throw new UsageError("--node-zip 只用于 --runtime bundled");
    }
    return {
      help: false,
      runtime,
      outDir: values.out ? path.resolve(values.out) : path.join(REPO_ROOT, "dist", "windows"),
      nodeZip: values["node-zip"] ? path.resolve(values["node-zip"]) : null,
      skipBuild: Boolean(values["skip-build"]),
    };
  } catch (error) {
    if (error instanceof UsageError) throw error;
    throw new UsageError(error instanceof Error ? error.message : String(error));
  }
}

export function artifactBaseName(version, runtime) {
  const suffix = runtime === "system" ? "-system-node" : "";
  return `domain-dashboard-${version}-win-x64${suffix}`;
}

export function cmdScriptContent(command, runtime) {
  const nodeCommand = runtime === "system" ? "node" : '"%~dp0runtime\\node.exe"';
  const lines = [
    "@echo off",
    "chcp 65001 >nul",
    `${nodeCommand} "%~dp0scripts\\windows-launcher.mjs" ${command}`,
    "if errorlevel 1 pause",
  ];
  return `${lines.join("\r\n")}\r\n`;
}

export function sha256File(filePath) {
  return createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

function quoteCmdArg(value) {
  if (/^[A-Za-z0-9_./:=@+-]+$/.test(value)) return value;
  return `"${String(value).replaceAll('"', '\\"')}"`;
}

function runCmd(commandLine, { label, encoding, stdio = "inherit" }) {
  const comspec = process.env.ComSpec || "cmd.exe";
  const result = spawnSync(comspec, ["/d", "/s", "/c", commandLine], {
    cwd: REPO_ROOT,
    env: process.env,
    encoding: encoding ?? undefined,
    stdio: encoding ? ["ignore", "pipe", "pipe"] : stdio,
    windowsHide: true,
    windowsVerbatimArguments: true,
  });
  if (result.error) {
    throw new Error(`${label} 启动失败: ${result.error.message}`);
  }
  if (result.status !== 0) {
    const detail = encoding ? `: ${(result.stderr || "").trim().slice(0, 500)}` : "";
    throw new Error(`${label} 失败，退出码 ${result.status ?? "unknown"}${detail}`);
  }
  return result.stdout ?? "";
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

function runPnpmInherited(args, label) {
  runCmd(["pnpm", ...args].map(quoteCmdArg).join(" "), { label });
}

function preflight() {
  if (process.platform !== "win32" || process.arch !== "x64") {
    throw new Error("首版仅支持在 Windows x64 上构建 Windows x64 便携包");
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
    "apps/web/dist/index.html",
    "apps/server/drizzle",
    "scripts/ops.mjs",
    "scripts/windows-launcher.mjs",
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
    process.stderr.write("package-windows: 跳过 pnpm install / pnpm build（使用现有构建产物）\n");
    return;
  }
  process.stderr.write("package-windows: 安装依赖（pnpm install --frozen-lockfile）\n");
  runPnpmInherited(["install", "--frozen-lockfile"], "pnpm install");
  process.stderr.write("package-windows: 构建项目（pnpm build）\n");
  runPnpmInherited(["build"], "pnpm build");
}

function deployProductionDependencies(workRoot) {
  const deployDir = path.join(workRoot, "deploy");
  process.stderr.write("package-windows: 收集生产依赖（pnpm deploy --prod）\n");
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

function copyIntoStage(stageRoot, nodeModulesDir, runtime) {
  fs.mkdirSync(path.join(stageRoot, "apps", "server"), { recursive: true });
  fs.mkdirSync(path.join(stageRoot, "apps", "web"), { recursive: true });
  fs.mkdirSync(path.join(stageRoot, "scripts"), { recursive: true });

  fs.cpSync(path.join(REPO_ROOT, "apps/server/dist"), path.join(stageRoot, "apps/server/dist"), {
    recursive: true,
  });
  fs.cpSync(
    path.join(REPO_ROOT, "apps/server/drizzle"),
    path.join(stageRoot, "apps/server/drizzle"),
    {
      recursive: true,
    },
  );
  fs.copyFileSync(
    path.join(REPO_ROOT, "apps/server/package.json"),
    path.join(stageRoot, "apps/server/package.json"),
  );
  fs.cpSync(path.join(REPO_ROOT, "apps/web/dist"), path.join(stageRoot, "apps/web/dist"), {
    recursive: true,
  });
  fs.cpSync(nodeModulesDir, path.join(stageRoot, "node_modules"), { recursive: true });
  fs.copyFileSync(path.join(REPO_ROOT, "scripts/ops.mjs"), path.join(stageRoot, "scripts/ops.mjs"));
  fs.copyFileSync(
    path.join(REPO_ROOT, "scripts/windows-launcher.mjs"),
    path.join(stageRoot, "scripts/windows-launcher.mjs"),
  );
  fs.copyFileSync(path.join(REPO_ROOT, "LICENSE"), path.join(stageRoot, "LICENSE"));
  fs.writeFileSync(path.join(stageRoot, "start.cmd"), cmdScriptContent("start", runtime), "ascii");
  fs.writeFileSync(path.join(stageRoot, "stop.cmd"), cmdScriptContent("stop", runtime), "ascii");

  const betterSqliteDir = path.join(stageRoot, "node_modules", "better-sqlite3");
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

function writePackageReadme(stageRoot, version, runtime) {
  const runtimeLine =
    runtime === "system"
      ? "- 运行环境：需要本机已安装 Node.js 24.x 并已加入 PATH；当前包不内置 Node 运行时。"
      : `- 运行环境：包内已内置 Node.js ${NODE_VERSION}（Windows x64），无需安装 Node.js、pnpm、Git 或 Python。`;
  const lines = [
    `域名控制台（Windows 便携版 v${version}）`,
    "",
    "使用方法",
    "- 完整解压本文件夹到任意可写目录，不要在压缩包预览窗口里直接运行。",
    "- 双击 start.cmd：后台启动服务并自动打开默认浏览器；服务已运行时只打开浏览器。",
    "- 双击 stop.cmd：停止后台服务。",
    "- 默认访问地址：http://127.0.0.1:8765/；如果 8765 被其他程序占用，会自动尝试后续端口（最多 20 个），",
    "  并自动打开实际地址；启动窗口与日志会显示实际地址。可在可选配置中设置 DD_PORT_AUTO=0 禁用自动退避。",
    "",
    "运行环境",
    runtimeLine,
    "",
    "数据与日志",
    "- 数据目录：%LOCALAPPDATA%\\domain-dashboard\\data",
    "- 日志目录：%LOCALAPPDATA%\\domain-dashboard\\logs",
    "- 可选配置：%LOCALAPPDATA%\\domain-dashboard\\.env（不存在时使用默认的仅本机访问、免密模式）。",
    "- 备份前先运行 stop.cmd，然后复制整个 data 目录；不要遗漏 master.key。",
    "",
    "从源码部署迁移",
    "- 停止旧服务与旧实例，把旧的整个 data 目录复制到 %LOCALAPPDATA%\\domain-dashboard\\data。",
    "- 不要只复制数据库而丢弃 master.key，否则已保存的注册商凭据无法解密。",
    "",
    "局域网访问（可选）",
    "- 默认只监听 127.0.0.1。启用局域网需在可选配置中设置 DD_LAN_ACCESS=1 并保持密码认证，",
    "  然后在服务器本机访问 http://127.0.0.1:8765/（若退避到实际端口则使用实际端口）完成首次设密，",
    "  并手动放行本地子网的实际监听端口。",
    "- 不要在公网暴露 HTTP 服务；密码与会话在局域网中不加密。",
    "",
    "升级与卸载",
    "- 关闭服务后解压/覆盖新的应用目录即可保留用户数据目录；升级前建议先备份 data。",
    "- 卸载时先运行 stop.cmd，再删除应用文件夹；%LOCALAPPDATA%\\domain-dashboard 中的数据默认保留，",
    "  如需彻底清理请手动删除该目录。",
    "",
  ];
  fs.writeFileSync(path.join(stageRoot, "README.txt"), `\uFEFF${lines.join("\r\n")}`, "utf8");
}

async function ensureNodeZip(providedZip) {
  if (providedZip) {
    if (!fs.existsSync(providedZip)) {
      throw new Error(`--node-zip 文件不存在: ${providedZip}`);
    }
    const actual = sha256File(providedZip);
    if (actual !== NODE_ZIP_SHA256) {
      throw new Error(`Node 运行时 SHA-256 不匹配: 期望 ${NODE_ZIP_SHA256}，实际 ${actual}`);
    }
    return providedZip;
  }
  const cacheDir = path.join(os.tmpdir(), "domain-dashboard-node-cache");
  const cachedZip = path.join(cacheDir, NODE_ZIP_NAME);
  if (fs.existsSync(cachedZip) && sha256File(cachedZip) === NODE_ZIP_SHA256) {
    process.stderr.write("package-windows: 复用缓存的 Node 运行时压缩包\n");
    return cachedZip;
  }
  fs.mkdirSync(cacheDir, { recursive: true });
  const tempZip = path.join(cacheDir, `${NODE_ZIP_NAME}.download-${process.pid}-${Date.now()}`);
  process.stderr.write(`package-windows: 下载 Node 运行时 ${NODE_VERSION}（win-x64）...\n`);
  try {
    let response;
    try {
      response = await fetch(NODE_ZIP_URL, { signal: AbortSignal.timeout(300000) });
    } catch (error) {
      throw new Error(
        `下载 Node 运行时失败: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    if (!response.ok) {
      throw new Error(`下载 Node 运行时失败: HTTP ${response.status} ${NODE_ZIP_URL}`);
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    fs.writeFileSync(tempZip, buffer);
    const actual = sha256File(tempZip);
    if (actual !== NODE_ZIP_SHA256) {
      throw new Error(`Node 运行时 SHA-256 不匹配: 期望 ${NODE_ZIP_SHA256}，实际 ${actual}`);
    }
    fs.rmSync(cachedZip, { force: true });
    fs.renameSync(tempZip, cachedZip);
    process.stderr.write(
      `package-windows: Node 运行时下载完成（${(buffer.length / 1024 / 1024).toFixed(1)} MB，SHA-256 已校验）\n`,
    );
    return cachedZip;
  } finally {
    fs.rmSync(tempZip, { force: true });
  }
}

function resolveTarExe() {
  const systemTar = process.env.SystemRoot
    ? path.join(process.env.SystemRoot, "System32", "tar.exe")
    : null;
  if (systemTar && fs.existsSync(systemTar)) return systemTar;
  return "tar.exe";
}

function extractZip(zipPath, destDir, label) {
  fs.mkdirSync(destDir, { recursive: true });
  const result = spawnSync(resolveTarExe(), ["-xf", zipPath, "-C", destDir], {
    encoding: "utf8",
    windowsHide: true,
  });
  if (result.error) {
    throw new Error(`${label} 失败: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(`${label} 失败: ${(result.stderr || "").trim().slice(0, 500)}`);
  }
}

function addBundledRuntime(workRoot, stageRoot, nodeZipPath) {
  const extractDir = path.join(workRoot, "node-runtime");
  process.stderr.write("package-windows: 解压内置 Node 运行时\n");
  extractZip(nodeZipPath, extractDir, "解压 Node 运行时");
  const rootEntry = fs
    .readdirSync(extractDir, { withFileTypes: true })
    .find((entry) => entry.isDirectory() && /^node-v.*-win-x64$/.test(entry.name));
  if (!rootEntry) {
    throw new Error("Node 运行时压缩包结构与预期不符，未找到 node-v*-win-x64 目录");
  }
  const sourceDir = path.join(extractDir, rootEntry.name);
  const sourceNode = path.join(sourceDir, "node.exe");
  const sourceLicense = path.join(sourceDir, "LICENSE");
  if (!fs.existsSync(sourceNode) || !fs.existsSync(sourceLicense)) {
    throw new Error("Node 运行时压缩包缺少 node.exe 或 LICENSE");
  }
  const runtimeDir = path.join(stageRoot, "runtime");
  fs.mkdirSync(runtimeDir, { recursive: true });
  fs.copyFileSync(sourceNode, path.join(runtimeDir, "node.exe"));
  fs.copyFileSync(sourceLicense, path.join(runtimeDir, "LICENSE"));
  const runtimeNode = path.join(runtimeDir, "node.exe");
  const versionResult = spawnSync(runtimeNode, ["--version"], {
    encoding: "utf8",
    windowsHide: true,
  });
  if (versionResult.status !== 0 || (versionResult.stdout ?? "").trim() !== `v${NODE_VERSION}`) {
    throw new Error(
      `内置 Node 运行时版本校验失败: 期望 v${NODE_VERSION}，实际 ${JSON.stringify(
        (versionResult.stdout ?? "").trim(),
      )}`,
    );
  }
}

function walkFiles(dir, relativePrefix = "") {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const relativePath = relativePrefix ? path.join(relativePrefix, entry.name) : entry.name;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(fullPath, relativePath));
    } else {
      results.push(relativePath);
    }
  }
  return results;
}

export function assertNoForbiddenPayloadFiles(rootPath) {
  const forbiddenNames = new Set([".env", "master.key", "session-secret"]);
  const forbiddenSuffixes = [
    ".sqlite",
    ".sqlite-wal",
    ".sqlite-shm",
    ".sqlite-journal",
    ".sqlite3",
    ".sqlite3-wal",
    ".sqlite3-shm",
    ".log",
  ];
  for (const relativePath of walkFiles(rootPath)) {
    const name = path.basename(relativePath);
    if (forbiddenNames.has(name) || forbiddenSuffixes.some((suffix) => name.endsWith(suffix))) {
      throw new Error(`载荷包含禁止文件: ${relativePath}`);
    }
  }
  for (const forbiddenDir of [".env", "data", "logs"]) {
    if (fs.existsSync(path.join(rootPath, forbiddenDir))) {
      throw new Error(`载荷根目录包含禁止目录或文件: ${forbiddenDir}`);
    }
  }
}

export function validatePayload(stageRoot, runtime = "bundled") {
  const required = [
    "apps/server/dist/index.js",
    "apps/server/drizzle",
    "apps/server/package.json",
    "apps/web/dist/index.html",
    "node_modules/better-sqlite3/prebuilds/win32-x64.node",
    "node_modules/@domain-dashboard/shared/dist/index.js",
    "scripts/ops.mjs",
    "scripts/windows-launcher.mjs",
    "start.cmd",
    "stop.cmd",
    "README.txt",
    "LICENSE",
  ];
  if (runtime === "bundled") {
    required.push("runtime/node.exe", "runtime/LICENSE");
  }
  for (const relativePath of required) {
    if (!fs.existsSync(path.join(stageRoot, relativePath))) {
      throw new Error(`载荷缺少必要文件: ${relativePath}`);
    }
  }
  const drizzleDir = path.join(stageRoot, "apps/server/drizzle");
  if (!fs.readdirSync(drizzleDir).some((name) => name.endsWith(".sql"))) {
    throw new Error("载荷缺少数据库迁移文件");
  }
  assertNoForbiddenPayloadFiles(stageRoot);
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

async function smokeTestPayload(stageRoot, runtime, workRoot) {
  const nodeExe =
    runtime === "bundled" ? path.join(stageRoot, "runtime", "node.exe") : process.execPath;
  const port = await getFreePort();
  const dataDir = path.join(workRoot, "smoke-data");
  const env = {
    ...process.env,
    HOST: "127.0.0.1",
    PORT: String(port),
    DD_DATA_DIR: dataDir,
    DD_AUTH_MODE: "off",
    LOG_LEVEL: "warn",
  };
  delete env.DD_DB_PATH;
  delete env.DD_LAN_ACCESS;
  const child = spawn(nodeExe, [path.join(stageRoot, "apps/server/dist/index.js")], {
    cwd: stageRoot,
    env,
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  let output = "";
  let exitCode = null;
  child.stdout.on("data", (chunk) => {
    if (output.length < 4000) output += chunk.toString("utf8");
  });
  child.stderr.on("data", (chunk) => {
    if (output.length < 4000) output += chunk.toString("utf8");
  });
  child.once("exit", (code) => {
    exitCode = code ?? -1;
  });
  try {
    let healthy = false;
    for (let attempt = 0; attempt < 80; attempt += 1) {
      if (exitCode !== null) break;
      await delay(250);
      try {
        const response = await fetch(`http://127.0.0.1:${port}/api/v1/health`, {
          signal: AbortSignal.timeout(1000),
        });
        if (response.ok) {
          const body = await response.json();
          if (
            body?.service === "domain-dashboard" &&
            body?.status === "ok" &&
            body?.database === "ok"
          ) {
            healthy = true;
            break;
          }
        }
      } catch {
        // Server is still starting.
      }
    }
    if (!healthy) {
      throw new Error(`载荷冒烟启动失败（退出码 ${exitCode ?? "超时"}）: ${output.slice(-1000)}`);
    }
    const home = await fetch(`http://127.0.0.1:${port}/`, {
      signal: AbortSignal.timeout(3000),
    });
    if (!home.ok) {
      throw new Error(`载荷首页返回 HTTP ${home.status}`);
    }
    if (
      !fs.existsSync(path.join(dataDir, "domain-dashboard.sqlite")) ||
      !fs.existsSync(path.join(dataDir, "master.key"))
    ) {
      throw new Error("载荷启动后未创建预期的数据库或 master.key");
    }
    process.stderr.write("package-windows: 载荷冒烟测试通过（健康接口与首页均正常）\n");
  } finally {
    if (exitCode === null) {
      try {
        child.kill();
      } catch {
        // Ignore races if the child already exited.
      }
      await delay(500);
    }
  }
}

function createZip(zipPath, parentDir, folderName) {
  fs.rmSync(zipPath, { force: true });
  const result = spawnSync(
    resolveTarExe(),
    ["-a", "-c", "-f", zipPath, "-C", parentDir, folderName],
    { encoding: "utf8", windowsHide: true },
  );
  if (result.error) {
    throw new Error(`创建 zip 失败: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(`创建 zip 失败: ${(result.stderr || "").trim().slice(0, 500)}`);
  }
  if (!fs.existsSync(zipPath) || fs.statSync(zipPath).size === 0) {
    throw new Error("创建 zip 失败: 未生成有效压缩包");
  }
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

async function packageWindows(args) {
  preflight();
  const version = readProjectVersion();
  const artifactBase = artifactBaseName(version, args.runtime);
  process.stderr.write(
    `package-windows: 开始生成 ${artifactBase}（运行时: ${args.runtime}，输出: ${args.outDir}）\n`,
  );
  buildProject(args.skipBuild);
  assertBuildOutputs();
  const workRoot = fs.mkdtempSync(path.join(os.tmpdir(), "domain-dashboard-package-"));
  try {
    const stageRoot = path.join(workRoot, artifactBase);
    fs.mkdirSync(stageRoot, { recursive: true });
    const nodeModulesDir = deployProductionDependencies(workRoot);
    copyIntoStage(stageRoot, nodeModulesDir, args.runtime);
    if (args.runtime === "bundled") {
      const nodeZipPath = await ensureNodeZip(args.nodeZip);
      addBundledRuntime(workRoot, stageRoot, nodeZipPath);
    }
    writePackageReadme(stageRoot, version, args.runtime);
    validatePayload(stageRoot, args.runtime);
    await smokeTestPayload(stageRoot, args.runtime, workRoot);
    process.stderr.write("package-windows: 创建便携 zip 压缩包\n");
    const zipPath = path.join(workRoot, `${artifactBase}.zip`);
    createZip(zipPath, workRoot, artifactBase);
    const hash = sha256File(zipPath);
    const checksumPath = path.join(workRoot, `${artifactBase}.zip.sha256`);
    fs.writeFileSync(checksumPath, `${hash}  ${artifactBase}.zip\n`, "utf8");

    const finalZip = path.join(args.outDir, `${artifactBase}.zip`);
    const finalChecksum = path.join(args.outDir, `${artifactBase}.zip.sha256`);
    replaceFile(zipPath, finalZip);
    replaceFile(checksumPath, finalChecksum);

    const sizeMb = (fs.statSync(finalZip).size / 1024 / 1024).toFixed(1);
    const runtimeLabel =
      args.runtime === "system" ? "system Node.js 24.x" : `bundled Node.js ${NODE_VERSION}`;
    process.stdout.write(
      `Windows 便携包已生成\n  运行时: ${runtimeLabel}\n  压缩包: ${finalZip}\n  大小: ${sizeMb} MB\n  SHA-256: ${hash}\n  校验文件: ${finalChecksum}\n`,
    );
  } finally {
    fs.rmSync(workRoot, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  }
}

export async function main(argv) {
  const args = parsePackageArgs(argv);
  if (args.help) {
    process.stdout.write(HELP);
    return 0;
  }
  await packageWindows(args);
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
      process.stderr.write(`package-windows: ${message}\n`);
      if (usage) {
        process.stderr.write("运行 node scripts/package-windows.mjs --help 查看用法。\n");
      }
      process.exitCode = usage ? 2 : 1;
    });
}
