import fs from "node:fs";
import path from "node:path";
import type { HealthStatus } from "@domain-dashboard/shared";
import { healthSchema } from "@domain-dashboard/shared";
import type { FastifyInstance } from "fastify";
import { repoRoot } from "../config.js";
import type { AppDatabase } from "../db/client.js";

const DEFAULT_SERVER_BUILD_DIR = path.join(repoRoot, "apps", "server", "dist");

export function hasNewerBuildArtifacts(buildDir: string, startedAtMs: number): boolean {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(buildDir, { withFileTypes: true });
  } catch {
    return false;
  }
  for (const entry of entries) {
    const entryPath = path.join(buildDir, entry.name);
    if (entry.isDirectory()) {
      if (hasNewerBuildArtifacts(entryPath, startedAtMs)) return true;
      continue;
    }
    if (!entry.isFile()) continue;
    try {
      if (fs.statSync(entryPath).mtimeMs > startedAtMs) return true;
    } catch {
      // Ignore entries removed while a build is running.
    }
  }
  return false;
}

export function registerHealthRoutes(
  app: FastifyInstance,
  database: AppDatabase,
  startedAt: Date,
  buildDir = DEFAULT_SERVER_BUILD_DIR,
): void {
  app.get("/", async (): Promise<HealthStatus> => {
    database.sqlite.prepare("SELECT 1").get();
    return healthSchema.parse({
      status: "ok",
      service: "domain-dashboard",
      version: "0.2.1",
      database: "ok",
      uptimeSeconds: Math.max(0, Math.round((Date.now() - startedAt.getTime()) / 1000)),
      startedAt: startedAt.toISOString(),
      buildChanged: hasNewerBuildArtifacts(buildDir, startedAt.getTime()),
    });
  });
}
