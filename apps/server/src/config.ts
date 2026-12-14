import { randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export type AuthMode = "off" | "password";

export interface AppConfig {
  host: string;
  port: number;
  dbPath: string;
  sessionSecret: string;
  masterKey: Buffer;
  staticRoot: string;
  logger: boolean;
  authMode: AuthMode;
  spaceshipConfigPath: string;
}

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

function readAuthMode(): AuthMode {
  const value = (process.env.DD_AUTH_MODE ?? "off").trim().toLowerCase();
  if (value === "password" || value === "on") return "password";
  if (value === "off" || value === "disabled" || value === "none") return "off";
  throw new Error(`Invalid DD_AUTH_MODE "${value}". Use "off" or "password".`);
}

function readOrCreateSecret(filePath: string, bytes: number): Buffer {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  if (fs.existsSync(filePath)) {
    const existing = fs.readFileSync(filePath);
    if (existing.length >= bytes) return existing.subarray(0, bytes);
  }
  const secret = randomBytes(bytes);
  fs.writeFileSync(filePath, secret, { mode: 0o600 });
  return secret;
}

export function loadConfig(): AppConfig {
  const dataDir = path.resolve(process.env.DD_DATA_DIR ?? "data");
  const dbPath = path.resolve(
    process.env.DD_DB_PATH ?? path.join(dataDir, "domain-dashboard.sqlite"),
  );
  const sessionSecret = readOrCreateSecret(path.join(dataDir, "session-secret"), 32).toString(
    "base64url",
  );
  const masterKey = readOrCreateSecret(path.join(dataDir, "master.key"), 32);
  const staticRoot = path.resolve(process.cwd(), "apps/web/dist");
  const defaultSpaceshipConfig = path.join(
    os.homedir(),
    "Desktop",
    "deploy_configs",
    "spaceship_config.csv",
  );
  const spaceshipConfigPath = path.resolve(
    process.env.DD_SPACESHIP_CONFIG ?? defaultSpaceshipConfig,
  );

  const port = Number(process.env.PORT ?? "8765");
  const host = process.env.HOST ?? "127.0.0.1";
  const authMode = readAuthMode();
  if (authMode === "off" && !LOOPBACK_HOSTS.has(host)) {
    throw new Error(
      `DD_AUTH_MODE=off only supports a loopback HOST, got "${host}". Use DD_AUTH_MODE=password for shared interfaces.`,
    );
  }

  return {
    host,
    port: Number.isInteger(port) && port > 0 ? port : 8765,
    dbPath,
    sessionSecret,
    masterKey,
    staticRoot,
    logger: process.env.NODE_ENV !== "test",
    authMode,
    spaceshipConfigPath,
  };
}
