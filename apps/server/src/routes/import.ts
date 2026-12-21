import {
  type AccountImportList,
  accountImportApplyResultSchema,
  accountImportDirectoryUpdateSchema,
  accountImportListSchema,
  accountImportResetRequestSchema,
  accountImportResetResultSchema,
  accountImportRowRequestSchema,
} from "@domain-dashboard/shared";
import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import type { FastifyInstance } from "fastify";
import {
  createImportedLiveAccount,
  updateImportedLiveAccountCredentials,
} from "../accounts/live.js";
import { listAccountRows } from "../accounts/repository.js";
import type { SyncRunManager } from "../accounts/sync-runs.js";
import type { AppConfig } from "../config.js";
import type { AppDatabase } from "../db/client.js";
import { countDomainsByAccount } from "../domains/query.js";
import { HttpError } from "../http/errors.js";
import {
  AccountImportError,
  directoryFingerprint,
  existingImportAccountsFromRows,
  findRemovedAccounts,
  freshImportPreview,
  publicImportFile,
  readImportDirectory,
  readImportRow,
} from "../import/account-directory.js";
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
  const files = readImportDirectory(
    directory,
    existingImportAccountsFromRows(rows, config.masterKey),
  );
  const removal = findRemovedAccounts(
    files,
    rows.map((row) => ({
      id: row.id,
      providerId: row.providerId,
      kind: row.kind,
      origin: row.origin,
      label: row.label,
      mode: row.mode,
      status: row.status,
      accountBlocked: row.status === "error" && row.lastErrorCode === "PROVIDER_AUTH",
      lastListSyncAt: row.lastListSyncAt,
      domainCount: domainCounts.get(row.id) ?? 0,
    })),
  );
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
            row.modeExplicit ? row.mode : undefined,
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
          mode: row.mode,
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
