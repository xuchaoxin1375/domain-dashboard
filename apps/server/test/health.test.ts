import { describe, expect, it } from "vitest";
import { createTestApp } from "./helpers.js";

describe("health endpoint", () => {
  it("reports the process, database, and provider mode", async () => {
    const context = await createTestApp();
    try {
      const response = await context.app.inject({ method: "GET", url: "/api/v1/health" });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({
        status: "ok",
        version: "0.1.0",
        database: { open: true, journalMode: "wal" },
        providers: { mock: true, real: false },
      });
    } finally {
      await context.close();
    }
  });
});
