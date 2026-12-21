import {
  ACCOUNT_IMPORT_UPLOAD_LIMITS,
  type AccountImportList,
  type AccountRemovalCandidate,
  type AccountStatus,
  accountImportAdoptRequestSchema,
  accountImportApplyResultSchema,
  accountImportDirectoryUpdateSchema,
  accountImportListSchema,
  accountImportResetRequestSchema,
  accountImportResetResultSchema,
  accountImportRowCreateRequestSchema,
  accountImportRowRequestSchema,
  accountImportRowUpdateRequestSchema,
  accountImportUploadApplyRequestSchema,
  accountImportUploadApplyResultSchema,
  accountImportUploadValidateRequestSchema,
  accountImportUploadValidationSchema,
  type ProviderId,
} from "@domain-dashboard/shared";
import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import {
  createImportedLiveAccount,
  updateImportedLiveAccountCredentials,
} from "../accounts/live.js";
import {
  accountCredentials,
  accountDomainInventory,
  getAccountRow,
  listAccountRows,
} from "../accounts/repository.js";
import type { SyncRunManager } from "../accounts/sync-runs.js";
import type { AppConfig } from "../config.js";
import type { AppDatabase } from "../db/client.js";
import { providerAccounts } from "../db/schema.js";
import { countDomainsByAccount } from "../domains/query.js";
import { HttpError } from "../http/errors.js";
import {
  AccountImportError,
  adoptAccountToConfig,
  directoryFingerprint,
  existingImportAccountsFromRows,
  findRemovedAccounts,
  freshImportPreview,
  publicImportFile,
  readImportDirectory,
  readImportRow,
  saveImportRow,
} from "../import/account-directory.js";
import { applyAccountConfigUpload, validateAccountConfigUpload } from "../import/account-upload.js";
import { resetAccountsFromConfig } from "../import/reset.js";
import { requireReadableAccountsDirectory } from "../settings/directory.js";
import { readAccountsDirectory, updateSettings } from "../settings/service.js";

function buildImportList(
  database: AppDatabase,
  config: AppConfig,
  directory: string,
): AccountImportList {
  const rows = listAccountRows(database);
  const domainCounts = countDomainsByAccount(database);
  const existingAccounts = existingImportAccountsFromRows(rows, config.masterKey);
  const files = readImportDirectory(directory, existingAccounts);
  const removal = findRemovedAccounts(
    files,
    rows.map((row) => ({
      id: row.id,
      providerId: row.providerId,
      kind: row.kind,
      origin: row.origin,
      label: row.label,
      status: row.status,
      accountBlocked: row.status === "error" && row.lastErrorCode === "PROVIDER_AUTH",
      lastListSyncAt: row.lastListSyncAt,
      domainCount: domainCounts.get(row.id) ?? 0,
    })),
  );
  const matchedAccountIds = new Set(
    files.flatMap((file) =>
      file.rows.flatMap((row) => (row.existingAccountId ? [row.existingAccountId] : [])),
    ),
  );
  const unmanagedAccounts: AccountRemovalCandidate[] = rows
    .filter(
      (row) => row.kind === "live" && row.origin !== "config" && !matchedAccountIds.has(row.id),
    )
    .map((row) => ({
      accountId: row.id,
      provider: row.providerId as ProviderId,
      label: row.label,
      status: row.status as AccountStatus,
      accountBlocked: row.status === "error" && row.lastErrorCode === "PROVIDER_AUTH",
      domainCount: domainCounts.get(row.id) ?? 0,
      lastListSyncAt: row.lastListSyncAt ? row.lastListSyncAt.toISOString() : null,
    }));
  const freshFiles = readImportDirectory(directory, []);
  const resetPreview = freshImportPreview(freshFiles);
  const configAccounts = rows.filter(
    (row) => row.kind === "live" && row.origin === "config",
  ).length;
  const mockAccounts = rows.filter((row) => row.kind === "mock").length;
  const manualAccounts = rows.length - configAccounts - mockAccounts;
  const domains = [...domainCounts.values()].reduce((sum, count) => sum + count, 0);
  return accountImportListSchema.parse({
    directory,
    files: files.map(publicImportFile),
    removedAccounts: removal.removedAccounts,
    unmanagedAccounts,
    removalBlockedReason: removal.removalBlockedReason,
    fingerprint: directoryFingerprint(files),
    resetPreview,
    localSummary: {
      accounts: rows.length,
      configAccounts,
      manualAccounts,
      mockAccounts,
      domains,
    },
  });
}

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
            row.renamedFrom ? row.label : undefined,
            row.domainInventory,
          );
          request.log.info(
            {
              file: row.file,
              row: row.row,
              accountId: account.id,
              action: "updated",
              renamedFrom: row.renamedFrom,
            },
            "Account config row imported",
          );
          return reply.send({
            account,
            action: "updated",
          });
        }

        const account = createImportedLiveAccount(database, config, {
          provider: row.provider,
          label: row.label,
          credentials,
          domainInventory: row.domainInventory,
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
        return reply.code(201).send({
          account,
          action: "created",
        });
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
        response: { 200: accountImportListSchema },
      },
    },
    async (request) => {
      try {
        const directory = readAccountsDirectory(database, config.accountsDirectory);
        const saved = saveImportRow(directory, {
          mode: "create",
          file: request.body.file,
          fileHash: request.body.fileHash,
          values: request.body.values,
        });
        request.log.info(
          { file: saved.file, row: saved.row, action: "create" },
          "Account config row saved",
        );
        return buildImportList(database, config, directory);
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
        response: { 200: accountImportListSchema },
      },
    },
    async (request) => {
      try {
        const directory = readAccountsDirectory(database, config.accountsDirectory);
        const saved = saveImportRow(directory, {
          mode: "update",
          file: request.body.file,
          fileHash: request.body.fileHash,
          row: request.body.row,
          values: request.body.values,
        });
        request.log.info(
          { file: saved.file, row: saved.row, action: "update" },
          "Account config row saved",
        );
        return buildImportList(database, config, directory);
      } catch (error) {
        importHttpError(error);
      }
    },
  );

  typed.post(
    "/accounts/adopt",
    {
      schema: {
        tags: ["accounts"],
        body: accountImportAdoptRequestSchema,
        response: { 200: accountImportListSchema },
      },
    },
    async (request) => {
      try {
        const row = getAccountRow(database, request.body.accountId);
        if (!row) throw new HttpError(404, "NOT_FOUND", "Account not found.");
        if (row.kind !== "live" || row.origin === "config") {
          throw new HttpError(422, "INVALID_ACCOUNT", "仅未纳入 CSV 的手动 live 账号可写入 CSV。");
        }
        let credentials: ReturnType<typeof accountCredentials>;
        try {
          credentials = accountCredentials(row, config.masterKey);
        } catch {
          throw new HttpError(422, "CREDENTIALS_INVALID", "保存的凭据无法解密，请重新填写。");
        }
        const directory = readAccountsDirectory(database, config.accountsDirectory);
        const existingAccounts = existingImportAccountsFromRows(
          listAccountRows(database),
          config.masterKey,
        );
        const adopted = adoptAccountToConfig(directory, existingAccounts, {
          accountId: row.id,
          provider: row.providerId as ProviderId,
          label: row.label,
          credentials,
          domainInventory: accountDomainInventory(row),
        });
        try {
          database.db
            .update(providerAccounts)
            .set({ origin: "config", updatedAt: new Date() })
            .where(eq(providerAccounts.id, row.id))
            .run();
        } catch (error) {
          try {
            adopted.rollback();
          } catch (rollbackError) {
            request.log.error(
              { err: rollbackError, accountId: row.id, file: adopted.file },
              "Failed to roll back config CSV after account origin update failure",
            );
          }
          throw error;
        }
        request.log.info(
          {
            accountId: row.id,
            provider: row.providerId,
            label: row.label,
            file: adopted.file,
            row: adopted.row,
          },
          "Manual account written to config CSV",
        );
        return buildImportList(database, config, directory);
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
