import {
  type AccountSummary,
  accountConnectionTestSchema,
  accountCreateSchema,
  accountRemoveRequestSchema,
  accountRemoveResultSchema,
  accountSyncPausedBatchRequestSchema,
  accountSyncPausedBatchResponseSchema,
  accountTestRequestSchema,
  accountTestResultSchema,
  accountUpdateSchema,
  namesiloBillingOverviewSchema,
  namesiloOrderDetailSchema,
  namesiloOrderNumberSchema,
  normalizeDomainInventory,
  openproviderBillingSummarySchema,
  openproviderInvoiceListSchema,
  openproviderPaymentListSchema,
  openproviderTransactionListSchema,
  PROVIDER_AVAILABILITY,
  PROVIDER_CREDENTIAL_KIND,
  PROVIDER_LABELS,
  type ProviderId,
} from "@domain-dashboard/shared";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { accountSummary, createLiveAccount } from "../accounts/live.js";
import { removeAccount } from "../accounts/remove.js";
import {
  accountCredentials,
  accountDomainInventory,
  getAccountRow,
  listAccountSummaries,
} from "../accounts/repository.js";
import type { SyncRunManager } from "../accounts/sync-runs.js";
import type { AppConfig } from "../config.js";
import type { AppDatabase } from "../db/client.js";
import { providerAccounts } from "../db/schema.js";
import { syncAccountDomains } from "../domains/sync.js";
import { HttpError } from "../http/errors.js";
import { createProvider, isLiveProvider } from "../providers/index.js";
import { NamesiloApiError } from "../providers/namesilo/api.js";
import { getBillingOverview, getOrderDetail } from "../providers/namesilo/billing.js";
import { OpenProviderApiError } from "../providers/openprovider/api.js";
import {
  getBillingSummary,
  listInvoices,
  listPayments,
  listTransactions,
} from "../providers/openprovider/billing.js";
import { encryptCredentials } from "../security/credentials.js";
import { createMockAccount } from "../services/seed.js";

function testResult(
  ok: boolean,
  latencyMs: number,
  message: string | null,
): ReturnType<typeof accountTestResultSchema.parse> {
  return accountTestResultSchema.parse({
    ok,
    status: ok ? "connected" : "error",
    latencyMs,
    checkedAt: new Date().toISOString(),
    message,
  });
}

function assertMockEnabled(config: AppConfig): void {
  if (!config.mockEnabled) {
    throw new HttpError(
      403,
      "MOCK_DISABLED",
      "Mock 账号仅在本地开发环境显式设置 DD_ENABLE_MOCK=1 时可用；Electron 桌面应用不支持 Mock 账号。",
    );
  }
}

type CredentialInput = { apiKey: string; apiSecret: string; accountId?: string };

function credentialMessage(provider: ProviderId): string {
  const kind = PROVIDER_CREDENTIAL_KIND[provider];
  if (kind === "token") {
    return provider === "namesilo" || provider === "ultahost"
      ? `${PROVIDER_LABELS[provider]} 需要 API Key。`
      : `${PROVIDER_LABELS[provider]} 需要 API Token。`;
  }
  if (kind === "account-id-token") {
    return `${PROVIDER_LABELS[provider]} 需要 Account ID 和 API Key。`;
  }
  if (kind === "username-password-or-token") {
    return `${PROVIDER_LABELS[provider]} 需要用户名和密码，或 API Token。`;
  }
  return `${PROVIDER_LABELS[provider]} 需要 API Key 和 API Secret。`;
}

function hasRequiredCredentials(
  provider: ProviderId,
  credentials: CredentialInput | undefined,
): credentials is CredentialInput {
  if (!credentials) return false;
  const kind = PROVIDER_CREDENTIAL_KIND[provider];
  // apiSecret 为空表示 OpenProvider 直接使用 API Token；非空表示用户名/密码。
  if (kind === "username-password-or-token") return Boolean(credentials.apiKey);
  if (kind === "token") return Boolean(credentials.apiKey);
  if (kind === "account-id-token") {
    return Boolean(credentials.apiKey && credentials.accountId?.trim());
  }
  return Boolean(credentials.apiKey && credentials.apiSecret);
}

function parseWixInventory(values: string[] | undefined): {
  domains: string[];
  error: string | null;
} {
  if (!values || values.length === 0) {
    return { domains: [], error: "Wix 需要至少一个域名作为同步清单。" };
  }
  const { domains, invalid } = normalizeDomainInventory(values);
  if (invalid.length > 0) {
    return {
      domains,
      error: `Wix 域名清单包含无效域名：${invalid.slice(0, 5).join("、")}。`,
    };
  }
  if (domains.length === 0) {
    return { domains: [], error: "Wix 需要至少一个域名作为同步清单。" };
  }
  if (domains.length > 1000) {
    return { domains, error: "Wix 域名清单最多支持 1000 个域名。" };
  }
  return { domains, error: null };
}

function billingHttpError(error: unknown): HttpError {
  if (error instanceof NamesiloApiError) {
    if (
      error.code === "PROVIDER_AUTH" ||
      error.code === "PROVIDER_RATE_LIMITED" ||
      error.code === "PROVIDER_REJECTED"
    ) {
      return new HttpError(422, error.code, error.message);
    }
    return new HttpError(
      502,
      error.code === "PROVIDER_UNAVAILABLE" ? "PROVIDER_UNAVAILABLE" : "PROVIDER_ERROR",
      error.message,
    );
  }
  return new HttpError(502, "PROVIDER_ERROR", "NameSilo 账单查询失败，请稍后重试。");
}

function billingAccount(
  database: AppDatabase,
  config: AppConfig,
  id: string,
): { credentials: { apiKey: string; apiSecret: string } } {
  const row = getAccountRow(database, id);
  if (!row) throw new HttpError(404, "NOT_FOUND", "Account not found.");
  if (row.kind !== "live" || row.providerId !== "namesilo") {
    throw new HttpError(422, "BILLING_UNSUPPORTED", "仅 NameSilo 真实账号支持账单查询。");
  }
  try {
    return { credentials: accountCredentials(row, config.masterKey) };
  } catch {
    throw new HttpError(422, "CREDENTIALS_INVALID", "保存的凭据无法解密，请重新填写。");
  }
}

function openproviderBillingHttpError(error: unknown): HttpError {
  if (error instanceof OpenProviderApiError) {
    if (
      error.code === "PROVIDER_AUTH" ||
      error.code === "PROVIDER_RATE_LIMITED" ||
      error.code === "PROVIDER_REJECTED"
    ) {
      return new HttpError(422, error.code, error.message);
    }
    return new HttpError(
      502,
      error.code === "PROVIDER_UNAVAILABLE" ? "PROVIDER_UNAVAILABLE" : "PROVIDER_ERROR",
      error.message,
    );
  }
  return new HttpError(502, "PROVIDER_ERROR", "OpenProvider 账单查询失败，请稍后重试。");
}

function openproviderBillingAccount(
  database: AppDatabase,
  config: AppConfig,
  id: string,
): { credentials: { apiKey: string; apiSecret: string } } {
  const row = getAccountRow(database, id);
  if (!row) throw new HttpError(404, "NOT_FOUND", "Account not found.");
  if (row.kind !== "live" || row.providerId !== "openprovider") {
    throw new HttpError(422, "BILLING_UNSUPPORTED", "仅 OpenProvider 真实账号支持账单查询。");
  }
  try {
    return { credentials: accountCredentials(row, config.masterKey) };
  } catch {
    throw new HttpError(422, "CREDENTIALS_INVALID", "保存的凭据无法解密，请重新填写。");
  }
}

const openproviderBillingQuerySchema = z.object({
  limit: z.preprocess(
    (value) =>
      value === undefined
        ? 10
        : typeof value === "string" && /^\d+$/.test(value)
          ? Number(value)
          : value,
    z.number().int().min(1).max(100),
  ),
  offset: z.preprocess(
    (value) =>
      value === undefined
        ? 0
        : typeof value === "string" && /^\d+$/.test(value)
          ? Number(value)
          : value,
    z.number().int().min(0).max(1_000_000),
  ),
});

function openproviderBillingPage(query: unknown): { limit: number; offset: number } {
  const parsed = openproviderBillingQuerySchema.safeParse(query);
  if (!parsed.success) {
    throw new HttpError(400, "VALIDATION_ERROR", "Invalid pagination parameters.");
  }
  return parsed.data;
}

export function registerAccountRoutes(
  app: FastifyInstance,
  database: AppDatabase,
  config: AppConfig,
  syncRuns: SyncRunManager,
): void {
  app.get("/", async () => ({ items: listAccountSummaries(database) }));

  app.get("/:id/billing", { logLevel: "warn" }, async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    const id = (request.params as { id: string }).id;
    const { credentials } = billingAccount(database, config, id);
    const started = Date.now();
    try {
      const overview = await getBillingOverview(id, credentials);
      request.server.log.info(
        {
          reqId: request.id,
          accountId: id,
          provider: "namesilo",
          operation: "billing.overview",
          orderCount: overview.orders.length,
          durationMs: Date.now() - started,
        },
        "NameSilo billing overview queried",
      );
      return reply.send(namesiloBillingOverviewSchema.parse(overview));
    } catch (error) {
      const mapped = billingHttpError(error);
      request.log.warn(
        {
          accountId: id,
          provider: "namesilo",
          operation: "billing.overview",
          errorCode: mapped.code,
          durationMs: Date.now() - started,
        },
        "NameSilo billing overview failed",
      );
      throw mapped;
    }
  });

  app.get("/:id/billing/orders/:orderNumber", { logLevel: "warn" }, async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    const params = request.params as { id: string; orderNumber: string };
    const { credentials } = billingAccount(database, config, params.id);
    if (!namesiloOrderNumberSchema.safeParse(params.orderNumber).success) {
      throw new HttpError(400, "VALIDATION_ERROR", "Invalid order number.");
    }
    const started = Date.now();
    try {
      const detail = await getOrderDetail(params.id, credentials, params.orderNumber);
      request.server.log.info(
        {
          reqId: request.id,
          accountId: params.id,
          provider: "namesilo",
          operation: "billing.orderDetail",
          itemCount: detail.items.length,
          durationMs: Date.now() - started,
        },
        "NameSilo billing order detail queried",
      );
      return reply.send(namesiloOrderDetailSchema.parse(detail));
    } catch (error) {
      const mapped = billingHttpError(error);
      request.log.warn(
        {
          accountId: params.id,
          provider: "namesilo",
          operation: "billing.orderDetail",
          errorCode: mapped.code,
          durationMs: Date.now() - started,
        },
        "NameSilo billing order detail failed",
      );
      throw mapped;
    }
  });

  app.get("/:id/billing/openprovider", { logLevel: "warn" }, async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    const id = (request.params as { id: string }).id;
    const { credentials } = openproviderBillingAccount(database, config, id);
    const started = Date.now();
    try {
      const summary = await getBillingSummary(id, credentials);
      request.server.log.info(
        {
          reqId: request.id,
          accountId: id,
          provider: "openprovider",
          operation: "billing.summary",
          durationMs: Date.now() - started,
        },
        "OpenProvider billing summary queried",
      );
      return reply.send(openproviderBillingSummarySchema.parse(summary));
    } catch (error) {
      const mapped = openproviderBillingHttpError(error);
      request.log.warn(
        {
          accountId: id,
          provider: "openprovider",
          operation: "billing.summary",
          errorCode: mapped.code,
          durationMs: Date.now() - started,
        },
        "OpenProvider billing summary failed",
      );
      throw mapped;
    }
  });

  app.get(
    "/:id/billing/openprovider/transactions",
    { logLevel: "warn" },
    async (request, reply) => {
      reply.header("Cache-Control", "no-store");
      const id = (request.params as { id: string }).id;
      const { credentials } = openproviderBillingAccount(database, config, id);
      const page = openproviderBillingPage(request.query);
      const started = Date.now();
      try {
        const list = await listTransactions(id, credentials, page);
        request.server.log.info(
          {
            reqId: request.id,
            accountId: id,
            provider: "openprovider",
            operation: "billing.transactions",
            itemCount: list.items.length,
            total: list.total,
            durationMs: Date.now() - started,
          },
          "OpenProvider billing transactions queried",
        );
        return reply.send(openproviderTransactionListSchema.parse(list));
      } catch (error) {
        const mapped = openproviderBillingHttpError(error);
        request.log.warn(
          {
            accountId: id,
            provider: "openprovider",
            operation: "billing.transactions",
            errorCode: mapped.code,
            durationMs: Date.now() - started,
          },
          "OpenProvider billing transactions failed",
        );
        throw mapped;
      }
    },
  );

  app.get("/:id/billing/openprovider/payments", { logLevel: "warn" }, async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    const id = (request.params as { id: string }).id;
    const { credentials } = openproviderBillingAccount(database, config, id);
    const page = openproviderBillingPage(request.query);
    const started = Date.now();
    try {
      const list = await listPayments(id, credentials, page);
      request.server.log.info(
        {
          reqId: request.id,
          accountId: id,
          provider: "openprovider",
          operation: "billing.payments",
          itemCount: list.items.length,
          total: list.total,
          durationMs: Date.now() - started,
        },
        "OpenProvider billing payments queried",
      );
      return reply.send(openproviderPaymentListSchema.parse(list));
    } catch (error) {
      const mapped = openproviderBillingHttpError(error);
      request.log.warn(
        {
          accountId: id,
          provider: "openprovider",
          operation: "billing.payments",
          errorCode: mapped.code,
          durationMs: Date.now() - started,
        },
        "OpenProvider billing payments failed",
      );
      throw mapped;
    }
  });

  app.get("/:id/billing/openprovider/invoices", { logLevel: "warn" }, async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    const id = (request.params as { id: string }).id;
    const { credentials } = openproviderBillingAccount(database, config, id);
    const page = openproviderBillingPage(request.query);
    const started = Date.now();
    try {
      const list = await listInvoices(id, credentials, page);
      request.server.log.info(
        {
          reqId: request.id,
          accountId: id,
          provider: "openprovider",
          operation: "billing.invoices",
          itemCount: list.items.length,
          total: list.total,
          durationMs: Date.now() - started,
        },
        "OpenProvider billing invoices queried",
      );
      return reply.send(openproviderInvoiceListSchema.parse(list));
    } catch (error) {
      const mapped = openproviderBillingHttpError(error);
      request.log.warn(
        {
          accountId: id,
          provider: "openprovider",
          operation: "billing.invoices",
          errorCode: mapped.code,
          durationMs: Date.now() - started,
        },
        "OpenProvider billing invoices failed",
      );
      throw mapped;
    }
  });

  app.post("/", async (request, reply) => {
    const parsed = accountCreateSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new HttpError(400, "VALIDATION_ERROR", "Invalid account.", parsed.error.issues);
    }
    const data = parsed.data;
    const availability = PROVIDER_AVAILABILITY[data.provider];
    if (!availability.available) {
      throw new HttpError(422, "VALIDATION_ERROR", availability.reason ?? "Provider unavailable.");
    }
    const kind = data.kind ?? (isLiveProvider(data.provider) ? "live" : "mock");
    if (kind === "live" && !isLiveProvider(data.provider)) {
      throw new HttpError(
        422,
        "VALIDATION_ERROR",
        `${PROVIDER_LABELS[data.provider]} 还没有真实 API 适配器。`,
      );
    }
    if (kind === "mock") assertMockEnabled(config);

    if (kind === "live") {
      if (!hasRequiredCredentials(data.provider, data.credentials)) {
        throw new HttpError(400, "CREDENTIALS_REQUIRED", credentialMessage(data.provider));
      }
      let domainInventory: string[] = [];
      if (data.provider === "wix") {
        const inventory = parseWixInventory(data.domainInventory);
        if (inventory.error) {
          throw new HttpError(
            400,
            data.domainInventory && data.domainInventory.length > 0
              ? "VALIDATION_ERROR"
              : "CREDENTIALS_REQUIRED",
            inventory.error,
          );
        }
        domainInventory = inventory.domains;
      }
      const result = await createLiveAccount(database, config, {
        provider: data.provider,
        label: data.label,
        mode: data.mode,
        credentials: data.credentials,
        domainInventory,
      });
      if (result.syncError) {
        request.log.warn(
          { accountId: result.account.id, syncError: result.syncError },
          "Initial provider sync failed",
        );
      }
      return reply.code(201).send(result.account);
    }

    const created = createMockAccount(database, {
      provider: data.provider,
      label: data.label,
      mode: data.mode,
      masterKey: config.masterKey,
      credentials: data.credentials ?? {
        apiKey: `mock-${data.provider}-key`,
        apiSecret: `mock-${data.provider}-secret`,
      },
    });
    return reply.code(201).send(accountSummary(database, created.id));
  });

  app.patch("/:id", async (request) => {
    const id = (request.params as { id: string }).id;
    const parsed = accountUpdateSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new HttpError(400, "VALIDATION_ERROR", "Invalid account update.", parsed.error.issues);
    }
    const row = getAccountRow(database, id);
    if (!row) throw new HttpError(404, "NOT_FOUND", "Account not found.");
    const provider = row.providerId as ProviderId;
    const live = isLiveProvider(provider);
    const hasNewCredentials = Boolean(parsed.data.credentials);
    const hasWixInventoryUpdate = provider === "wix" && parsed.data.domainInventory !== undefined;
    let nextInventory: string[] | undefined;
    if (live && hasWixInventoryUpdate) {
      const inventory = parseWixInventory(parsed.data.domainInventory);
      if (inventory.error) {
        throw new HttpError(
          400,
          parsed.data.domainInventory && parsed.data.domainInventory.length > 0
            ? "VALIDATION_ERROR"
            : "CREDENTIALS_REQUIRED",
          inventory.error,
        );
      }
      nextInventory = inventory.domains;
    }

    if (live && (hasNewCredentials || hasWixInventoryUpdate)) {
      if (hasNewCredentials && !hasRequiredCredentials(provider, parsed.data.credentials)) {
        throw new HttpError(400, "CREDENTIALS_REQUIRED", credentialMessage(provider));
      }
      const adapter = createProvider(provider, row.kind as "live" | "mock");
      let credentials = parsed.data.credentials;
      if (!credentials && hasWixInventoryUpdate) {
        try {
          credentials = accountCredentials(row, config.masterKey);
        } catch {
          throw new HttpError(422, "CREDENTIALS_INVALID", "保存的凭据无法解密，请重新填写。");
        }
      }
      const inventoryForProbe =
        provider === "wix" ? (nextInventory ?? accountDomainInventory(row)) : undefined;
      const probe = await adapter.testConnection({
        accountId: row.id,
        provider,
        mode: (parsed.data.mode ?? row.mode) as AccountSummary["mode"],
        credentials: credentials as CredentialInput,
        ...(inventoryForProbe ? { domainInventory: inventoryForProbe } : {}),
        now: new Date(),
      });
      if (!probe.ok) {
        throw new HttpError(
          422,
          "PROVIDER_AUTH",
          probe.message ?? `${PROVIDER_LABELS[provider]} 凭据校验失败。`,
        );
      }
    }

    const now = new Date();
    const update: Partial<typeof providerAccounts.$inferInsert> = { updatedAt: now };
    if (parsed.data.label) update.label = parsed.data.label;
    if (parsed.data.mode) update.mode = parsed.data.mode;
    if (parsed.data.syncPaused !== undefined) {
      update.syncPaused = parsed.data.syncPaused;
      if (!parsed.data.syncPaused) {
        update.lastErrorCode = null;
        update.lastErrorMessage = null;
        update.lastErrorAt = null;
      }
    }
    if (parsed.data.credentials) {
      update.credentialsCiphertext = encryptCredentials(parsed.data.credentials, config.masterKey);
      update.lastErrorCode = null;
      update.lastErrorMessage = null;
      update.lastErrorAt = null;
      if (live) {
        update.status = "connected";
        update.lastCheckedAt = now;
      }
    }
    if (nextInventory !== undefined) {
      update.domainInventoryJson = JSON.stringify(nextInventory);
      if (live) {
        update.status = "connected";
        update.lastCheckedAt = now;
        update.lastErrorCode = null;
        update.lastErrorMessage = null;
        update.lastErrorAt = null;
      }
    }
    database.db.update(providerAccounts).set(update).where(eq(providerAccounts.id, id)).run();

    if (live && (hasNewCredentials || hasWixInventoryUpdate)) {
      try {
        await syncAccountDomains(database, config, id);
      } catch (error) {
        request.log.warn({ err: error, accountId: id }, "Sync after account update failed");
      }
    }

    return accountSummary(database, id);
  });

  app.post("/sync-paused", async (request) => {
    const parsed = accountSyncPausedBatchRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new HttpError(
        400,
        "VALIDATION_ERROR",
        "Invalid sync paused batch request.",
        parsed.error.issues,
      );
    }
    const uniqueIds = [...new Set(parsed.data.accountIds)];
    const rows = uniqueIds.map((id) => ({ id, row: getAccountRow(database, id) }));
    const missingIds = rows.filter((item) => item.row === null).map((item) => item.id);
    if (missingIds.length > 0) {
      throw new HttpError(404, "NOT_FOUND", "部分账号不存在，未修改任何账号。", { missingIds });
    }
    const nonLiveIds = rows
      .filter((item) => item.row !== null && item.row.kind !== "live")
      .map((item) => item.id);
    if (nonLiveIds.length > 0) {
      throw new HttpError(
        422,
        "INVALID_ACCOUNT",
        "仅真实账号可设置全量刷新跳过，未修改任何账号。",
        {
          accountIds: nonLiveIds,
        },
      );
    }
    const now = new Date();
    const update = parsed.data.paused
      ? { syncPaused: true, updatedAt: now }
      : {
          syncPaused: false,
          lastErrorCode: null,
          lastErrorMessage: null,
          lastErrorAt: null,
          updatedAt: now,
        };
    database.sqlite.transaction(() => {
      for (const id of uniqueIds) {
        database.db.update(providerAccounts).set(update).where(eq(providerAccounts.id, id)).run();
      }
    })();
    const summaries = new Map(listAccountSummaries(database).map((item) => [item.id, item]));
    const updated = uniqueIds.flatMap((id) => {
      const summary = summaries.get(id);
      return summary ? [summary] : [];
    });
    request.log.info(
      { accountCount: updated.length, paused: parsed.data.paused },
      "Account sync pause updated",
    );
    return accountSyncPausedBatchResponseSchema.parse({ updated });
  });

  app.post("/test-connection", async (request) => {
    const parsed = accountConnectionTestSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new HttpError(400, "VALIDATION_ERROR", "Invalid connection test.", parsed.error.issues);
    }
    const availability = PROVIDER_AVAILABILITY[parsed.data.provider];
    if (!availability.available) {
      throw new HttpError(422, "VALIDATION_ERROR", availability.reason ?? "Provider unavailable.");
    }
    const kind = parsed.data.kind ?? (isLiveProvider(parsed.data.provider) ? "live" : "mock");
    if (kind === "live" && !isLiveProvider(parsed.data.provider)) {
      return testResult(
        false,
        0,
        `${PROVIDER_LABELS[parsed.data.provider]} 还没有真实 API 适配器。`,
      );
    }
    if (kind === "live" && !hasRequiredCredentials(parsed.data.provider, parsed.data.credentials)) {
      return testResult(false, 0, credentialMessage(parsed.data.provider));
    }
    if (kind === "mock") assertMockEnabled(config);

    let domainInventory: string[] | undefined;
    if (kind === "live" && parsed.data.provider === "wix") {
      const inventory = parseWixInventory(parsed.data.domainInventory);
      if (inventory.error) return testResult(false, 0, inventory.error);
      domainInventory = inventory.domains;
    }

    const adapter = createProvider(parsed.data.provider, kind);
    const started = Date.now();
    const result = await adapter.testConnection({
      accountId: "probe",
      provider: parsed.data.provider,
      mode: "read_only",
      credentials: parsed.data.credentials ?? { apiKey: "", apiSecret: "" },
      ...(domainInventory ? { domainInventory } : {}),
      now: new Date(),
    });
    return testResult(result.ok, Date.now() - started, result.message);
  });

  app.post("/:id/test", async (request) => {
    const id = (request.params as { id: string }).id;
    const row = getAccountRow(database, id);
    if (!row) throw new HttpError(404, "NOT_FOUND", "Account not found.");
    const parsedBody = accountTestRequestSchema.safeParse(request.body ?? {});
    if (!parsedBody.success) {
      throw new HttpError(
        400,
        "VALIDATION_ERROR",
        "Invalid account test request.",
        parsedBody.error.issues,
      );
    }
    const provider = row.providerId as ProviderId;
    let domainInventory: string[] | undefined;
    if (provider === "wix") {
      if (parsedBody.data.domainInventory !== undefined) {
        const inventory = parseWixInventory(parsedBody.data.domainInventory);
        if (inventory.error) {
          throw new HttpError(400, "VALIDATION_ERROR", inventory.error);
        }
        domainInventory = inventory.domains;
      } else {
        domainInventory = accountDomainInventory(row);
      }
    }
    const adapter = createProvider(provider, row.kind as "live" | "mock");
    const started = Date.now();
    let credentials: CredentialInput;
    try {
      credentials = accountCredentials(row, config.masterKey);
    } catch {
      throw new HttpError(422, "CREDENTIALS_INVALID", "保存的凭据无法解密，请重新填写。");
    }
    const result = await adapter.testConnection({
      accountId: row.id,
      provider,
      mode: row.mode as AccountSummary["mode"],
      credentials,
      ...(domainInventory ? { domainInventory } : {}),
      now: new Date(),
    });
    const checkedAt = new Date();
    database.db
      .update(providerAccounts)
      .set({
        status: result.ok ? "connected" : "error",
        lastCheckedAt: checkedAt,
        ...(result.ok ? { lastErrorCode: null, lastErrorMessage: null, lastErrorAt: null } : {}),
        updatedAt: checkedAt,
      })
      .where(eq(providerAccounts.id, id))
      .run();
    return testResult(result.ok, Date.now() - started, result.message);
  });

  app.post("/:id/remove", async (request, reply) => {
    const id = (request.params as { id: string }).id;
    const parsed = accountRemoveRequestSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      throw new HttpError(400, "VALIDATION_ERROR", "Invalid account removal.", parsed.error.issues);
    }
    const result = removeAccount(database, config, syncRuns, id, parsed.data);
    request.log.info(
      {
        accountId: result.accountId,
        label: result.label,
        domainCount: result.domainCount,
        configFile: result.configRow.file,
        configRow: result.configRow.row,
        configRowRemoved: result.configRow.removed,
      },
      "Account removed",
    );
    return reply.send(accountRemoveResultSchema.parse(result));
  });

  app.post("/:id/sync", async (request) => {
    const id = (request.params as { id: string }).id;
    const row = getAccountRow(database, id);
    if (!row) throw new HttpError(404, "NOT_FOUND", "Account not found.");
    if (row.kind !== "live") {
      throw new HttpError(400, "SYNC_NOT_SUPPORTED", "Mock 账号不需要同步。");
    }
    try {
      const result = await syncAccountDomains(database, config, id);
      request.log.info({ accountId: id, ...result }, "Provider account synced");
    } catch (error) {
      throw new HttpError(
        502,
        "SYNC_FAILED",
        error instanceof Error
          ? error.message
          : `${PROVIDER_LABELS[row.providerId as ProviderId]} 域名同步失败。`,
      );
    }
    return accountSummary(database, id);
  });
}
