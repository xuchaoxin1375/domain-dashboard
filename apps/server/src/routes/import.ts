import {
  accountImportApplyResultSchema,
  accountImportDirectoryUpdateSchema,
  accountImportListSchema,
  accountImportRowRequestSchema,
} from "@domain-dashboard/shared";
import type { FastifyInstance } from "fastify";
import {
  createImportedLiveAccount,
  updateImportedLiveAccountCredentials,
} from "../accounts/live.js";
import { listAccountRows } from "../accounts/repository.js";
import type { AppConfig } from "../config.js";
import type { AppDatabase } from "../db/client.js";
import { HttpError } from "../http/errors.js";
import {
  AccountImportError,
  type ExistingImportAccount,
  publicImportFile,
  readImportDirectory,
  readImportRow,
} from "../import/account-directory.js";
import {
  normalizeAccountsDirectory,
  readAccountsDirectory,
  updateSettings,
} from "../settings/service.js";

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
  // Import previews always reflect the CSV currently on disk; never let browsers cache old rows.
  app.addHook("onSend", async (_request, reply, payload) => {
    reply.header("cache-control", "no-store");
    return payload;
  });

  app.get("/accounts", async () => {
    try {
      const directory = readAccountsDirectory(database, config.accountsDirectory);
      const files = readImportDirectory(directory, existingImportAccounts(database));
      return accountImportListSchema.parse({
        directory,
        files: files.map(publicImportFile),
      });
    } catch (error) {
      importHttpError(error);
    }
  });

  app.patch("/accounts/directory", async (request) => {
    const parsed = accountImportDirectoryUpdateSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new HttpError(
        400,
        "VALIDATION_ERROR",
        "Invalid import directory.",
        parsed.error.issues,
      );
    }
    try {
      const directory = normalizeAccountsDirectory(parsed.data.directory);
      const files = readImportDirectory(directory, existingImportAccounts(database));
      updateSettings(database, { accounts: { directory } }, config.accountsDirectory);
      request.log.info({ directory }, "Account config directory updated");
      return accountImportListSchema.parse({
        directory,
        files: files.map(publicImportFile),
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
        readAccountsDirectory(database, config.accountsDirectory),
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
        const account = updateImportedLiveAccountCredentials(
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
            accountId: account.id,
            action: "updated",
          },
          "Account config row imported",
        );
        return reply.send(
          accountImportApplyResultSchema.parse({
            account,
            action: "updated",
          }),
        );
      }

      const account = createImportedLiveAccount(database, config, {
        provider: row.provider,
        label: row.label,
        mode: row.mode,
        credentials,
      });
      request.log.info(
        {
          file: row.file,
          row: row.row,
          accountId: account.id,
          action: "created",
        },
        "Account config row imported",
      );
      return reply.code(201).send(
        accountImportApplyResultSchema.parse({
          account,
          action: "created",
        }),
      );
    } catch (error) {
      importHttpError(error);
    }
  });
}
