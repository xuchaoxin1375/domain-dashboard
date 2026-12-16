import fs from "node:fs";
import path from "node:path";
import { buildApp } from "./app.js";
import { CliUsageError, parseServerArgs, SERVER_HELP } from "./cli.js";
import { loadConfig, repoRoot } from "./config.js";
import "./network/dns.js";
import { lanUrls } from "./network/lan.js";
import {
  acquireInstanceLock,
  clearRuntimePortRecord,
  listenWithFallback,
  removeRuntimePortRecord,
  writeRuntimePortRecord,
} from "./startup.js";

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
const instanceLock = await acquireInstanceLock(config.dataDir).catch((error: unknown) => {
  console.error(`无法启动服务: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
removeRuntimePortRecord(config.dataDir);

let cleanedUp = false;
const cleanup = () => {
  if (cleanedUp) return;
  cleanedUp = true;
  clearRuntimePortRecord(config.dataDir, process.pid);
  instanceLock.release();
};
process.once("exit", cleanup);

let app: Awaited<ReturnType<typeof buildApp>> | null = null;
try {
  app = await buildApp({ config });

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
    startedAt: new Date().toISOString(),
  });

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

  const runningApp = app;
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, () => {
      void runningApp
        .close()
        .then(() => {
          cleanup();
          process.exit(0);
        })
        .catch((error: unknown) => {
          runningApp.log.error(error);
          cleanup();
          process.exit(1);
        });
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
