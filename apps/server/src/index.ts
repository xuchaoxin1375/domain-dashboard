import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { LifecycleAction, LifecycleBusyDetails } from "@domain-dashboard/shared";
import { buildApp } from "./app.js";
import { CliUsageError, parseServerArgs, SERVER_HELP } from "./cli.js";
import { loadConfig, repoRoot } from "./config.js";
import { installParentPortShutdownHandler, type ParentPortLike } from "./lifecycle-ipc.js";
import "./network/dns.js";
import { assertHostBindable } from "./network/host-bind.js";
import { lanUrls } from "./network/lan.js";
import type { LifecycleHooks } from "./routes/lifecycle.js";
import {
  acquireInstanceLock,
  clearOpsControlRecordForPid,
  clearRuntimePortRecord,
  listenWithFallback,
  removeOpsControlRecord,
  removeRuntimePortRecord,
  writeOpsControlRecord,
  writeRuntimePortRecord,
} from "./startup.js";

const SHUTDOWN_TIMEOUT_MS = 5000;
const RESTART_EXIT_CODE = 75;
const startedAt = new Date();

let cli: ReturnType<typeof parseServerArgs>;
try {
  cli = parseServerArgs(process.argv.slice(2));
} catch (error) {
  if (error instanceof CliUsageError) {
    console.error(`domain-dashboard: ${error.message}`);
    console.error("运行 node apps/server/dist/index.js --help 查看用法。");
    process.exit(2);
  }
  throw error;
}
if (cli.help) {
  process.stdout.write(SERVER_HELP);
  process.exit(0);
}

const envPath = path.join(repoRoot, ".env");
if (fs.existsSync(envPath)) {
  try {
    process.loadEnvFile(envPath);
  } catch (error) {
    console.error(`无法加载环境变量文件 ${envPath}`, error);
    process.exit(1);
  }
}

const config = loadConfig(cli.overrides);
try {
  assertHostBindable(config.host);
} catch (error) {
  console.error(`domain-dashboard: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
const opsToken = randomBytes(32).toString("base64url");
const instanceLock = await acquireInstanceLock(config.dataDir).catch((error: unknown) => {
  console.error(`无法启动服务: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
removeRuntimePortRecord(config.dataDir);
removeOpsControlRecord(config.dataDir);

let cleanedUp = false;
const cleanup = () => {
  if (cleanedUp) return;
  cleanedUp = true;
  clearRuntimePortRecord(config.dataDir, process.pid);
  clearOpsControlRecordForPid(config.dataDir, process.pid);
  instanceLock.release();
};
process.once("exit", cleanup);

let app: Awaited<ReturnType<typeof buildApp>> | null = null;
let shutdownStarted = false;

function requestShutdown(action: LifecycleAction = "stop"): void {
  if (shutdownStarted) return;
  shutdownStarted = true;
  const exitCode = action === "restart" ? RESTART_EXIT_CODE : 0;
  const runningApp = app;
  const finish = (code: number) => {
    cleanup();
    process.exit(code);
  };
  const timeout = setTimeout(() => {
    console.error(`Service shutdown timed out after ${SHUTDOWN_TIMEOUT_MS}ms; forcing exit.`);
    finish(exitCode);
  }, SHUTDOWN_TIMEOUT_MS);
  if (!runningApp) {
    clearTimeout(timeout);
    finish(exitCode);
    return;
  }
  void runningApp
    .close()
    .then(() => {
      clearTimeout(timeout);
      finish(exitCode);
    })
    .catch((error: unknown) => {
      runningApp.log.error(error);
      clearTimeout(timeout);
      finish(action === "restart" ? RESTART_EXIT_CODE : 1);
    });
}

try {
  const lifecycleHooks: LifecycleHooks = { onShutdown: requestShutdown };
  const fallbackBusyDetails = (): LifecycleBusyDetails => ({
    activeSyncRun: false,
    activeBatches: 0,
    runningOperations: 0,
  });
  app = await buildApp({
    config,
    lifecycle: lifecycleHooks,
    opsControl: {
      token: opsToken,
      onShutdown: () => requestShutdown("stop"),
    },
    startedAt,
  });

  if (config.authMode === "off") {
    app.log.warn(
      "DD_AUTH_MODE=off: password login is disabled. This mode is for local development only; the server must stay on loopback.",
    );
  }

  let actualPort: number;
  try {
    actualPort = await listenWithFallback(app, {
      host: config.host,
      preferredPort: config.port,
      auto: config.portAuto,
    });
  } catch (error) {
    app.log.error(error);
    await app.close().catch(() => undefined);
    cleanup();
    process.exit(1);
  }

  writeRuntimePortRecord(config.dataDir, {
    pid: process.pid,
    host: config.host,
    port: actualPort,
    startedAt: startedAt.toISOString(),
  });
  writeOpsControlRecord(config.dataDir, { pid: process.pid, token: opsToken });

  if (actualPort !== config.port) {
    app.log.warn(
      { preferredPort: config.port, port: actualPort },
      "Preferred port unavailable; listening on fallback port.",
    );
  }
  if (config.lanAccess) {
    const localUrl = config.host === "0.0.0.0" ? `http://127.0.0.1:${actualPort}/` : undefined;
    app.log.info(
      {
        ...(localUrl ? { local: localUrl } : {}),
        lan: lanUrls(config.host, actualPort),
      },
      localUrl
        ? "LAN access enabled; first-time password setup is limited to localhost."
        : `LAN access enabled on fixed interface ${config.host}; first-time setup requires an existing password.`,
    );
  }

  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, () => requestShutdown("stop"));
  }
  if (typeof process.send === "function") {
    process.on("message", (message: unknown) => {
      if (typeof message !== "object" || message === null) return;
      const record = message as { type?: unknown; action?: unknown };
      if (record.type !== "shutdown") return;
      requestShutdown(record.action === "restart" ? "restart" : "stop");
    });
  }
  const parentPort = (process as unknown as { parentPort?: ParentPortLike }).parentPort;
  if (parentPort) {
    installParentPortShutdownHandler(parentPort, {
      shutdown: (action) => requestShutdown(action),
      isShuttingDown: () => shutdownStarted,
      getBusyDetails: () => lifecycleHooks.getBusyDetails?.() ?? fallbackBusyDetails(),
      onForcedShutdown: (action, details) => {
        app?.log.warn(
          { action, details },
          "Lifecycle shutdown forced with active work over utilityProcess IPC",
        );
      },
    });
  }
} catch (error) {
  if (app) {
    app.log.error(error);
    await app.close().catch(() => undefined);
  } else {
    console.error(error);
  }
  cleanup();
  process.exit(1);
}
