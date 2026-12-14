import {
  accountImportApplyResultSchema,
  accountImportListSchema,
  accountImportRowRequestSchema,
  accountImportTestResultSchema,
  spaceshipImportApplyResultSchema,
  spaceshipImportListSchema,
  spaceshipImportRowRequestSchema,
  spaceshipImportTestResultSchema,
} from "@domain-dashboard/shared";
import { and, eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import {
  accountSummary,
  createLiveAccount,
  updateLiveAccountCredentials,
} from "../accounts/live.js";
import { listAccountRows } from "../accounts/repository.js";
import type { AppConfig } from "../config.js";
import type { AppDatabase } from "../db/client.js";
import { providerAccounts } from "../db/schema.js";
import { HttpError } from "../http/errors.js";
import {
  AccountImportError,
  type ExistingImportAccount,
  publicImportFile,
  readImportDirectory,
  readImportRow,
} from "../import/account-directory.js";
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

function existingImportAccounts(database: AppDatabase): ExistingImportAccount[] {
  return listAccountRows(database).map((row) => ({
    id: row.id,
    providerId: row.providerId,
    kind: row.kind,
    label: row.label,
    mode: row.mode,
  }));
}

function importHttpError(error: unknown): never {
  if (error instanceof AccountImportError) {
    const status =
      error.code === "CONFIG_NOT_FOUND" || error.code === "IMPORT_FILE_NOT_FOUND"
        ? 404
        : error.code === "CONFIG_CHANGED"
          ? 409
          : 422;
    throw new HttpError(status, error.code, error.message);
  }
  throw error;
}

export function registerImportRoutes(
  app: FastifyInstance,
  database: AppDatabase,
  config: AppConfig,
): void {
  app.get("/accounts", async () => {
    try {
      const files = readImportDirectory(config.accountsDirectory, existingImportAccounts(database));
      return accountImportListSchema.parse({
        directory: config.accountsDirectory,
        files: files.map(publicImportFile),
      });
    } catch (error) {
      importHttpError(error);
    }
  });

  app.post("/accounts/test", async (request) => {
    const parsed = accountImportRowRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new HttpError(400, "VALIDATION_ERROR", "Invalid import row.", parsed.error.issues);
    }
    try {
      const row = readImportRow(
        config.accountsDirectory,
        existingImportAccounts(database),
        parsed.data.file,
        parsed.data.fileHash,
        parsed.data.row,
      );
      if (row.action === "conflict" || row.action === "missing" || !row.credentials) {
        throw new HttpError(422, "IMPORT_ROW_NOT_IMPORTABLE", row.message ?? "该行不能导入。");
      }
      const adapter = createProvider(row.provider, "live");
      const started = Date.now();
      const result = await adapter.testConnection({
        accountId: row.existingAccountId ?? "import-probe",
        provider: row.provider,
        mode: row.mode,
        credentials: row.credentials,
        now: new Date(),
      });
      return accountImportTestResultSchema.parse({
        ok: result.ok,
        total: result.total ?? null,
        latencyMs: Date.now() - started,
        message: result.message,
      });
    } catch (error) {
      importHttpError(error);
    }
  });

  app.post("/accounts/apply", async (request, reply) => {
    const parsed = accountImportRowRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new HttpError(400, "VALIDATION_ERROR", "Invalid import row.", parsed.error.issues);
    }
    try {
      const row = readImportRow(
        config.accountsDirectory,
        existingImportAccounts(database),
        parsed.data.file,
        parsed.data.fileHash,
        parsed.data.row,
      );
      const credentials = row.credentials;
      if (!credentials || (row.action !== "create" && row.action !== "update")) {
        throw new HttpError(422, "IMPORT_ROW_NOT_IMPORTABLE", row.message ?? "该行不能导入。");
      }

      if (row.action === "update" && row.existingAccountId) {
        const result = await updateLiveAccountCredentials(
          database,
          config,
          row.existingAccountId,
          credentials,
          row.modeExplicit ? row.mode : undefined,
        );
        request.log.info(
          {
            file: row.file,
            row: row.row,
            accountId: result.account.id,
            action: "updated",
            syncError: result.syncError,
          },
          "Account config row imported",
        );
        return reply.send(
          accountImportApplyResultSchema.parse({
            account: result.account,
            action: "updated",
            syncError: result.syncError,
          }),
        );
      }

      const result = await createLiveAccount(database, config, {
        provider: row.provider,
        label: row.label,
        mode: row.mode,
        credentials,
      });
      request.log.info(
        {
          file: row.file,
          row: row.row,
          accountId: result.account.id,
          action: "created",
          syncError: result.syncError,
        },
        "Account config row imported",
      );
      return reply.code(201).send(
        accountImportApplyResultSchema.parse({
          account: result.account,
          action: "created",
          syncError: result.syncError,
        }),
      );
    } catch (error) {
      importHttpError(error);
    }
  });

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
      mode: "read_write",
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
