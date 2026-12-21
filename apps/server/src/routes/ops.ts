import {
  type OpsShutdownAccepted,
  opsShutdownAcceptedSchema,
  opsShutdownRequestSchema,
} from "@domain-dashboard/shared";
import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import type { FastifyInstance } from "fastify";
import type { SyncRunManager } from "../accounts/sync-runs.js";
import { constantTimeEqual } from "../auth/csrf.js";
import type { AppDatabase } from "../db/client.js";
import { HttpError } from "../http/errors.js";
import { optionalJsonBody } from "../http/schemas.js";
import { isSameHostRequest } from "../network/local.js";
import { countActiveWork, hasBusyWork, type ShutdownState } from "./lifecycle.js";

export interface OpsControlHooks {
  token: string;
  onShutdown: () => void;
}

export function registerOpsRoutes(
  app: FastifyInstance,
  database: AppDatabase,
  syncRuns: SyncRunManager,
  hooks: OpsControlHooks,
  shutdownState: ShutdownState = { inProgress: false },
): void {
  app.withTypeProvider<ZodTypeProvider>().post(
    "/shutdown",
    {
      logLevel: "warn",
      schema: {
        tags: ["system"],
        body: optionalJsonBody(opsShutdownRequestSchema),
        response: { 202: opsShutdownAcceptedSchema },
      },
    },
    async (request, reply): Promise<OpsShutdownAccepted> => {
      reply.header("cache-control", "no-store");
      if (
        !isSameHostRequest({
          remoteAddress: request.ip,
          localAddress: request.socket.localAddress,
          hostHeader: request.headers.host,
        })
      ) {
        throw new HttpError(403, "OPS_LOCAL_ONLY", "仅允许在服务所在本机执行运维关闭。");
      }
      const provided = request.headers["x-ops-token"];
      if (
        typeof provided !== "string" ||
        provided.length === 0 ||
        !constantTimeEqual(provided, hooks.token)
      ) {
        throw new HttpError(401, "OPS_AUTH_REQUIRED", "缺少或无效的本机运维令牌。");
      }
      if (shutdownState.inProgress) {
        throw new HttpError(409, "OPS_IN_PROGRESS", "服务已在停止过程中。");
      }
      const busy = countActiveWork(database, syncRuns);
      if (hasBusyWork(busy)) {
        if (!request.body.force) {
          throw new HttpError(409, "OPS_BUSY", "仍有运行中的任务，需要显式强制才能停止。", busy);
        }
        request.log.warn({ busy }, "Local ops shutdown forced with active work");
      }
      shutdownState.inProgress = true;
      reply.header("connection", "close");
      reply.code(202);
      reply.raw.once("finish", () => {
        setImmediate(() => {
          try {
            hooks.onShutdown();
          } catch (error) {
            app.log.error({ err: error }, "Ops shutdown handler failed");
          }
        });
      });
      return { accepted: true };
    },
  );
}
