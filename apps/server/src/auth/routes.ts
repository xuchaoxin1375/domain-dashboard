import { randomBytes } from "node:crypto";
import rateLimit from "@fastify/rate-limit";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { AppDatabase } from "../db/client.js";
import { getSetting, setSetting } from "../db/settings.js";
import { HttpError } from "../http/errors.js";
import { hashPassword, passwordProblem, verifyPassword } from "./password.js";

interface SessionWithCsrf {
  csrfToken?: string;
}

function sessionData(request: FastifyRequest): SessionWithCsrf {
  return request.session as unknown as SessionWithCsrf;
}

function readPassword(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const password = (body as { password?: unknown }).password;
  return typeof password === "string" ? password : null;
}

export function registerAuthRoutes(app: FastifyInstance, database: AppDatabase): void {
  app.register(rateLimit, {
    max: 30,
    timeWindow: "1 minute",
    global: true,
  });

  app.get("/status", async (request) => {
    return {
      setupRequired: !getSetting(database, "auth.password_hash"),
      authenticated: Boolean(sessionData(request).csrfToken),
    };
  });

  app.post("/setup", async (request, reply) => {
    const password = readPassword(request.body);
    if (password === null) {
      throw new HttpError(400, "INVALID_INPUT", "A password is required.");
    }
    const problem = passwordProblem(password);
    if (problem) throw new HttpError(400, "INVALID_INPUT", problem);
    if (getSetting(database, "auth.password_hash")) {
      throw new HttpError(409, "CONFLICT", "A password has already been configured.");
    }

    setSetting(database, "auth.password_hash", hashPassword(password));
    sessionData(request).csrfToken = randomBytes(32).toString("base64url");
    await request.session.save();
    return reply.code(201).send({ ok: true });
  });

  app.post("/login", async (request) => {
    const password = readPassword(request.body);
    const stored = getSetting(database, "auth.password_hash");
    if (password === null || !stored || !verifyPassword(password, stored)) {
      throw new HttpError(401, "UNAUTHORIZED", "Incorrect password.");
    }

    sessionData(request).csrfToken = randomBytes(32).toString("base64url");
    await request.session.save();
    return { ok: true };
  });

  app.post("/logout", async (request, reply) => {
    await request.session.destroy();
    return reply.code(204).send();
  });

  app.get("/me", async (request) => {
    const session = sessionData(request);
    if (!session.csrfToken) {
      throw new HttpError(401, "UNAUTHORIZED", "Not authenticated.");
    }
    return { authenticated: true, csrfToken: session.csrfToken };
  });
}
