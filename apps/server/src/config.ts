import { randomBytes, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export interface AppConfig {
  host: string;
  port: number;
  dataDir: string;
  dbPath: string;
  sessionSecret: string;
  logger: boolean;
  staticRoot: string | null;
}

function ensureSessionSecret(dataDir: string): string {
  const secretPath = path.join(dataDir, "session-secret");
  try {
    const existing = fs.readFileSync(secretPath, "utf8").trim();
    if (existing.length >= 32) return existing;
  } catch {
    // A missing secret file is created below.
  }

  fs.mkdirSync(dataDir, { recursive: true });
  const generated = randomBytes(32).toString("base64url");
  fs.writeFileSync(secretPath, `${generated}\n`, { mode: 0o600 });
  return generated;
}

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const dataDir = path.resolve(
    overrides.dataDir ?? process.env.DATA_DIR ?? path.join(process.cwd(), "data"),
  );
  const dbPath = path.resolve(
    overrides.dbPath ?? process.env.DB_PATH ?? path.join(dataDir, "domain-dashboard.sqlite"),
  );
  const sessionSecret =
    overrides.sessionSecret ?? process.env.SESSION_SECRET ?? ensureSessionSecret(dataDir);
  const staticRoot =
    overrides.staticRoot !== undefined
      ? overrides.staticRoot
      : process.env.STATIC_ROOT === "none"
        ? null
        : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../web/dist");

  return {
    host: overrides.host ?? process.env.HOST ?? "127.0.0.1",
    port: overrides.port ?? Number(process.env.PORT ?? 8765),
    dataDir,
    dbPath,
    sessionSecret,
    logger: overrides.logger ?? process.env.LOG_LEVEL !== "silent",
    staticRoot,
  };
}

export function assertLocalHost(config: Pick<AppConfig, "host">): void {
  if (config.host !== "127.0.0.1" && config.host !== "localhost") {
    throw new Error("Remote binding is intentionally disabled. Set HOST=127.0.0.1 for local use.");
  }
}

export const APP_VERSION = "0.1.0";

export function newId(prefix = "id"): string {
  return `${prefix}-${randomUUID()}`;
}
