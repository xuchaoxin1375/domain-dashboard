import fs from "node:fs";
import path from "node:path";
import compress from "@fastify/compress";
import cookie from "@fastify/cookie";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import session from "@fastify/session";
import staticPlugin from "@fastify/static";
import swagger from "@fastify/swagger";
import {
  createJsonSchemaTransform,
  hasZodFastifySchemaValidationErrors,
  serializerCompiler,
  validatorCompiler,
} from "@fastify/type-provider-zod";
import Fastify, { type FastifyInstance } from "fastify";
import { SyncRunManager } from "./accounts/sync-runs.js";
import { constantTimeEqual } from "./auth/csrf.js";
import { ensureOfflineSession, registerAuthRoutes, requireAuthenticated } from "./auth/routes.js";
import { SqliteSessionStore } from "./auth/session-store.js";
import type { AppConfig } from "./config.js";
import { type AppDatabase, closeDatabase, openDatabase } from "./db/client.js";
import { runMigrations } from "./db/migrations.js";
import { RegistryNameserverService } from "./domains/registry-nameservers.js";
import { errorBody, HttpError, sendError, validationErrorDetails } from "./http/errors.js";
import { decorateOpenApiDocument } from "./http/openapi.js";
import { recoverInterruptedBatchRuns } from "./nameservers/batches.js";
import { recoverInterruptedOperations } from "./nameservers/service.js";
import { registerAccountRoutes } from "./routes/accounts.js";
import { registerDomainRoutes } from "./routes/domains.js";
import { registerExportRoutes } from "./routes/export.js";
import { registerHealthRoutes } from "./routes/health.js";
import { registerImportRoutes } from "./routes/import.js";
import {
  countActiveWork,
  type LifecycleHooks,
  registerLifecycleRoutes,
  runtimeCapabilities,
  type ShutdownState,
} from "./routes/lifecycle.js";
import { APP_VERSION, registerMetaRoutes } from "./routes/meta.js";
import { registerNameserverRoutes } from "./routes/nameservers.js";
import { type OpsControlHooks, registerOpsRoutes } from "./routes/ops.js";
import { registerSettingsRoutes } from "./routes/settings.js";
import { registerStatsRoutes } from "./routes/stats.js";
import { registerSyncRunRoutes } from "./routes/sync-runs.js";
import { registerWhoisRoutes } from "./routes/whois.js";
import { seedMockData } from "./services/seed.js";
import { readWhoisConcurrency } from "./settings/service.js";
import { recoverInterruptedWhoisJobs, WhoisHistoryStore } from "./whois/history.js";
import { WhoisJobManager } from "./whois/jobs.js";
import { WhoisService } from "./whois/lookup.js";

const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const PUBLIC_API_PATHS = new Set([
  "/api/v1/auth/status",
  "/api/v1/auth/setup",
  "/api/v1/auth/login",
  "/api/v1/health",
]);
const OPS_CONTROL_PATHS = new Set(["/api/v1/system/ops/shutdown"]);

export interface RegisteredRoute {
  method: string | string[];
  url: string;
}

export interface BuildAppOptions {
  config: AppConfig;
  database?: AppDatabase;
  seed?: boolean;
  staticRoot?: string | null;
  lifecycle?: LifecycleHooks;
  opsControl?: OpsControlHooks;
  startedAt?: Date;
  serverBuildDir?: string;
  whoisService?: WhoisService;
  registryNameserverService?: RegistryNameserverService;
  /** 测试/契约检查用：路由注册时收到实际 method 与完整 URL。 */
  onRoute?: (route: RegisteredRoute) => void;
}

function pathnameOf(url: string): string {
  return new URL(url, "http://localhost").pathname;
}

export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  if (options.seed === true && !options.config.mockEnabled) {
    throw new Error("Mock 模式未开启，不能写入 Mock 种子数据。");
  }
  let database: AppDatabase;
  if (options.database) {
    database = options.database;
  } else {
    fs.mkdirSync(path.dirname(options.config.dbPath), { recursive: true });
    database = openDatabase(options.config.dbPath);
  }

  runMigrations(database);
  if (options.seed === true) seedMockData(database, options.config.masterKey);
  recoverInterruptedOperations(database);
  recoverInterruptedBatchRuns(database);
  recoverInterruptedWhoisJobs(database);

  const startedAt = options.startedAt ?? new Date();
  const staticRoot =
    options.staticRoot !== undefined ? options.staticRoot : options.config.staticRoot;
  const app = Fastify({
    logger: options.config.logger
      ? {
          level: process.env.LOG_LEVEL ?? "info",
          redact: [
            "req.headers.authorization",
            "req.headers.cookie",
            "req.headers['x-csrf-token']",
            "req.headers['x-ops-token']",
            "password",
            "token",
            "secret",
            "apiKey",
          ],
        }
      : false,
    bodyLimit: 1024 * 1024,
  });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  if (options.onRoute) {
    app.addHook("onRoute", (route) => {
      options.onRoute?.({ method: route.method, url: route.url });
    });
  }
  const jsonSchemaTransform = createJsonSchemaTransform({
    zodToJsonConfig: { target: "draft-2020-12" },
  });
  await app.register(swagger, {
    openapi: {
      openapi: "3.1.0",
      info: {
        title: "domain-dashboard API",
        version: APP_VERSION,
        description:
          "本地单用户域名控制台 API。契约真源为 packages/shared 的 Zod schema 与 ERROR_CODES；通用约定见 docs/design/api-contract.md。",
      },
      tags: [
        { name: "auth", description: "本地会话、首次设密与登录" },
        { name: "accounts", description: "注册商账号、连接测试、账单与导入" },
        { name: "domains", description: "域名列表、详情、匹配与统计" },
        { name: "export", description: "域名 CSV/XLSX 导出" },
        { name: "nameservers", description: "NS 预览、执行、批次与操作审计" },
        { name: "whois", description: "注册局 WHOIS/RDAP 查询与历史" },
        { name: "sync-runs", description: "服务端账号同步任务" },
        { name: "settings", description: "应用设置与账号配置目录" },
        { name: "system", description: "生命周期、运维与健康检查" },
      ],
    },
    transform: (document) => {
      const transformed = jsonSchemaTransform(document);
      // 前缀插件中的 "/" 路由会生成带尾斜杠的 url；Fastify 同时接受无尾斜杠地址，
      // 对外契约统一使用无尾斜杠路径，避免文档出现重复/不一致路径。
      if (
        typeof transformed.url === "string" &&
        transformed.url.length > 1 &&
        transformed.url.endsWith("/")
      ) {
        return { ...transformed, url: transformed.url.replace(/\/+$/, "") };
      }
      return transformed;
    },
  });

  await app.register(cookie, { secret: options.config.sessionSecret });
  await app.register(compress, {
    global: true,
    threshold: 1024,
    encodings: ["gzip"],
  });
  await app.register(session, {
    cookieName: "dd_session",
    secret: options.config.sessionSecret,
    store: new SqliteSessionStore(database),
    saveUninitialized: false,
    rolling: false,
    cookie: {
      httpOnly: true,
      sameSite: "strict",
      path: "/",
      secure: false,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    },
  });
  await app.register(rateLimit, { global: true, max: 300, timeWindow: "1 minute" });
  await app.register(helmet, {
    strictTransportSecurity: options.config.lanAccess ? false : undefined,
    crossOriginOpenerPolicy: options.config.lanAccess ? false : undefined,
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:"],
        connectSrc: ["'self'"],
        fontSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        ...(options.config.lanAccess ? { upgradeInsecureRequests: null } : {}),
      },
    },
  });

  app.addHook("onRequest", async (request, reply) => {
    const pathname = pathnameOf(request.url);
    if (!pathname.startsWith("/api/v1")) return;
    if (PUBLIC_API_PATHS.has(pathname) || OPS_CONTROL_PATHS.has(pathname)) return;

    const token =
      options.config.authMode === "off"
        ? await ensureOfflineSession(request)
        : requireAuthenticated(request);
    if (WRITE_METHODS.has(request.method)) {
      const header = request.headers["x-csrf-token"];
      if (typeof header !== "string" || !constantTimeEqual(header, token)) {
        return sendError(reply, 403, "CSRF_INVALID", "Invalid or missing CSRF token.");
      }
    }
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof HttpError) {
      return sendError(reply, error.statusCode, error.code, error.message, error.details);
    }
    if (hasZodFastifySchemaValidationErrors(error)) {
      return sendError(
        reply,
        400,
        "VALIDATION_ERROR",
        "Invalid request parameters.",
        validationErrorDetails(error.validation),
      );
    }
    if (error && typeof error === "object" && "issues" in error) {
      return sendError(reply, 400, "VALIDATION_ERROR", "Invalid request parameters.", error.issues);
    }
    if (error && typeof error === "object" && "statusCode" in error) {
      const statusCode = (error as { statusCode?: unknown }).statusCode;
      const message = error instanceof Error && error.message ? error.message : undefined;
      if (statusCode === 429) {
        return sendError(
          reply,
          429,
          "RATE_LIMITED",
          message ?? "Too many requests. Please try again later.",
        );
      }
      if (statusCode === 400) {
        return sendError(reply, 400, "VALIDATION_ERROR", message ?? "Invalid request parameters.");
      }
    }
    request.log.error({ err: error }, "Unhandled request error");
    return sendError(reply, 500, "INTERNAL", "Unexpected server error.");
  });

  app.get("/api/v1/openapi.json", { schema: { hide: true } as never }, async (_request, reply) => {
    reply.header("cache-control", "no-store");
    return decorateOpenApiDocument(app.swagger() as Record<string, unknown>);
  });

  const syncRuns = new SyncRunManager(database, options.config, {
    onError: (error, runId) => app.log.error({ err: error, runId }, "Sync run failed unexpectedly"),
  });
  const whoisService = options.whoisService ?? new WhoisService();
  const registryNameservers =
    options.registryNameserverService ?? new RegistryNameserverService(database, whoisService);
  const whoisHistory = new WhoisHistoryStore(database);
  const whoisJobs = new WhoisJobManager(whoisService, {
    concurrencyProvider: () => readWhoisConcurrency(database),
    history: whoisHistory,
    onHistoryError: (error, jobId) => {
      app.log.warn({ err: error, jobId }, "Failed to persist WHOIS query history");
    },
  });
  if (options.lifecycle) {
    options.lifecycle.getBusyDetails = () => countActiveWork(database, syncRuns);
  }
  const runtime = runtimeCapabilities(options.config, Boolean(options.lifecycle));
  const shutdownState: ShutdownState = { inProgress: false };
  await app.register(
    async (instance) => {
      registerAuthRoutes(
        instance,
        database,
        options.config.authMode,
        options.config.lanAccess,
        runtime,
      );
    },
    { prefix: "/api/v1/auth" },
  );
  await app.register(
    async (instance) => {
      registerLifecycleRoutes(
        instance,
        database,
        options.config,
        syncRuns,
        options.lifecycle,
        shutdownState,
      );
    },
    { prefix: "/api/v1/system" },
  );
  const opsControl = options.opsControl;
  if (opsControl) {
    await app.register(
      async (instance) => {
        registerOpsRoutes(instance, database, syncRuns, opsControl, shutdownState);
      },
      { prefix: "/api/v1/system/ops" },
    );
  }
  await app.register(
    async (instance) => {
      registerAccountRoutes(instance, database, options.config, syncRuns);
    },
    { prefix: "/api/v1/accounts" },
  );
  await app.register(
    async (instance) => {
      registerImportRoutes(instance, database, options.config, syncRuns);
    },
    { prefix: "/api/v1/import" },
  );
  await app.register(
    async (instance) => {
      registerDomainRoutes(instance, database, options.config, registryNameservers);
    },
    { prefix: "/api/v1/domains" },
  );
  await app.register(
    async (instance) => {
      registerStatsRoutes(instance, database);
    },
    { prefix: "/api/v1/stats" },
  );
  await app.register(
    async (instance) => {
      registerExportRoutes(instance, database, options.config);
    },
    { prefix: "/api/v1/export" },
  );
  await app.register(
    async (instance) => {
      registerMetaRoutes(instance, database, options.config);
    },
    { prefix: "/api/v1/meta" },
  );
  await app.register(
    async (instance) => {
      registerSettingsRoutes(instance, database, options.config);
    },
    { prefix: "/api/v1/settings" },
  );
  await app.register(
    async (instance) => {
      registerHealthRoutes(instance, database, startedAt, options.serverBuildDir, staticRoot);
    },
    { prefix: "/api/v1/health" },
  );
  await app.register(
    async (instance) => {
      registerSyncRunRoutes(instance, syncRuns);
    },
    { prefix: "/api/v1/sync-runs" },
  );
  await app.register(
    async (instance) => {
      registerNameserverRoutes(instance, database, options.config);
    },
    { prefix: "/api/v1" },
  );
  await app.register(
    async (instance) => {
      registerWhoisRoutes(
        instance,
        database,
        whoisService,
        whoisJobs,
        whoisHistory,
        registryNameservers,
      );
    },
    { prefix: "/api/v1" },
  );

  app.all("/api", { schema: { hide: true } as never }, (_request, reply) =>
    sendError(reply, 404, "NOT_FOUND", "Endpoint not found."),
  );
  app.all("/api/*", { schema: { hide: true } as never }, (_request, reply) =>
    sendError(reply, 404, "NOT_FOUND", "Endpoint not found."),
  );

  if (staticRoot && fs.existsSync(staticRoot)) {
    await app.register(staticPlugin, {
      root: staticRoot,
      wildcard: true,
      index: ["index.html"],
      decorateReply: false,
    });
  }

  app.setNotFoundHandler((request, reply) => {
    if (request.url.startsWith("/api")) {
      // 未注册 API 路径统一返回错误信封；404 路径不会进入 OpenAPI。
      return sendError(reply, 404, "NOT_FOUND", "Endpoint not found.");
    }
    if (staticRoot && fs.existsSync(path.join(staticRoot, "index.html"))) {
      const pathname = pathnameOf(request.url);
      if (!path.extname(pathname)) {
        return reply
          .header("cache-control", "no-store")
          .type("text/html")
          .send(fs.readFileSync(path.join(staticRoot, "index.html")));
      }
    }
    return reply.code(404).send(errorBody("NOT_FOUND", "Not found."));
  });

  app.addHook("onClose", async () => {
    await whoisJobs.dispose();
    await syncRuns.dispose();
    if (!options.database) closeDatabase(database);
  });

  return app;
}
