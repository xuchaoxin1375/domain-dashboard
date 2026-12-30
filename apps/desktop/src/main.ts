import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { IpcMainInvokeEvent } from "electron";
import { app, BrowserWindow, dialog, ipcMain, nativeTheme, shell, utilityProcess } from "electron";
import { createSelectDirectoryHandler } from "./directory-dialog.js";
import { appendLogFile, createDesktopLogger } from "./logger.js";
import { buildServiceEnvironment, resolveProfilePaths } from "./profile.js";
import { describeBusyWork } from "./protocol.js";
import { findLocalActiveService } from "./runtime.js";
import {
  type ForkServiceOptions,
  ServiceSupervisor,
  type UtilityChild,
} from "./service-supervisor.js";
import type {
  DesktopLifecycleOptions,
  DesktopLifecycleResult,
  LifecycleBusyDetails,
  OpsRuntimeHelpers,
  RuntimeConfig,
} from "./types.js";

const desktopDir = __dirname;
const isPackaged = app.isPackaged;
const repoRoot = path.resolve(desktopDir, "..", "..", "..");
const serverRoot = isPackaged ? path.join(process.resourcesPath, "server") : repoRoot;
const bootstrapPath = isPackaged
  ? path.join(serverRoot, "server-entry.cjs")
  : path.join(desktopDir, "server-entry.cjs");
const preloadPath = path.join(desktopDir, "preload.cjs");
const errorPagePath = path.join(desktopDir, "error.html");

const profilePaths = resolveProfilePaths();
fs.mkdirSync(profilePaths.logDir, { recursive: true });
fs.mkdirSync(profilePaths.electronDir, { recursive: true });
app.setPath("userData", profilePaths.electronDir);
const { log } = createDesktopLogger(profilePaths.logDir);

let mainWindow: BrowserWindow | null = null;
let supervisor: ServiceSupervisor | null = null;
let helpers: OpsRuntimeHelpers | null = null;
let serviceConfig: RuntimeConfig | null = null;
let serviceEnv: NodeJS.ProcessEnv | null = null;
let serviceUrl: string | null = null;
let isQuitting = false;
let closeInFlight = false;
let starting = false;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function isAllowedNavigation(url: string): boolean {
  if (!serviceUrl) return false;
  try {
    return new URL(url).origin === new URL(serviceUrl).origin;
  } catch {
    return false;
  }
}

function isTrustedSender(event: IpcMainInvokeEvent): boolean {
  const url = event.senderFrame?.url;
  if (!url) return false;
  try {
    const parsed = new URL(url);
    if (serviceUrl && parsed.origin === new URL(serviceUrl).origin) return true;
    if (
      parsed.protocol === "file:" &&
      decodeURIComponent(parsed.pathname).endsWith("/error.html")
    ) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

function focusExistingWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function ensureWindow(): BrowserWindow {
  if (mainWindow && !mainWindow.isDestroyed()) return mainWindow;
  const window = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    show: false,
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#0f1114" : "#f5f6f7",
    icon: path.join(desktopDir, "icon.ico"),
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
    },
  });
  window.on("ready-to-show", () => {
    if (!isQuitting && !window.isDestroyed()) window.show();
  });
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (isHttpUrl(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  window.webContents.on("will-navigate", (event, url) => {
    if (!isAllowedNavigation(url)) event.preventDefault();
  });
  window.on("close", (event) => {
    if (isQuitting) return;
    event.preventDefault();
    if (closeInFlight) return;
    closeInFlight = true;
    void handleWindowClose().finally(() => {
      closeInFlight = false;
    });
  });
  window.on("closed", () => {
    if (mainWindow === window) mainWindow = null;
  });
  mainWindow = window;
  return window;
}

async function showErrorPage(message: string): Promise<void> {
  const summary = message.length > 400 ? `${message.slice(0, 400)}…` : message;
  log("error", "显示桌面错误页", { message: summary });
  const window = ensureWindow();
  try {
    await window.loadFile(errorPagePath, {
      query: { message: summary, logDir: profilePaths.logDir },
    });
    if (!isQuitting && !window.isDestroyed()) window.show();
  } catch (error) {
    log("error", "加载错误页失败", { error: errorMessage(error) });
  }
}

async function loadServiceUrl(url: string): Promise<boolean> {
  const window = ensureWindow();
  serviceUrl = url;
  try {
    await window.loadURL(url);
    log("info", "桌面窗口已加载本地服务", { url });
    return true;
  } catch (error) {
    log("error", "加载本地服务页面失败", { url, error: errorMessage(error) });
    serviceUrl = null;
    await showErrorPage(`无法加载本地服务页面：${errorMessage(error)}`);
    return false;
  }
}

async function confirmBusyExit(details: LifecycleBusyDetails): Promise<boolean> {
  const options = {
    type: "warning" as const,
    title: "仍有运行中的任务",
    message: "仍有运行中的任务",
    detail: `当前有 ${describeBusyWork(details)}。\n继续退出会中断这些任务；已保存的数据不受影响。`,
    buttons: ["取消", "仍然退出"],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  };
  const window = mainWindow;
  const result =
    window && !window.isDestroyed()
      ? await dialog.showMessageBox(window, options)
      : await dialog.showMessageBox(options);
  return result.response === 1;
}

function scheduleQuit(): void {
  if (isQuitting) return;
  isQuitting = true;
  log("info", "准备退出桌面应用");
  setImmediate(() => {
    app.quit();
  });
}

async function handleWindowClose(): Promise<void> {
  if (isQuitting) return;
  const activeSupervisor = supervisor;
  if (!activeSupervisor?.running) {
    scheduleQuit();
    return;
  }
  const result = await activeSupervisor.stopForQuit(false);
  if (result.ok) {
    scheduleQuit();
    return;
  }
  if (result.code !== "LIFECYCLE_BUSY") {
    await showErrorPage(result.message);
    return;
  }
  const shouldExit = await confirmBusyExit(result.details);
  if (!shouldExit) return;
  const forced = await activeSupervisor.stopForQuit(true);
  if (forced.ok) {
    scheduleQuit();
    return;
  }
  if (forced.code === "LIFECYCLE_BUSY") {
    log("error", "窗口关闭强制退出仍返回忙碌状态");
    return;
  }
  await showErrorPage(forced.message);
}

async function handleQuitRequest(force: boolean): Promise<DesktopLifecycleResult> {
  if (isQuitting) return { ok: true };
  const activeSupervisor = supervisor;
  if (!activeSupervisor?.running) {
    scheduleQuit();
    return { ok: true };
  }
  const result = await activeSupervisor.stopForQuit(force);
  if (!result.ok) return result;
  scheduleQuit();
  return { ok: true };
}

async function handleRestartRequest(force: boolean): Promise<DesktopLifecycleResult> {
  const activeSupervisor = supervisor;
  if (!activeSupervisor) {
    return { ok: false, code: "LIFECYCLE_FAILED", message: "本地服务尚未启动。" };
  }
  const result = await activeSupervisor.restart(force);
  if (result.ok) {
    if (result.url) {
      serviceUrl = result.url;
      log("info", "本地服务重启完成", { url: result.url });
    }
    return result;
  }
  if (result.code === "LIFECYCLE_FAILED") {
    log("error", "重启服务失败", { message: result.message });
    setImmediate(() => {
      void showErrorPage(result.message);
    });
  }
  return result;
}

async function handleRetryStart(): Promise<{ ok: boolean; error?: string }> {
  const activeHelpers = helpers;
  const activeSupervisor = supervisor;
  const activeConfig = serviceConfig;
  if (!activeHelpers || !activeSupervisor || !activeConfig) {
    return { ok: false, error: "启动配置尚未就绪。" };
  }
  if (activeSupervisor.running && serviceUrl) {
    const loaded = await loadServiceUrl(serviceUrl);
    return loaded ? { ok: true } : { ok: false, error: "无法加载本地服务页面。" };
  }
  if (starting) return { ok: false, error: "本地服务正在启动中，请稍候。" };
  starting = true;
  try {
    const active = await findLocalActiveService(activeHelpers, activeConfig);
    if (active) {
      const url =
        active.health.url ||
        `${activeHelpers.localBaseUrl(active.config.host, active.config.port)}/`;
      const message = `检测到同一数据目录下已有本地服务在运行：${url}。请先停止现有服务后重试。`;
      await showErrorPage(message);
      return { ok: false, error: message };
    }
    const running = await activeSupervisor.start();
    const loaded = await loadServiceUrl(running.url);
    return loaded ? { ok: true } : { ok: false, error: "无法加载本地服务页面。" };
  } catch (error) {
    const message = `本地服务启动失败：${errorMessage(error)}`;
    await showErrorPage(message);
    return { ok: false, error: message };
  } finally {
    starting = false;
  }
}

function registerIpcHandlers(): void {
  ipcMain.handle(
    "dd:quitApp",
    async (event: IpcMainInvokeEvent, options?: DesktopLifecycleOptions) => {
      if (!isTrustedSender(event)) throw new Error("不受信任的桌面桥调用来源。");
      return handleQuitRequest(Boolean(options?.force));
    },
  );
  ipcMain.handle(
    "dd:restartService",
    async (event: IpcMainInvokeEvent, options?: DesktopLifecycleOptions) => {
      if (!isTrustedSender(event)) throw new Error("不受信任的桌面桥调用来源。");
      return handleRestartRequest(Boolean(options?.force));
    },
  );
  ipcMain.handle("dd:retryStart", async (event: IpcMainInvokeEvent) => {
    if (!isTrustedSender(event)) throw new Error("不受信任的桌面桥调用来源。");
    return handleRetryStart();
  });
  const selectDirectory = createSelectDirectoryHandler({
    isTrustedSender: (event) => isTrustedSender(event as IpcMainInvokeEvent),
    getWindow: () => mainWindow,
    showOpenDialog: (window, options) =>
      window && !window.isDestroyed()
        ? dialog.showOpenDialog(window, options)
        : dialog.showOpenDialog(options),
  });
  ipcMain.handle("dd:selectDirectory", (event: IpcMainInvokeEvent, options?: unknown) =>
    selectDirectory(event, options),
  );
}

async function loadOpsHelpers(): Promise<OpsRuntimeHelpers> {
  const opsPath = path.join(serverRoot, "scripts", "ops.mjs");
  if (!fs.existsSync(opsPath)) {
    throw new Error(`缺少运行时辅助文件：${opsPath}`);
  }
  const loaded = (await import(pathToFileURL(opsPath).href)) as Partial<OpsRuntimeHelpers>;
  const required: Array<keyof OpsRuntimeHelpers> = [
    "readRuntimeConfig",
    "fetchHealth",
    "localBaseUrl",
    "isProcessAlive",
    "readRuntimeRecord",
  ];
  for (const name of required) {
    if (typeof loaded[name] !== "function") {
      throw new Error(`运行时辅助缺少 ${String(name)}`);
    }
  }
  return loaded as OpsRuntimeHelpers;
}

function forkUtilityProcess(modulePath: string, options: ForkServiceOptions): UtilityChild {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(options.env)) {
    if (typeof value === "string") env[key] = value;
  }
  const child = utilityProcess.fork(modulePath, [], {
    env,
    cwd: options.cwd,
    stdio: "pipe",
    serviceName: options.serviceName,
  });
  return child as unknown as UtilityChild;
}

async function promptExternalService(url: string): Promise<void> {
  log("warn", "检测到外部本地服务实例", { url });
  const result = await dialog.showMessageBox({
    type: "info",
    title: "Domain Dashboard 已在运行",
    message: "检测到同一数据目录下已有本地服务在运行。",
    detail: `${url}\n\n该服务可能由 Windows 便携包、源码启动或其他方式运行；本应用不会接管已有服务。请先停止已有服务，或直接在浏览器中使用。`,
    buttons: ["在浏览器打开", "退出"],
    defaultId: 0,
    cancelId: 1,
    noLink: true,
  });
  if (result.response === 0) {
    try {
      await shell.openExternal(url);
    } catch (error) {
      log("warn", "无法打开系统浏览器", { error: errorMessage(error) });
    }
  }
  app.quit();
}

async function startAndShow(activeSupervisor: ServiceSupervisor): Promise<void> {
  if (starting) return;
  starting = true;
  try {
    const running = await activeSupervisor.start();
    await loadServiceUrl(running.url);
  } catch (error) {
    serviceUrl = null;
    log("error", "本地服务启动失败", { error: errorMessage(error) });
    await showErrorPage(`本地服务启动失败：${errorMessage(error)}`);
  } finally {
    starting = false;
  }
}

async function runApp(): Promise<void> {
  registerIpcHandlers();
  log("info", "桌面应用启动", {
    version: app.getVersion(),
    electron: process.versions.electron,
    node: process.versions.node,
    packaged: isPackaged,
  });

  let envResult: ReturnType<typeof buildServiceEnvironment>;
  try {
    envResult = buildServiceEnvironment(profilePaths);
  } catch (error) {
    await showErrorPage(`无法读取配置文件 ${profilePaths.envPath}：${errorMessage(error)}`);
    return;
  }
  serviceEnv = envResult.env;
  try {
    helpers = await loadOpsHelpers();
  } catch (error) {
    await showErrorPage(`无法加载运行时辅助模块：${errorMessage(error)}`);
    return;
  }
  try {
    serviceConfig = helpers.readRuntimeConfig(serverRoot, serviceEnv);
  } catch (error) {
    await showErrorPage(`启动配置无效：${errorMessage(error)}`);
    return;
  }
  log("info", "解析本地服务配置完成", {
    profileEnvLoaded: envResult.profileEnvLoaded,
    host: serviceConfig.host,
    port: serviceConfig.port,
    dataDir: serviceConfig.dataDir,
  });

  const activeHelpers = helpers;
  const activeConfig = serviceConfig;
  try {
    const active = await findLocalActiveService(activeHelpers, activeConfig);
    if (active) {
      await promptExternalService(
        active.health.url ||
          `${activeHelpers.localBaseUrl(active.config.host, active.config.port)}/`,
      );
      return;
    }
  } catch (error) {
    log("warn", "检测已有本地服务实例失败", { error: errorMessage(error) });
  }

  supervisor = new ServiceSupervisor({
    fork: forkUtilityProcess,
    helpers: activeHelpers,
    env: serviceEnv,
    config: activeConfig,
    serverRoot,
    bootstrapPath,
    serverEntryPath: path.join(serverRoot, "apps", "server", "dist", "index.js"),
    log,
    writeServiceStdout: (chunk) => {
      appendLogFile(path.join(profilePaths.logDir, "server.out.log"), chunk);
    },
    writeServiceStderr: (chunk) => {
      appendLogFile(path.join(profilePaths.logDir, "server.err.log"), chunk);
    },
    onUnexpectedExit: (code) => {
      if (isQuitting) return;
      serviceUrl = null;
      void showErrorPage(`本地服务意外退出（退出码 ${code}）。`);
    },
  });
  await startAndShow(supervisor);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    focusExistingWindow();
  });
  app.on("before-quit", () => {
    isQuitting = true;
    supervisor?.dispose();
  });
  app
    .whenReady()
    .then(() => runApp())
    .catch(async (error) => {
      log("error", "桌面应用启动异常", { error: errorMessage(error) });
      try {
        await showErrorPage(`桌面应用启动异常：${errorMessage(error)}`);
      } catch {
        app.exit(1);
      }
    });
}
