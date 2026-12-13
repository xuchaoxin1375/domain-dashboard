import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export interface AppConfig {
  host: string;
  port: number;
  dbPath: string;
  sessionSecret: string;
  masterKey: Buffer;
  staticRoot: string;
  logger: boolean;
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

  const port = Number(process.env.PORT ?? "8765");
  return {
    host: process.env.HOST ?? "127.0.0.1",
    port: Number.isInteger(port) && port > 0 ? port : 8765,
    dbPath,
    sessionSecret,
    masterKey,
    staticRoot,
    logger: process.env.NODE_ENV !== "test",
  };
}
