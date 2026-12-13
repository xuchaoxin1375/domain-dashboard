import { buildApp } from "./app.js";
import { assertLocalHost, loadConfig } from "./config.js";

async function main(): Promise<void> {
  const config = loadConfig();
  assertLocalHost(config);
  const app = await buildApp({ config });
  try {
    const address = await app.listen({ host: config.host, port: config.port });
    app.log.info({ address }, "domain dashboard listening");
  } catch (error) {
    app.log.error({ err: error }, "failed to start server");
    await app.close();
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
