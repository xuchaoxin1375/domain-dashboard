import fs from "node:fs";
import path from "node:path";
import { buildApp } from "./app.js";
import { loadConfig, repoRoot } from "./config.js";
import "./network/dns.js";
import { lanUrls } from "./network/lan.js";

const envPath = path.join(repoRoot, ".env");
if (fs.existsSync(envPath)) {
  try {
    process.loadEnvFile(envPath);
  } catch (error) {
    console.error(`无法加载环境变量文件 ${envPath}`, error);
    process.exit(1);
  }
}

const config = loadConfig();
const app = await buildApp({ config });

if (config.authMode === "off") {
  app.log.warn(
    "DD_AUTH_MODE=off: password login is disabled. This mode is for local development only; the server must stay on loopback.",
  );
}
if (config.lanAccess) {
  const localUrl = config.host === "0.0.0.0" ? `http://127.0.0.1:${config.port}/` : undefined;
  app.log.info(
    {
      ...(localUrl ? { local: localUrl } : {}),
      lan: lanUrls(config.host, config.port),
    },
    localUrl
      ? "LAN access enabled; first-time password setup is limited to localhost."
      : `LAN access enabled on fixed interface ${config.host}; first-time setup requires an existing password.`,
  );
}

try {
  await app.listen({ host: config.host, port: config.port });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    void app.close().then(() => process.exit(0));
  });
}
