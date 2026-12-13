import { randomBytes } from "node:crypto";
import {
  type AuthSession,
  type AuthStatus,
  loginRequestSchema,
  setupRequestSchema,
} from "@domain-dashboard/shared";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { AuthMode } from "../config.js";
import type { AppDatabase } from "../db/client.js";
import { getSetting, setSetting } from "../db/settings.js";
import { HttpError } from "../http/errors.js";
import { hashPassword, passwordProblem, verifyPassword } from "./password.js";

interface SessionWithCsrf {
  csrfToken?: string;
}

export const LOCAL_USER = { id: "local", label: "本地管理员" };

export function sessionData(request: FastifyRequest): SessionWithCsrf {
  return request.session as unknown as SessionWithCsrf;
}

export function requireAuthenticated(request: FastifyRequest): string {
  const token = sessionData(request).csrfToken;
  if (!token) throw new HttpError(401, "AUTH_REQUIRED", "Authentication required.");
  return token;
}

export async function ensureOfflineSession(request: FastifyRequest): Promise<string> {
  const session = sessionData(request);
  if (!session.csrfToken) {
    session.csrfToken = randomBytes(32).toString("base64url");
    await request.session.save();
  }
  return session.csrfToken;
}

function sessionResponse(token: string): AuthSession {
  return { user: LOCAL_USER, csrfToken: token };
}

export function registerAuthRoutes(
  app: FastifyInstance,
  database: AppDatabase,
  authMode: AuthMode,
): void {
  app.get("/status", async (request): Promise<AuthStatus> => {
    if (authMode === "off") {
      return {
        authMode,
        setupRequired: false,
        authenticated: true,
        user: LOCAL_USER,
        csrfToken: await ensureOfflineSession(request),
      };
    }

    const token = sessionData(request).csrfToken;
    return {
      authMode,
      setupRequired: !getSetting(database, "auth.password_hash"),
      authenticated: Boolean(token),
      user: token ? LOCAL_USER : null,
      ...(token ? { csrfToken: token } : {}),
    };
  });

  app.post("/setup", async (request, reply) => {
    if (authMode === "off") {
      throw new HttpError(
        409,
        "AUTH_DISABLED",
        "Password authentication is disabled for this local instance.",
      );
    }
    const parsed = setupRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new HttpError(400, "VALIDATION_ERROR", "Invalid password.", parsed.error.issues);
    }
    const problem = passwordProblem(parsed.data.password);
    if (problem) throw new HttpError(400, "VALIDATION_ERROR", problem);
    if (getSetting(database, "auth.password_hash")) {
      throw new HttpError(409, "SETUP_ALREADY_COMPLETED", "Setup has already been completed.");
    }
    setSetting(database, "auth.password_hash", hashPassword(parsed.data.password));
    const token = randomBytes(32).toString("base64url");
    sessionData(request).csrfToken = token;
    await request.session.save();
    return reply.code(201).send(sessionResponse(token));
  });

  app.post(
    "/login",
    { config: { rateLimit: { max: 5, timeWindow: "1 minute" } } },
    async (request) => {
      if (authMode === "off") {
        throw new HttpError(
          409,
          "AUTH_DISABLED",
          "Password authentication is disabled for this local instance.",
        );
      }
      const parsed = loginRequestSchema.safeParse(request.body);
      if (!parsed.success) {
        throw new HttpError(401, "INVALID_CREDENTIALS", "Incorrect password.");
      }
      const stored = getSetting(database, "auth.password_hash");
      if (!stored || !verifyPassword(parsed.data.password, stored)) {
        throw new HttpError(401, "INVALID_CREDENTIALS", "Incorrect password.");
      }
      const token = randomBytes(32).toString("base64url");
      sessionData(request).csrfToken = token;
      await request.session.save();
      return sessionResponse(token);
    },
  );

  app.post("/logout", async (request, reply) => {
    await request.session.destroy();
    return reply.code(204).send();
  });

  app.get("/me", async (request) => {
    const token =
      authMode === "off" ? await ensureOfflineSession(request) : requireAuthenticated(request);
    return sessionResponse(token);
  });
}
