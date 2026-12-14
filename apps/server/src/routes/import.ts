import {
  spaceshipImportApplyResultSchema,
  spaceshipImportListSchema,
  spaceshipImportRowRequestSchema,
  spaceshipImportTestResultSchema,
} from "@domain-dashboard/shared";
import { and, eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { accountSummary, createLiveAccount } from "../accounts/live.js";
import type { AppConfig } from "../config.js";
import type { AppDatabase } from "../db/client.js";
import { providerAccounts } from "../db/schema.js";
import { HttpError } from "../http/errors.js";
import { readSpaceshipConfig, type SpaceshipConfigRow } from "../import/spaceship-config.js";
import { createProvider } from "../providers/index.js";

function configRows(config: AppConfig): SpaceshipConfigRow[] {
  try {
    return readSpaceshipConfig(config.spaceshipConfigPath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new HttpError(404, "CONFIG_NOT_FOUND", `配置文件不存在：${config.spaceshipConfigPath}`);
    }
    throw new HttpError(
      422,
      "CONFIG_INVALID",
      error instanceof Error ? error.message : "配置文件无效。",
    );
  }
}

function findRow(rows: SpaceshipConfigRow[], row: number): SpaceshipConfigRow {
  const found = rows.find((item) => item.row === row);
  if (!found) throw new HttpError(404, "IMPORT_ROW_NOT_FOUND", `配置文件中没有第 ${row} 行。`);
  return found;
}

function existingLiveAccount(database: AppDatabase, label: string) {
  return database.db
    .select()
    .from(providerAccounts)
    .where(and(eq(providerAccounts.kind, "live"), eq(providerAccounts.label, label)))
    .get();
}

export function registerImportRoutes(
  app: FastifyInstance,
  database: AppDatabase,
  config: AppConfig,
): void {
  app.get("/spaceship/accounts", async () => {
    const rows = configRows(config);
    const existing = new Set(
      database.db
        .select({ label: providerAccounts.label })
        .from(providerAccounts)
        .where(eq(providerAccounts.kind, "live"))
        .all()
        .map((row) => row.label),
    );
    return spaceshipImportListSchema.parse({
      path: config.spaceshipConfigPath,
      items: rows.map((row) => ({
        row: row.row,
        label: row.label,
        existing: existing.has(row.label),
        hasCredentials: Boolean(row.apiKey && row.apiSecret),
      })),
    });
  });

  app.post("/spaceship/test", async (request) => {
    const parsed = spaceshipImportRowRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new HttpError(400, "VALIDATION_ERROR", "Invalid import row.", parsed.error.issues);
    }
    const row = findRow(configRows(config), parsed.data.row);
    if (!row.apiKey || !row.apiSecret) {
      throw new HttpError(422, "CREDENTIALS_REQUIRED", "该行缺少 API Key 或 API Secret。");
    }
    const adapter = createProvider("spaceship", "live");
    const started = Date.now();
    const result = await adapter.testConnection({
      accountId: "import-probe",
      provider: "spaceship",
      mode: "read_only",
      credentials: { apiKey: row.apiKey, apiSecret: row.apiSecret },
      now: new Date(),
    });
    return spaceshipImportTestResultSchema.parse({
      ok: result.ok,
      total: result.total ?? null,
      latencyMs: Date.now() - started,
      message: result.message,
    });
  });

  app.post("/spaceship/apply", async (request, reply) => {
    const parsed = spaceshipImportRowRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new HttpError(400, "VALIDATION_ERROR", "Invalid import row.", parsed.error.issues);
    }
    const row = findRow(configRows(config), parsed.data.row);
    if (!row.apiKey || !row.apiSecret) {
      throw new HttpError(422, "CREDENTIALS_REQUIRED", "该行缺少 API Key 或 API Secret。");
    }
    if (row.label.trim().length === 0 || row.label.length > 80) {
      throw new HttpError(422, "CONFIG_INVALID", "账号标签为空或超过 80 字符。");
    }

    const existing = existingLiveAccount(database, row.label);
    if (existing) {
      return spaceshipImportApplyResultSchema.parse({
        account: accountSummary(database, existing.id),
        skipped: true,
        syncError: null,
      });
    }

    const result = await createLiveAccount(database, config, {
      provider: "spaceship",
      label: row.label,
      mode: "read_only",
      credentials: { apiKey: row.apiKey, apiSecret: row.apiSecret },
    });
    request.log.info(
      { accountId: result.account.id, row: row.row, syncError: result.syncError },
      "Spaceship config row imported",
    );
    return reply.code(201).send(
      spaceshipImportApplyResultSchema.parse({
        account: result.account,
        skipped: false,
        syncError: result.syncError,
      }),
    );
  });
}
