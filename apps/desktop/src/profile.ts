import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseEnv } from "node:util";

export interface ProfilePaths {
  rootDir: string;
  dataDir: string;
  logDir: string;
  envPath: string;
  electronDir: string;
}

export interface ServiceEnvironmentResult {
  env: NodeJS.ProcessEnv;
  profileEnvLoaded: boolean;
}

export function resolveProfilePaths(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
  homedir: string = os.homedir(),
): ProfilePaths {
  const localAppData =
    env.LOCALAPPDATA?.trim() ||
    (platform === "win32"
      ? path.join(homedir, "AppData", "Local")
      : path.join(homedir, ".local", "share"));
  const rootDir = path.join(localAppData, "domain-dashboard");
  return {
    rootDir,
    dataDir: path.join(rootDir, "data"),
    logDir: path.join(rootDir, "logs"),
    envPath: path.join(rootDir, ".env"),
    electronDir: path.join(rootDir, "electron"),
  };
}

export function buildServiceEnvironment(
  paths: ProfilePaths,
  ambientEnv: NodeJS.ProcessEnv = process.env,
): ServiceEnvironmentResult {
  let profileEnv: Record<string, string> = {};
  let profileEnvLoaded = false;
  if (fs.existsSync(paths.envPath)) {
    const content = fs.readFileSync(paths.envPath, "utf8");
    const parsed = parseEnv(content) as unknown;
    if (!parsed || typeof parsed !== "object") {
      throw new Error(`无法解析配置文件: ${paths.envPath}`);
    }
    profileEnv = parsed as Record<string, string>;
    profileEnvLoaded = true;
  }
  const env: NodeJS.ProcessEnv = { ...profileEnv, ...ambientEnv };
  delete env.ELECTRON_RUN_AS_NODE;
  return {
    profileEnvLoaded,
    env: {
      ...env,
      DD_DATA_DIR: paths.dataDir,
      DD_APP_SHELL: "electron",
      DD_LIFECYCLE_CONTROL: "off",
    },
  };
}
