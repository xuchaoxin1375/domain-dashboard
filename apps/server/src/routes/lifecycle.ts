import {
  type LifecycleAccepted,
  type LifecycleAction,
  type LifecycleBusyDetails,
  lifecycleAcceptedSchema,
  lifecycleRequestSchema,
  type RuntimeCapabilities,
} from "@domain-dashboard/shared";
import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import type { FastifyInstance } from "fastify";
import type { SyncRunManager } from "../accounts/sync-runs.js";
import type { AppConfig } from "../config.js";
import type { AppDatabase } from "../db/client.js";
import { HttpError } from "../http/errors.js";
import { isLoopbackAddress, isLoopbackHostHeader } from "../network/local.js";

export interface LifecycleHooks {
  onShutdown: (action: LifecycleAction) => void;
  getBusyDetails?: () => LifecycleBusyDetails;
}

export function runtimeCapabilities(
  config: AppConfig,
  hasLifecycleHandler: boolean,
): RuntimeCapabilities {
  const enabled = hasLifecycleHandler && config.lifecycleControl !== "off" && !config.lanAccess;
  return {
    host: config.appShell,
    actions: {
      stopService: enabled,
      restartService: enabled && config.lifecycleControl === "managed",
    },
  };
}

export function countActiveWork(
  database: AppDatabase,
  syncRuns: SyncRunManager,
): LifecycleBusyDetails {
  const syncRun = syncRuns.current();
  const activeBatches = (
    database.sqlite
      .prepare(
        "SELECT COUNT(*) AS count FROM nameserver_batches WHERE status IN ('pending', 'running')",
      )
      .get() as { count: number }
  ).count;
  const runningOperations = (
    database.sqlite
      .prepare(
        "SELECT COUNT(*) AS count FROM operations WHERE action = 'nameservers.update' AND status IN ('queued', 'running')",
      )
      .get() as { count: number }
  ).count;
  return {
    activeSyncRun: syncRun?.status === "running",
    activeBatches: Number(activeBatches),
    runningOperations: Number(runningOperations),
  };
}

export function hasBusyWork(details: LifecycleBusyDetails): boolean {
  return details.activeSyncRun || details.activeBatches > 0 || details.runningOperations > 0;
}

export interface ShutdownState {
  inProgress: boolean;
}

export function registerLifecycleRoutes(
  app: FastifyInstance,
  database: AppDatabase,
  config: AppConfig,
  syncRuns: SyncRunManager,
  hooks?: LifecycleHooks,
  shutdownState: ShutdownState = { inProgress: false },
): void {
  app.withTypeProvider<ZodTypeProvider>().post(
    "/lifecycle",
    {
      schema: {
        tags: ["system"],
        body: lifecycleRequestSchema,
        response: { 202: lifecycleAcceptedSchema },
      },
    },
    async (request, reply): Promise<LifecycleAccepted> => {
      if (config.lifecycleControl === "off" || !hooks) {
        throw new HttpError(403, "LIFECYCLE_DISABLED", "当前运行环境未启用生命周期控制。");
      }
      if (
        config.lanAccess ||
        !isLoopbackAddress(request.ip) ||
        !isLoopbackHostHeader(request.headers.host)
      ) {
        throw new HttpError(403, "LIFECYCLE_LOCAL_ONLY", "仅允许在服务所在本机执行此操作。");
      }

      if (shutdownState.inProgress) {
        throw new HttpError(409, "LIFECYCLE_IN_PROGRESS", "服务已在停止或重启过程中。");
      }
      const { action, force = false } = request.body;
      if (action === "restart" && config.lifecycleControl !== "managed") {
        throw new HttpError(409, "LIFECYCLE_RESTART_UNSUPPORTED", "当前运行环境不支持重启服务。");
      }
      if (!force) {
        const busy = countActiveWork(database, syncRuns);
        if (hasBusyWork(busy)) {
          throw new HttpError(
            409,
            "LIFECYCLE_BUSY",
            "仍有运行中的任务，需要确认后才能停止或重启。",
            busy,
          );
        }
      }

      shutdownState.inProgress = true;
      reply.header("connection", "close");
      reply.code(202);
      reply.raw.once("finish", () => {
        setImmediate(() => {
          try {
            hooks.onShutdown(action);
          } catch (error) {
            app.log.error({ err: error }, "Lifecycle shutdown handler failed");
          }
        });
      });
      return { accepted: true, action };
    },
  );
}
