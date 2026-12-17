import { randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export type AuthMode = "off" | "password";
export type AppShell = "browser" | "webui" | "electron";
export type LifecycleControl = "off" | "local" | "managed";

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
  appShell: AppShell;
  lifecycleControl: LifecycleControl;
  mockEnabled: boolean;
  accountsDirectory: string;
}

export interface CliOverrides {
  lan?: boolean;
  noLan?: boolean;
  host?: string;
  port?: number;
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

function readAppShell(): AppShell {
  const value = (process.env.DD_APP_SHELL ?? "browser").trim().toLowerCase();
  if (value === "browser" || value === "webui" || value === "electron") return value;
  throw new Error(`Invalid DD_APP_SHELL "${value}". Use "browser", "webui" or "electron".`);
}

function readLifecycleControl(): LifecycleControl {
  const value = (process.env.DD_LIFECYCLE_CONTROL ?? "off").trim().toLowerCase();
  if (value === "off" || value === "local" || value === "managed") return value;
  throw new Error(`Invalid DD_LIFECYCLE_CONTROL "${value}". Use "off", "local" or "managed".`);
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

export function loadConfig(cli: CliOverrides = {}): AppConfig {
  const dataDir = resolveFromRoot(process.env.DD_DATA_DIR ?? "data");
  const dbPath = process.env.DD_DB_PATH
    ? resolveFromRoot(process.env.DD_DB_PATH)
    : path.join(dataDir, "domain-dashboard.sqlite");
  const sessionSecret = readOrCreateSecret(path.join(dataDir, "session-secret"), 32).toString(
    "base64url",
  );
  const masterKey = readOrCreateSecret(path.join(dataDir, "master.key"), 32);
  const staticRoot = path.join(repoRoot, "apps/web/dist");
  const defaultAccountsDirectory = path.join(
    os.homedir(),
    "Desktop",
    "deploy_configs",
    "domain_accounts",
  );
  const accountsDirectory = resolveFromRoot(
    process.env.DD_ACCOUNTS_DIR ?? defaultAccountsDirectory,
  );

  let port: number;
  if (cli.port !== undefined) {
    if (!Number.isInteger(cli.port) || cli.port < 1 || cli.port > 65535) {
      throw new Error(`无效的 --port "${cli.port}"：需要 1-65535 之间的整数。`);
    }
    port = cli.port;
  } else {
    const rawPort = Number(process.env.PORT ?? "8765");
    port = Number.isInteger(rawPort) && rawPort > 0 && rawPort <= 65535 ? rawPort : 8765;
  }
  const portAuto = readBoolean("DD_PORT_AUTO", true);
  const envLanRequested = readBoolean("DD_LAN_ACCESS", false);
  const envHost = process.env.HOST?.trim();
  const cliLan = cli.lan === true;
  const cliNoLan = cli.noLan === true;
  const cliHost = cli.host?.trim();
  if (cliHost !== undefined && cliHost === "") {
    throw new Error("--host 需要非空地址。");
  }
  if (cliLan && cliNoLan) {
    throw new Error("--lan 与 --no-lan 互斥；请只保留一个选项。");
  }
  if (cliLan && cliHost !== undefined && isLoopbackHost(cliHost)) {
    throw new Error(
      `--lan 不能与回环地址 --host "${cliHost}" 组合；请省略 --host 或使用非回环地址。`,
    );
  }
  if (cliNoLan && cliHost !== undefined && !isLoopbackHost(cliHost)) {
    throw new Error(
      `--no-lan 不能与非回环地址 --host "${cliHost}" 组合；请省略 --host、使用回环地址或改用 --lan。`,
    );
  }
  if (!cliNoLan && cliHost !== undefined && envLanRequested && isLoopbackHost(cliHost)) {
    throw new Error(
      `DD_LAN_ACCESS=1 cannot be combined with a loopback --host ("${cliHost}"). Remove DD_LAN_ACCESS or set a non-loopback --host.`,
    );
  }
  const cliHostForcesLan = cliHost !== undefined && !isLoopbackHost(cliHost);
  if (
    !cliNoLan &&
    !cliLan &&
    !cliHostForcesLan &&
    envLanRequested &&
    envHost &&
    isLoopbackHost(envHost)
  ) {
    throw new Error(
      `DD_LAN_ACCESS=1 cannot be combined with a loopback HOST ("${envHost}"). Remove HOST or set HOST=0.0.0.0.`,
    );
  }
  const lanRequested = !cliNoLan && (cliLan || cliHostForcesLan || envLanRequested);
  let host: string;
  if (cliNoLan) {
    host = cliHost ?? "127.0.0.1";
  } else if (cliHost !== undefined) {
    host = cliHost;
  } else if (cliLan) {
    host = "0.0.0.0";
  } else {
    host = envHost || (envLanRequested ? "0.0.0.0" : "127.0.0.1");
  }
  const authModeRaw = process.env.DD_AUTH_MODE;
  let authMode = readAuthMode();
  if (cliLan || cliHostForcesLan) {
    authMode = "password";
  } else if (authMode === "off" && !isLoopbackHost(host)) {
    if (lanRequested && authModeRaw === undefined) {
      authMode = "password";
    } else {
      throw new Error(
        `DD_AUTH_MODE=off only supports a loopback HOST, got "${host}". Use DD_AUTH_MODE=password or DD_LAN_ACCESS=1 for shared interfaces.`,
      );
    }
  }
  const appShell = readAppShell();
  const lifecycleControl = readLifecycleControl();
  const mockRequested = readBoolean("DD_ENABLE_MOCK", false);
  const mockEnabled = mockRequested && appShell !== "electron";
  if (lifecycleControl !== "off" && !isLoopbackHost(host)) {
    throw new Error(
      `DD_LIFECYCLE_CONTROL=${lifecycleControl} only supports a loopback HOST, got "${host}". Remove DD_LAN_ACCESS/--lan/--host or use HOST=127.0.0.1.`,
    );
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
    appShell,
    lifecycleControl,
    mockEnabled,
    accountsDirectory,
  };
}
