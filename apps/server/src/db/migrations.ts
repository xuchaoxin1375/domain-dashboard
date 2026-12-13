import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { AppDatabase } from "./client.js";

const moduleDir = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.resolve(moduleDir, "..", "..", "drizzle");

interface AppliedMigration {
  name: string;
  appliedAt: number;
}

function ensureLedger(database: AppDatabase): void {
  database.sqlite.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name TEXT PRIMARY KEY,
      applied_at INTEGER NOT NULL
    );
  `);
}

function appliedMigrations(database: AppDatabase): Set<string> {
  const rows = database.sqlite.prepare("SELECT name FROM schema_migrations").all() as Array<{
    name: string;
  }>;
  return new Set(rows.map((row) => row.name));
}

export function migrationFiles(): string[] {
  if (!fs.existsSync(migrationsDir)) {
    throw new Error(`Migrations directory not found: ${migrationsDir}`);
  }
  return fs
    .readdirSync(migrationsDir)
    .filter((file) => file.endsWith(".sql"))
    .sort();
}

export function runMigrations(database: AppDatabase): void {
  ensureLedger(database);
  const applied = appliedMigrations(database);
  for (const file of migrationFiles()) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
    const statements = sql
      .split("--> statement-breakpoint")
      .map((statement) => statement.trim())
      .filter((statement) => statement.length > 0);
    const apply = database.sqlite.transaction((statements: string[], name: string) => {
      for (const statement of statements) {
        database.sqlite.exec(statement);
      }
      database.sqlite
        .prepare("INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)")
        .run(name, Date.now());
    });
    apply(statements, file);
  }
}

export function appliedMigrationNames(database: AppDatabase): AppliedMigration[] {
  return database.sqlite
    .prepare("SELECT name, applied_at AS appliedAt FROM schema_migrations ORDER BY name")
    .all() as AppliedMigration[];
}
