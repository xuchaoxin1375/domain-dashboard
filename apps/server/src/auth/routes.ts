import { randomBytes } from "node:crypto";
import {
  type AuthSession,
  type AuthStatus,
  authSessionSchema,
  authStatusSchema,
  loginRequestSchema,
  type RuntimeCapabilities,
  setupRequestSchema,
} from "@domain-dashboard/shared";
import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { AuthMode } from "../config.js";
import type { AppDatabase } from "../db/client.js";
import { getSetting, setSetting } from "../db/settings.js";
import { HttpError } from "../http/errors.js";
import { isLoopbackAddress } from "../network/local.js";
import { hashPassword, passwordProblem, verifyPassword } from "./password.js";

interface SessionWithCsrf {
  csrfToken?: string;
  authenticated?: boolean;
}

export const LOCAL_USER = { id: "local", label: "本地管理员" };

export function sessionData(request: FastifyRequest): SessionWithCsrf {
  return request.session as unknown as SessionWithCsrf;
}

function canSetInitialPassword(request: FastifyRequest, lanAccess: boolean): boolean {
  return !lanAccess || isLoopbackAddress(request.ip);
}

export function requireAuthenticated(request: FastifyRequest): string {
  const session = sessionData(request);
  if (session.authenticated !== true || !session.csrfToken) {
    throw new HttpError(401, "AUTH_REQUIRED", "Authentication required.");
  }
  return session.csrfToken;
}

export async function ensureOfflineSession(request: FastifyRequest): Promise<string> {
  const session = sessionData(request);
  let changed = false;
  if (!session.csrfToken) {
    session.csrfToken = randomBytes(32).toString("base64url");
    changed = true;
  }
  if (session.authenticated !== true) {
    session.authenticated = true;
    changed = true;
  }
  if (changed) await request.session.save();
  return session.csrfToken;
}

function sessionResponse(token: string): AuthSession {
  return { user: LOCAL_USER, csrfToken: token };
}

export function registerAuthRoutes(
  app: FastifyInstance,
  database: AppDatabase,
  authMode: AuthMode,
  lanAccess: boolean,
  runtime: RuntimeCapabilities,
): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    "/status",
    { schema: { tags: ["auth"], response: { 200: authStatusSchema } } },
    async (request): Promise<AuthStatus> => {
      if (authMode === "off") {
        return {
          authMode,
          lanAccess,
          setupRequired: false,
          setupAllowed: false,
          authenticated: true,
          user: LOCAL_USER,
          csrfToken: await ensureOfflineSession(request),
          runtime,
        };
      }

      const setupRequired = !getSetting(database, "auth.password_hash");
      const session = sessionData(request);
      const authenticated = session.authenticated === true && Boolean(session.csrfToken);
      return {
        authMode,
        lanAccess,
        setupRequired,
        setupAllowed: setupRequired ? canSetInitialPassword(request, lanAccess) : false,
        authenticated,
        user: authenticated ? LOCAL_USER : null,
        ...(authenticated && session.csrfToken ? { csrfToken: session.csrfToken } : {}),
        runtime,
      };
    },
  );

  typed.post(
    "/setup",
    {
      schema: {
        tags: ["auth"],
        body: setupRequestSchema,
        response: { 201: authSessionSchema },
      },
    },
    async (request, reply) => {
      if (authMode === "off") {
        throw new HttpError(
          409,
          "AUTH_DISABLED",
          "Password authentication is disabled for this local instance.",
        );
      }
      if (getSetting(database, "auth.password_hash")) {
        throw new HttpError(409, "SETUP_ALREADY_COMPLETED", "Setup has already been completed.");
      }
      if (!canSetInitialPassword(request, lanAccess)) {
        const localPort =
          request.socket.localPort && request.socket.localPort > 0
            ? request.socket.localPort
            : 8765;
        throw new HttpError(
          403,
          "SETUP_LOCAL_ONLY",
          `首次设置只能在服务器本机打开 http://127.0.0.1:${localPort}/ 完成。`,
        );
      }
      const problem = passwordProblem(request.body.password);
      if (problem) throw new HttpError(400, "VALIDATION_ERROR", problem);
      setSetting(database, "auth.password_hash", hashPassword(request.body.password));
      const token = randomBytes(32).toString("base64url");
      const session = sessionData(request);
      session.csrfToken = token;
      session.authenticated = true;
      await request.session.save();
      return reply.code(201).send(sessionResponse(token));
    },
  );

  typed.post(
    "/login",
    {
      config: { rateLimit: { max: 5, timeWindow: "1 minute" } },
      schema: {
        tags: ["auth"],
        body: loginRequestSchema,
        response: { 200: authSessionSchema },
      },
    },
    async (request) => {
      if (authMode === "off") {
        throw new HttpError(
          409,
          "AUTH_DISABLED",
          "Password authentication is disabled for this local instance.",
        );
      }
      const stored = getSetting(database, "auth.password_hash");
      if (!stored || !verifyPassword(request.body.password, stored)) {
        throw new HttpError(401, "INVALID_CREDENTIALS", "Incorrect password.");
      }
      const token = randomBytes(32).toString("base64url");
      const session = sessionData(request);
      session.csrfToken = token;
      session.authenticated = true;
      await request.session.save();
      return sessionResponse(token);
    },
  );

  typed.post(
    "/logout",
    { schema: { tags: ["auth"], response: { 204: z.undefined() } } },
    async (request, reply) => {
      await request.session.destroy();
      return reply.code(204).send();
    },
  );

  typed.get(
    "/me",
    { schema: { tags: ["auth"], response: { 200: authSessionSchema } } },
    async (request) => {
      const token =
        authMode === "off" ? await ensureOfflineSession(request) : requireAuthenticated(request);
      return sessionResponse(token);
    },
  );
}
