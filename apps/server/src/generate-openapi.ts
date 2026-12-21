import fs, { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { buildApp } from "./app.js";
import { repoRoot } from "./config.js";

const directory = mkdtempSync(path.join(tmpdir(), "domain-dashboard-openapi-"));
const app = await buildApp({
  config: {
    host: "127.0.0.1",
    port: 0,
    portAuto: true,
    dataDir: directory,
    dbPath: path.join(directory, "openapi.sqlite"),
    sessionSecret: "openapi-generator-session-secret-not-used",
    masterKey: Buffer.alloc(32, 1),
    staticRoot: "",
    logger: false,
    authMode: "off",
    lanAccess: false,
    appShell: "browser",
    lifecycleControl: "off",
    mockEnabled: false,
    accountsDirectory: path.join(directory, "domain_accounts"),
  },
  seed: false,
  staticRoot: null,
  opsControl: { token: "openapi-generator-placeholder", onShutdown: () => {} },
});
try {
  const response = await app.inject({ method: "GET", url: "/api/v1/openapi.json" });
  if (response.statusCode !== 200) {
    throw new Error(`OpenAPI endpoint returned ${response.statusCode}: ${response.body}`);
  }
  const outputPath = path.join(repoRoot, "docs", "design", "openapi.json");
  fs.writeFileSync(outputPath, `${JSON.stringify(response.json(), null, 2)}\n`, "utf8");
  console.log(`Wrote ${outputPath}`);
} finally {
  await app.close();
  rmSync(directory, { recursive: true, force: true });
}
