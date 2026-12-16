export type LifecycleAction = "stop" | "restart";

export interface LifecycleBusyDetails {
  activeSyncRun: boolean;
  activeBatches: number;
  runningOperations: number;
}

export interface DesktopLifecycleOptions {
  force?: boolean;
}

export type DesktopLifecycleResult =
  | { ok: true; url?: string }
  | { ok: false; code: "LIFECYCLE_BUSY"; details: LifecycleBusyDetails }
  | { ok: false; code: "LIFECYCLE_FAILED"; message: string };

export interface RuntimeConfig {
  host: string;
  port: number;
  portAuto: boolean;
  dataDir: string;
  dbPath: string;
  envPath: string;
}

export interface RuntimeRecord {
  pid: number;
  host: string;
  port: number;
  startedAt: string;
}

export interface HealthResult {
  ok: boolean;
  status: number;
  body: unknown;
  url: string;
}

export interface ActiveService {
  health: HealthResult;
  config: RuntimeConfig;
  record: RuntimeRecord | null;
}

export interface OpsRuntimeHelpers {
  readRuntimeConfig(
    repoRoot: string,
    env: NodeJS.ProcessEnv,
    overrides?: Record<string, unknown>,
  ): RuntimeConfig;
  fetchHealth(
    config: Pick<RuntimeConfig, "host" | "port">,
    timeoutMs?: number,
  ): Promise<HealthResult>;
  localBaseUrl(host: string, port: number): string;
  isProcessAlive(pid: number): boolean;
  readRuntimeRecord(dataDir: string): RuntimeRecord | null;
}

export type LogLevel = "info" | "warn" | "error";

export type LogFn = (level: LogLevel, message: string, fields?: Record<string, unknown>) => void;
