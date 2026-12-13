import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { buildApp } from "../src/app.js";
import { type AppConfig, loadConfig } from "../src/config.js";

export interface TestContext {
  app: Awaited<ReturnType<typeof buildApp>>;
  dataDir: string;
  config: AppConfig;
  close: () => Promise<void>;
}

export async function createTestApp(): Promise<TestContext> {
  const dataDir = mkdtempSync(path.join(tmpdir(), "domain-dashboard-test-"));
  const config = loadConfig({
    dataDir,
    dbPath: path.join(dataDir, "test.sqlite"),
    sessionSecret: randomBytes(32).toString("base64url"),
    logger: false,
    staticRoot: null,
  });
  const app = await buildApp({ config, staticRoot: null });
  return {
    app,
    dataDir,
    config,
    close: async () => {
      await app.close();
      rmSync(dataDir, { recursive: true, force: true });
    },
  };
}

export function cookieFrom(response: { headers: Record<string, unknown> }): string {
  const raw = response.headers["set-cookie"];
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value) throw new Error("No session cookie returned");
  return value.split(";")[0] ?? "";
}
