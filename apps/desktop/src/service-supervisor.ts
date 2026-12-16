import { randomUUID } from "node:crypto";
import type { EventEmitter } from "node:events";
import { buildShutdownMessage, parseServiceMessage } from "./protocol.js";
import type {
  DesktopLifecycleResult,
  HealthResult,
  LifecycleAction,
  LifecycleBusyDetails,
  LogFn,
  OpsRuntimeHelpers,
  RuntimeConfig,
  RuntimeRecord,
} from "./types.js";

export interface UtilityChild extends EventEmitter {
  pid?: number;
  postMessage(message: unknown): void;
  kill(): boolean;
  stdout: NodeJS.ReadableStream | null;
  stderr: NodeJS.ReadableStream | null;
}

export interface ForkServiceOptions {
  env: NodeJS.ProcessEnv;
  cwd: string;
  stdio: "pipe";
  serviceName: string;
}

export interface ServiceSupervisorDeps {
  fork: (modulePath: string, options: ForkServiceOptions) => UtilityChild;
  helpers: OpsRuntimeHelpers;
  env: NodeJS.ProcessEnv;
  config: RuntimeConfig;
  serverRoot: string;
  bootstrapPath: string;
  serverEntryPath: string;
  log: LogFn;
  writeServiceStdout?: (chunk: string) => void;
  writeServiceStderr?: (chunk: string) => void;
  onUnexpectedExit?: (code: number) => void;
  startupTimeoutMs?: number;
  shutdownTimeoutMs?: number;
  delay?: (ms: number) => Promise<void>;
}

export interface RunningService {
  child: UtilityChild;
  pid: number;
  host: string;
  port: number;
  url: string;
  exited: boolean;
  exitCode: number | null;
  exitPromise: Promise<number>;
  expectedExit: boolean;
  ready: boolean;
}

export type ShutdownOutcome =
  | { type: "busy"; details: LifecycleBusyDetails }
  | { type: "closed"; code: number }
  | { type: "in_progress" }
  | { type: "error"; message: string };

function defaultDelay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function failedRestart(): DesktopLifecycleResult {
  return {
    ok: false,
    code: "LIFECYCLE_FAILED",
    message: "服务未能重新启动，请查看日志后重试。",
  };
}

export class ServiceSupervisor {
  private current: RunningService | null = null;
  private disposed = false;
  private operationInFlight = false;
  private readonly delay: (ms: number) => Promise<void>;

  constructor(private readonly deps: ServiceSupervisorDeps) {
    this.delay = deps.delay ?? defaultDelay;
  }

  get running(): RunningService | null {
    return this.current && !this.current.exited ? this.current : null;
  }

  async start(): Promise<RunningService> {
    if (this.current && !this.current.exited) return this.current;
    if (this.disposed) throw new Error("桌面应用正在退出，不能启动本地服务。");

    this.deps.log("info", "启动本地服务进程", {
      bootstrapPath: this.deps.bootstrapPath,
      dataDir: this.deps.config.dataDir,
    });
    const child = this.deps.fork(this.deps.bootstrapPath, {
      env: {
        ...this.deps.env,
        DD_DESKTOP_SERVER_ENTRY: this.deps.serverEntryPath,
      },
      cwd: this.deps.serverRoot,
      stdio: "pipe",
      serviceName: "Domain Dashboard Service",
    });

    let resolveExit: (code: number) => void = () => undefined;
    const exitPromise = new Promise<number>((resolve) => {
      resolveExit = resolve;
    });
    const state: RunningService = {
      child,
      pid: -1,
      host: this.deps.config.host,
      port: this.deps.config.port,
      url: "",
      exited: false,
      exitCode: null,
      exitPromise,
      expectedExit: false,
      ready: false,
    };
    this.current = state;
    let tail = "";
    const keepTail = (text: string) => {
      tail = `${tail}${text}`.slice(-2000);
    };
    child.stdout?.on("data", (chunk: Buffer | string) => {
      const text = typeof chunk === "string" ? chunk : chunk.toString("utf8");
      keepTail(text);
      this.deps.writeServiceStdout?.(text);
    });
    child.stderr?.on("data", (chunk: Buffer | string) => {
      const text = typeof chunk === "string" ? chunk : chunk.toString("utf8");
      keepTail(text);
      this.deps.writeServiceStderr?.(text);
    });
    child.on("error", (error: unknown) => {
      this.deps.log("error", "本地服务子进程发生错误", { error: errorMessage(error) });
    });
    child.on("exit", (code: number) => {
      if (state.exited) return;
      state.exited = true;
      state.exitCode = code;
      if (this.current === state) this.current = null;
      resolveExit(code);
      if (state.ready && !state.expectedExit && !this.disposed) {
        this.deps.log("error", "本地服务意外退出", { pid: state.pid, code });
        this.deps.onUnexpectedExit?.(code);
      }
    });

    let spawnResolve: (() => void) | null = null;
    const spawned = new Promise<void>((resolve) => {
      spawnResolve = resolve;
    });
    child.once("spawn", () => {
      spawnResolve?.();
    });

    const spawnResult = await Promise.race([
      spawned.then(() => ({ type: "spawned" as const })),
      exitPromise.then((code) => ({ type: "exited" as const, code })),
      this.delay(5000).then(() => ({ type: "timeout" as const })),
    ]);
    if (spawnResult.type === "timeout") {
      await this.abortStartup(state);
      throw new Error("本地服务子进程启动超时。");
    }
    if (spawnResult.type === "exited") {
      throw new Error(`本地服务在启动阶段提前退出（退出码 ${spawnResult.code}）。`);
    }
    state.pid = child.pid ?? -1;
    this.deps.log("info", "本地服务子进程已创建", { pid: state.pid });

    const deadline = Date.now() + (this.deps.startupTimeoutMs ?? 30_000);
    while (Date.now() < deadline) {
      if (state.exited) {
        this.deps.log("error", "本地服务健康检查前退出", {
          pid: state.pid,
          code: state.exitCode,
          tail: tail.slice(-500),
        });
        throw new Error(`本地服务在健康检查前退出（退出码 ${String(state.exitCode)}）。`);
      }
      const record = this.readRecordSafely();
      const candidates: Array<Pick<RuntimeConfig, "host" | "port">> = [];
      if (record && record.pid === state.pid) {
        candidates.push({ host: record.host, port: record.port });
      }
      candidates.push({ host: this.deps.config.host, port: this.deps.config.port });
      const seen = new Set<string>();
      let healthy: HealthResult | null = null;
      let healthyConfig: Pick<RuntimeConfig, "host" | "port"> | null = null;
      for (const candidate of candidates) {
        const key = `${candidate.host}:${candidate.port}`;
        if (seen.has(key)) continue;
        seen.add(key);
        try {
          const health = await this.deps.helpers.fetchHealth(candidate, 1000);
          if (health.ok) {
            healthy = health;
            healthyConfig = candidate;
            break;
          }
        } catch {
          // Service is still starting or the candidate port is not listening yet.
        }
      }
      if (healthy && healthyConfig) {
        state.host = healthyConfig.host;
        state.port = healthyConfig.port;
        state.url = `${this.deps.helpers.localBaseUrl(healthyConfig.host, healthyConfig.port)}/`;
        state.ready = true;
        this.deps.log("info", "本地服务已通过健康检查", {
          pid: state.pid,
          host: state.host,
          port: state.port,
        });
        return state;
      }
      await this.delay(250);
    }
    await this.abortStartup(state);
    this.deps.log("error", "本地服务启动健康检查超时", {
      pid: state.pid,
      tail: tail.slice(-500),
    });
    throw new Error("本地服务启动健康检查超时。");
  }

  async requestShutdown(action: LifecycleAction, force: boolean): Promise<ShutdownOutcome> {
    const state = this.current;
    if (!state || state.exited) return { type: "error", message: "本地服务未在运行。" };
    if (this.operationInFlight) return { type: "in_progress" };
    this.operationInFlight = true;
    try {
      return await new Promise<ShutdownOutcome>((resolve) => {
        const requestId = randomUUID();
        let settled = false;
        let timer: NodeJS.Timeout | null = null;
        let onMessage: ((message: unknown) => void) | null = null;
        const finish = (outcome: ShutdownOutcome) => {
          if (settled) return;
          settled = true;
          if (timer) clearTimeout(timer);
          if (onMessage) state.child.removeListener("message", onMessage);
          resolve(outcome);
        };
        onMessage = (message: unknown) => {
          const parsed = parseServiceMessage(message);
          if (!parsed || parsed.requestId !== requestId) return;
          state.expectedExit = false;
          finish({ type: "busy", details: parsed.details });
        };
        state.child.on("message", onMessage);
        timer = setTimeout(() => {
          state.expectedExit = false;
          finish({
            type: "error",
            message: action === "restart" ? "等待服务重启超时。" : "等待服务停止超时。",
          });
        }, this.deps.shutdownTimeoutMs ?? 10_000);
        state.exitPromise.then((code) => {
          finish({ type: "closed", code });
        });
        state.expectedExit = true;
        try {
          state.child.postMessage(buildShutdownMessage(action, force, requestId));
        } catch (error) {
          state.expectedExit = false;
          this.deps.log("warn", "发送生命周期 IPC 消息失败", { error: errorMessage(error) });
          finish({ type: "error", message: "无法向本地服务发送控制消息。" });
        }
      });
    } finally {
      this.operationInFlight = false;
    }
  }

  async stopForQuit(force: boolean): Promise<DesktopLifecycleResult> {
    const state = this.current;
    if (!state || state.exited) return { ok: true };
    const outcome = await this.requestShutdown("stop", force);
    if (outcome.type === "busy") {
      return { ok: false, code: "LIFECYCLE_BUSY", details: outcome.details };
    }
    if (outcome.type === "in_progress") {
      return {
        ok: false,
        code: "LIFECYCLE_FAILED",
        message: "服务已在停止或重启过程中。",
      };
    }
    if (outcome.type === "error") {
      this.deps.log("warn", "服务未能在等待时间内优雅停止，将强制结束", {
        pid: state.pid,
        message: outcome.message,
      });
      await this.forceTerminate(state);
      return { ok: true };
    }
    if (outcome.code !== 0) {
      this.deps.log("warn", "本地服务停止时返回非零退出码", {
        pid: state.pid,
        code: outcome.code,
      });
    }
    return { ok: true };
  }

  async restart(force: boolean): Promise<DesktopLifecycleResult> {
    const state = this.current;
    if (!state || state.exited) {
      return { ok: false, code: "LIFECYCLE_FAILED", message: "本地服务未在运行。" };
    }
    const outcome = await this.requestShutdown("restart", force);
    if (outcome.type === "busy") {
      return { ok: false, code: "LIFECYCLE_BUSY", details: outcome.details };
    }
    if (outcome.type === "in_progress") {
      return {
        ok: false,
        code: "LIFECYCLE_FAILED",
        message: "服务已在停止或重启过程中。",
      };
    }
    if (outcome.type === "error") {
      this.deps.log("warn", "重启服务前停止旧服务失败，将强制结束旧进程", {
        pid: state.pid,
        message: outcome.message,
      });
      await this.forceTerminate(state);
      return failedRestart();
    }
    if (outcome.code !== 75) {
      this.deps.log("error", "重启服务时旧进程退出码异常", {
        pid: state.pid,
        code: outcome.code,
      });
      return failedRestart();
    }
    this.deps.log("info", "旧服务已按重启退出码退出，重新拉起本地服务", { pid: state.pid });
    try {
      const next = await this.start();
      return { ok: true, url: next.url };
    } catch (error) {
      this.deps.log("error", "重启服务后新进程未能就绪", { error: errorMessage(error) });
      return failedRestart();
    }
  }

  dispose(): void {
    this.disposed = true;
    const state = this.current;
    if (state && !state.exited) {
      state.expectedExit = true;
      try {
        state.child.kill();
      } catch {
        // Best effort during app shutdown.
      }
    }
  }

  private readRecordSafely(): RuntimeRecord | null {
    try {
      return this.deps.helpers.readRuntimeRecord(this.deps.config.dataDir);
    } catch {
      return null;
    }
  }

  private async abortStartup(state: RunningService): Promise<void> {
    state.expectedExit = true;
    try {
      state.child.kill();
    } catch {
      // Child may already have exited.
    }
    await Promise.race([state.exitPromise.catch(() => undefined), this.delay(3000)]);
    if (this.current === state) this.current = null;
  }

  private async forceTerminate(state: RunningService): Promise<void> {
    state.expectedExit = true;
    try {
      state.child.kill();
    } catch {
      // Ignore kill races.
    }
    if (!state.exited) {
      await Promise.race([state.exitPromise.catch(() => undefined), this.delay(3000)]);
    }
    if (!state.exited) {
      this.deps.log("error", "本地服务子进程未在强制终止后退出", { pid: state.pid });
    }
    if (this.current === state) this.current = null;
  }
}
