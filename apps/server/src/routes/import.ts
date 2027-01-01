import {
  ACCOUNT_IMPORT_UPLOAD_LIMITS,
  ACCOUNT_PASTE_LIMITS,
  accountImportApplyResultSchema,
  accountImportDirectoryUpdateSchema,
  accountImportListSchema,
  accountImportResetRequestSchema,
  accountImportResetResultSchema,
  accountImportRowCreateRequestSchema,
  accountImportRowRequestSchema,
  accountImportRowSaveResultSchema,
  accountImportRowUpdateRequestSchema,
  accountImportUploadApplyRequestSchema,
  accountImportUploadApplyResultSchema,
  accountImportUploadValidateRequestSchema,
  accountImportUploadValidationSchema,
  accountPasteApplyRequestSchema,
  accountPasteApplyResultSchema,
  accountPasteValidateRequestSchema,
  accountPasteValidationSchema,
} from "@domain-dashboard/shared";
import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import type { FastifyInstance } from "fastify";
import { listAccountRows } from "../accounts/repository.js";
import type { SyncRunManager } from "../accounts/sync-runs.js";
import type { AppConfig } from "../config.js";
import type { AppDatabase } from "../db/client.js";
import { HttpError } from "../http/errors.js";
import {
  AccountImportError,
  existingImportAccountsFromRows,
  readImportRow,
} from "../import/account-directory.js";
import { buildImportList } from "../import/account-list.js";
import { applyAccountPaste, validateAccountPaste } from "../import/account-paste.js";
import { applyAccountConfigUpload, validateAccountConfigUpload } from "../import/account-upload.js";
import { resetAccountsFromConfig } from "../import/reset.js";
import { applyParsedImportRow, saveRowAndImport } from "../import/row-save.js";
import { requireReadableAccountsDirectory } from "../settings/directory.js";
import { readAccountsDirectory, updateSettings } from "../settings/service.js";

function importHttpError(error: unknown): never {
  if (error instanceof AccountImportError) {
    const status =
      error.code === "CONFIG_NOT_FOUND" || error.code === "IMPORT_FILE_NOT_FOUND"
        ? 404
        : error.code === "CONFIG_CHANGED"
          ? 409
          : error.code === "CONFIG_WRITE_FAILED"
            ? 500
            : error.code === "IMPORT_ROW_NOT_FOUND"
              ? 404
              : 422;
    throw new HttpError(status, error.code, error.message);
  }
  throw error;
}

export function registerImportRoutes(
  app: FastifyInstance,
  database: AppDatabase,
  config: AppConfig,
  syncRuns: Pick<SyncRunManager, "hasRunningRun">,
): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  // Import previews always reflect the CSV currently on disk; never let browsers cache old rows.
  app.addHook("onSend", async (_request, reply, payload) => {
    reply.header("cache-control", "no-store");
    return payload;
  });

  typed.get(
    "/accounts",
    { schema: { tags: ["accounts"], response: { 200: accountImportListSchema } } },
    async () => {
      try {
        const directory = readAccountsDirectory(database, config.accountsDirectory);
        return buildImportList(database, config, directory);
      } catch (error) {
        importHttpError(error);
      }
    },
  );

  typed.patch(
    "/accounts/directory",
    {
      schema: {
        tags: ["accounts"],
        body: accountImportDirectoryUpdateSchema,
        response: { 200: accountImportListSchema },
      },
    },
    async (request) => {
      try {
        const directory = requireReadableAccountsDirectory(request.body.directory);
        const result = buildImportList(database, config, directory);
        updateSettings(database, { accounts: { directory } }, config.accountsDirectory);
        request.log.info({ directory }, "Account config directory updated");
        return result;
      } catch (error) {
        importHttpError(error);
      }
    },
  );

  typed.post(
    "/accounts/upload/validate",
    {
      bodyLimit: ACCOUNT_IMPORT_UPLOAD_LIMITS.bodyLimitBytes,
      schema: {
        tags: ["accounts"],
        body: accountImportUploadValidateRequestSchema,
        response: { 200: accountImportUploadValidationSchema },
      },
    },
    async (request) => {
      try {
        const directory = readAccountsDirectory(database, config.accountsDirectory);
        const result = validateAccountConfigUpload(directory, request.body.uploads);
        request.log.info(
          {
            uploadCount: request.body.uploads.length,
            fileCount: result.files.length,
            valid: result.valid,
          },
          "Account config upload validated",
        );
        return result;
      } catch (error) {
        importHttpError(error);
      }
    },
  );

  typed.post(
    "/accounts/upload/apply",
    {
      bodyLimit: ACCOUNT_IMPORT_UPLOAD_LIMITS.bodyLimitBytes,
      schema: {
        tags: ["accounts"],
        body: accountImportUploadApplyRequestSchema,
        response: { 200: accountImportUploadApplyResultSchema },
      },
    },
    async (request) => {
      try {
        const directory = readAccountsDirectory(database, config.accountsDirectory);
        const applied = applyAccountConfigUpload(directory, request.body, {
          error: (details, message) => request.log.error(details, message),
        });
        const list = buildImportList(database, config, directory);
        request.log.info(
          {
            files: applied.map((item) => ({
              sourceName: item.sourceName,
              provider: item.provider,
              targetFile: item.targetFile,
              backupFile: item.backupFile,
              rows: item.rows,
              created: item.created,
            })),
          },
          "Account config uploaded and applied",
        );
        return { applied, list };
      } catch (error) {
        importHttpError(error);
      }
    },
  );

  typed.post(
    "/accounts/paste/validate",
    {
      bodyLimit: ACCOUNT_PASTE_LIMITS.bodyLimitBytes,
      schema: {
        tags: ["accounts"],
        body: accountPasteValidateRequestSchema,
        response: { 200: accountPasteValidationSchema },
      },
    },
    async (request) => {
      try {
        const directory = readAccountsDirectory(database, config.accountsDirectory);
        const existingAccounts = existingImportAccountsFromRows(
          listAccountRows(database),
          config.masterKey,
        );
        const result = validateAccountPaste(
          directory,
          request.body.table,
          existingAccounts,
          new Date(),
          { allowMissingCredentials: request.body.allowMissingCredentials === true },
        );
        request.log.info(
          {
            rowCount: result.rows.length,
            targetCount: result.targets.length,
            summary: result.summary,
            valid: result.valid,
          },
          "Account paste validated",
        );
        return result;
      } catch (error) {
        importHttpError(error);
      }
    },
  );

  typed.post(
    "/accounts/paste/apply",
    {
      bodyLimit: ACCOUNT_PASTE_LIMITS.bodyLimitBytes,
      schema: {
        tags: ["accounts"],
        body: accountPasteApplyRequestSchema,
        response: { 200: accountPasteApplyResultSchema },
      },
    },
    async (request) => {
      try {
        const directory = readAccountsDirectory(database, config.accountsDirectory);
        const result = applyAccountPaste(database, config, directory, request.body, {
          error: (details, message) => request.log.error(details, message),
        });
        request.log.info(
          {
            selectedRows: request.body.selectedRows.length,
            files: result.applied.files.map((item) => ({
              provider: item.provider,
              targetFile: item.targetFile,
              backupFile: item.backupFile,
              rows: item.rows,
              created: item.created,
              updated: item.updated,
            })),
            created: result.applied.created,
            updated: result.applied.updated,
          },
          "Account paste applied",
        );
        return result;
      } catch (error) {
        importHttpError(error);
      }
    },
  );

  typed.post(
    "/accounts/apply",
    {
      schema: {
        tags: ["accounts"],
        body: accountImportRowRequestSchema,
        response: { 200: accountImportApplyResultSchema, 201: accountImportApplyResultSchema },
      },
    },
    async (request, reply) => {
      try {
        const row = readImportRow(
          readAccountsDirectory(database, config.accountsDirectory),
          existingImportAccountsFromRows(listAccountRows(database), config.masterKey),
          request.body.file,
          request.body.fileHash,
          request.body.row,
        );
        const applied = applyParsedImportRow(database, config, row);
        request.log.info(
          {
            file: row.file,
            row: row.row,
            accountId: applied.account.id,
            action: applied.action,
            ...(applied.action === "updated" ? { renamedFrom: row.renamedFrom } : {}),
          },
          "Account config row imported",
        );
        return reply.code(applied.action === "created" ? 201 : 200).send(applied);
      } catch (error) {
        importHttpError(error);
      }
    },
  );

  typed.post(
    "/accounts/rows",
    {
      schema: {
        tags: ["accounts"],
        body: accountImportRowCreateRequestSchema,
        response: { 200: accountImportRowSaveResultSchema },
      },
    },
    async (request) => {
      try {
        const directory = readAccountsDirectory(database, config.accountsDirectory);
        const result = saveRowAndImport(
          database,
          config,
          directory,
          {
            mode: "create",
            file: request.body.file,
            fileHash: request.body.fileHash,
            values: request.body.values,
          },
          { error: (details, message) => request.log.error(details, message) },
        );
        request.log.info(
          {
            file: result.saved.file,
            row: result.saved.row,
            action: result.saved.action,
            accountId: result.saved.accountId,
          },
          "Account config row saved and imported",
        );
        return result;
      } catch (error) {
        importHttpError(error);
      }
    },
  );

  typed.patch(
    "/accounts/rows",
    {
      schema: {
        tags: ["accounts"],
        body: accountImportRowUpdateRequestSchema,
        response: { 200: accountImportRowSaveResultSchema },
      },
    },
    async (request) => {
      try {
        const directory = readAccountsDirectory(database, config.accountsDirectory);
        const result = saveRowAndImport(
          database,
          config,
          directory,
          {
            mode: "update",
            file: request.body.file,
            fileHash: request.body.fileHash,
            row: request.body.row,
            values: request.body.values,
          },
          { error: (details, message) => request.log.error(details, message) },
        );
        request.log.info(
          {
            file: result.saved.file,
            row: result.saved.row,
            action: result.saved.action,
            accountId: result.saved.accountId,
          },
          "Account config row saved and imported",
        );
        return result;
      } catch (error) {
        importHttpError(error);
      }
    },
  );

  typed.post(
    "/accounts/reset",
    {
      schema: {
        tags: ["accounts"],
        body: accountImportResetRequestSchema,
        response: { 200: accountImportResetResultSchema },
      },
    },
    async (request, reply) => {
      try {
        const result = resetAccountsFromConfig(database, config, syncRuns, request.body);
        request.log.info(
          {
            importedCount: result.importedCount,
            skippedCount: result.skippedCount,
            clearedAccounts: result.clearedAccounts,
            clearedDomains: result.clearedDomains,
          },
          "Accounts reset from config",
        );
        return reply.send(result);
      } catch (error) {
        importHttpError(error);
      }
    },
  );
}
