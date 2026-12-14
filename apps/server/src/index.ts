import { buildApp } from "./app.js";
import { loadConfig } from "./config.js";
import "./network/dns.js";
import { lanUrls } from "./network/lan.js";

const config = loadConfig();
const app = await buildApp({ config });

if (config.authMode === "off") {
  app.log.warn(
    "DD_AUTH_MODE=off: password login is disabled. This mode is for local development only; the server must stay on loopback.",
  );
}
if (config.lanAccess) {
  app.log.info(
    {
      local: `http://127.0.0.1:${config.port}/`,
      lan: lanUrls(config.host, config.port),
    },
    "LAN access enabled; first-time password setup is limited to localhost.",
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
