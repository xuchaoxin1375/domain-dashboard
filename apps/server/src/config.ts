import { randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export type AuthMode = "off" | "password";

export interface AppConfig {
  host: string;
  port: number;
  portAuto: boolean;
  dataDir: string;
  dbPath: string;
  sessionSecret: string;
  masterKey: Buffer;
  staticRoot: string;
  logger: boolean;
  authMode: AuthMode;
  lanAccess: boolean;
  spaceshipConfigPath: string;
  accountsDirectory: string;
}

// Resolve bundled assets and default runtime data from the repository root,
// not the current working directory. `pnpm dev` runs the server package with
// cwd=apps/server, while `pnpm start` runs from the repository root.
export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

function resolveFromRoot(value: string): string {
  return path.resolve(repoRoot, value);
}

export function isLoopbackHost(host: string): boolean {
  return LOOPBACK_HOSTS.has(host.trim().toLowerCase());
}

function readAuthMode(): AuthMode {
  const value = (process.env.DD_AUTH_MODE ?? "off").trim().toLowerCase();
  if (value === "password" || value === "on") return "password";
  if (value === "off" || value === "disabled" || value === "none") return "off";
  throw new Error(`Invalid DD_AUTH_MODE "${value}". Use "off" or "password".`);
}

function readBoolean(name: string, defaultValue: boolean): boolean {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") return defaultValue;
  const value = raw.trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(value)) return true;
  if (["0", "false", "no", "off"].includes(value)) return false;
  throw new Error(`Invalid ${name} "${raw}". Use "1" or "0".`);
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
  const dataDir = resolveFromRoot(process.env.DD_DATA_DIR ?? "data");
  const dbPath = process.env.DD_DB_PATH
    ? resolveFromRoot(process.env.DD_DB_PATH)
    : path.join(dataDir, "domain-dashboard.sqlite");
  const sessionSecret = readOrCreateSecret(path.join(dataDir, "session-secret"), 32).toString(
    "base64url",
  );
  const masterKey = readOrCreateSecret(path.join(dataDir, "master.key"), 32);
  const staticRoot = path.join(repoRoot, "apps/web/dist");
  const defaultSpaceshipConfig = path.join(
    os.homedir(),
    "Desktop",
    "deploy_configs",
    "spaceship_config.csv",
  );
  const spaceshipConfigPath = resolveFromRoot(
    process.env.DD_SPACESHIP_CONFIG ?? defaultSpaceshipConfig,
  );
  const defaultAccountsDirectory = path.join(
    os.homedir(),
    "Desktop",
    "deploy_configs",
    "domain_accounts",
  );
  const accountsDirectory = resolveFromRoot(
    process.env.DD_ACCOUNTS_DIR ?? defaultAccountsDirectory,
  );

  const rawPort = Number(process.env.PORT ?? "8765");
  const port = Number.isInteger(rawPort) && rawPort > 0 && rawPort <= 65535 ? rawPort : 8765;
  const portAuto = readBoolean("DD_PORT_AUTO", true);
  const lanRequested = readBoolean("DD_LAN_ACCESS", false);
  const explicitHost = process.env.HOST?.trim();
  if (lanRequested && explicitHost && isLoopbackHost(explicitHost)) {
    throw new Error(
      `DD_LAN_ACCESS=1 cannot be combined with a loopback HOST ("${explicitHost}"). Remove HOST or set HOST=0.0.0.0.`,
    );
  }
  const host = explicitHost || (lanRequested ? "0.0.0.0" : "127.0.0.1");
  const authModeRaw = process.env.DD_AUTH_MODE;
  let authMode = readAuthMode();
  if (authMode === "off" && !isLoopbackHost(host)) {
    if (lanRequested && authModeRaw === undefined) {
      authMode = "password";
    } else {
      throw new Error(
        `DD_AUTH_MODE=off only supports a loopback HOST, got "${host}". Use DD_AUTH_MODE=password or DD_LAN_ACCESS=1 for shared interfaces.`,
      );
    }
  }

  return {
    host,
    port,
    portAuto,
    dataDir,
    dbPath,
    sessionSecret,
    masterKey,
    staticRoot,
    logger: process.env.NODE_ENV !== "test",
    authMode,
    lanAccess: !isLoopbackHost(host),
    spaceshipConfigPath,
    accountsDirectory,
  };
}
