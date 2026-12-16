import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";

const testDir = path.dirname(fileURLToPath(import.meta.url));
const migrationPath = path.resolve(testDir, "../drizzle/0005_account_origin.sql");

describe("account origin migration", () => {
  it("backfills existing live accounts as config while new rows default to manual", () => {
    const db = new Database(":memory:");
    db.exec(`
      CREATE TABLE provider_accounts (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL DEFAULT 'mock'
      );
    `);
    db.prepare("INSERT INTO provider_accounts (id, kind) VALUES (?, ?)").run("live-1", "live");
    db.prepare("INSERT INTO provider_accounts (id, kind) VALUES (?, ?)").run("mock-1", "mock");

    const sql = readFileSync(migrationPath, "utf8");
    for (const statement of sql
      .split("--> statement-breakpoint")
      .map((part) => part.trim())
      .filter(Boolean)) {
      db.exec(statement);
    }

    const rows = db
      .prepare("SELECT id, kind, origin FROM provider_accounts ORDER BY id")
      .all() as Array<{ id: string; kind: string; origin: string }>;
    expect(rows).toEqual([
      { id: "live-1", kind: "live", origin: "config" },
      { id: "mock-1", kind: "mock", origin: "manual" },
    ]);

    db.prepare("INSERT INTO provider_accounts (id, kind) VALUES (?, ?)").run("manual-1", "live");
    const inserted = db
      .prepare("SELECT origin FROM provider_accounts WHERE id = ?")
      .get("manual-1") as { origin: string };
    expect(inserted.origin).toBe("manual");
    db.close();
  });
});
