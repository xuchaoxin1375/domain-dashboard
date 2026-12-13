import { describe, expect, it } from "vitest";
import { cookieFrom, createTestApp } from "./helpers.js";

const PASSWORD = "correct horse battery staple";

async function setupAndSession(app: Awaited<ReturnType<typeof createTestApp>>["app"]) {
  const setup = await app.inject({
    method: "POST",
    url: "/api/v1/auth/setup",
    headers: { "content-type": "application/json" },
    payload: { password: PASSWORD },
  });
  expect(setup.statusCode).toBe(201);
  return cookieFrom(setup);
}

describe("authentication", () => {
  it("requires setup, creates a session, and rejects invalid input", async () => {
    const context = await createTestApp();
    try {
      const initial = await context.app.inject({ method: "GET", url: "/api/v1/auth/status" });
      expect(initial.statusCode).toBe(200);
      expect(initial.json()).toEqual({ setupRequired: true, authenticated: false });

      const short = await context.app.inject({
        method: "POST",
        url: "/api/v1/auth/setup",
        headers: { "content-type": "application/json" },
        payload: { password: "short" },
      });
      expect(short.statusCode).toBe(400);
      expect(short.json()).toMatchObject({ error: { code: "INVALID_INPUT" } });

      const cookie = await setupAndSession(context.app);
      const status = await context.app.inject({
        method: "GET",
        url: "/api/v1/auth/status",
        headers: { cookie },
      });
      expect(status.json()).toEqual({ setupRequired: false, authenticated: true });

      const duplicate = await context.app.inject({
        method: "POST",
        url: "/api/v1/auth/setup",
        headers: { "content-type": "application/json" },
        payload: { password: PASSWORD },
      });
      expect(duplicate.statusCode).toBe(409);
      expect(duplicate.json()).toMatchObject({ error: { code: "CONFLICT" } });
    } finally {
      await context.close();
    }
  });

  it("logs in, exposes a CSRF token, and protects logout", async () => {
    const context = await createTestApp();
    try {
      const cookie = await setupAndSession(context.app);
      const me = await context.app.inject({
        method: "GET",
        url: "/api/v1/auth/me",
        headers: { cookie },
      });
      expect(me.statusCode).toBe(200);
      const token = me.json<{ csrfToken: string }>().csrfToken;
      expect(token.length).toBeGreaterThan(20);

      const withoutToken = await context.app.inject({
        method: "POST",
        url: "/api/v1/auth/logout",
        headers: { cookie },
      });
      expect(withoutToken.statusCode).toBe(403);
      expect(withoutToken.json()).toMatchObject({ error: { code: "CSRF_INVALID" } });

      const logout = await context.app.inject({
        method: "POST",
        url: "/api/v1/auth/logout",
        headers: { cookie, "x-csrf-token": token },
      });
      expect(logout.statusCode).toBe(204);
      const after = await context.app.inject({
        method: "GET",
        url: "/api/v1/auth/status",
        headers: { cookie },
      });
      expect(after.json()).toEqual({ setupRequired: false, authenticated: false });
    } finally {
      await context.close();
    }
  });

  it("rejects an incorrect password and accepts the correct one", async () => {
    const context = await createTestApp();
    try {
      await setupAndSession(context.app);
      const wrong = await context.app.inject({
        method: "POST",
        url: "/api/v1/auth/login",
        headers: { "content-type": "application/json" },
        payload: { password: "not the password" },
      });
      expect(wrong.statusCode).toBe(401);
      expect(wrong.json()).toMatchObject({ error: { code: "UNAUTHORIZED" } });

      const login = await context.app.inject({
        method: "POST",
        url: "/api/v1/auth/login",
        headers: { "content-type": "application/json" },
        payload: { password: PASSWORD },
      });
      expect(login.statusCode).toBe(200);
      expect(login.headers["set-cookie"]).toBeDefined();
    } finally {
      await context.close();
    }
  });
});
