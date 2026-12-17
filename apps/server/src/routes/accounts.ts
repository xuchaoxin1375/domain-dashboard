import {
  type AccountSummary,
  accountConnectionTestSchema,
  accountCreateSchema,
  accountRemoveRequestSchema,
  accountRemoveResultSchema,
  accountTestResultSchema,
  accountUpdateSchema,
  namesiloBillingOverviewSchema,
  namesiloOrderDetailSchema,
  namesiloOrderNumberSchema,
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
import { accountCredentials, getAccountRow, listAccountSummaries } from "../accounts/repository.js";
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

function credentialMessage(provider: ProviderId): string {
  const kind = PROVIDER_CREDENTIAL_KIND[provider];
  if (kind === "token") {
    return provider === "namesilo"
      ? `${PROVIDER_LABELS[provider]} 需要 API Key。`
      : `${PROVIDER_LABELS[provider]} 需要 API Token。`;
  }
  if (kind === "username-password-or-token") {
    return `${PROVIDER_LABELS[provider]} 需要用户名和密码，或 API Token。`;
  }
  return `${PROVIDER_LABELS[provider]} 需要 API Key 和 API Secret。`;
}

function hasRequiredCredentials(
  provider: ProviderId,
  credentials: { apiKey: string; apiSecret: string } | undefined,
): credentials is { apiKey: string; apiSecret: string } {
  if (!credentials) return false;
  const kind = PROVIDER_CREDENTIAL_KIND[provider];
  // apiSecret 为空表示 OpenProvider 直接使用 API Token；非空表示用户名/密码。
  if (kind === "username-password-or-token") return Boolean(credentials.apiKey);
  return kind === "token"
    ? Boolean(credentials.apiKey)
    : Boolean(credentials.apiKey && credentials.apiSecret);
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
      const result = await createLiveAccount(database, config, {
        provider: data.provider,
        label: data.label,
        mode: data.mode,
        credentials: data.credentials,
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

    if (parsed.data.credentials && isLiveProvider(row.providerId as ProviderId)) {
      if (!hasRequiredCredentials(row.providerId as ProviderId, parsed.data.credentials)) {
        throw new HttpError(
          400,
          "CREDENTIALS_REQUIRED",
          credentialMessage(row.providerId as ProviderId),
        );
      }
      const adapter = createProvider(row.providerId as ProviderId, row.kind as "live" | "mock");
      const probe = await adapter.testConnection({
        accountId: row.id,
        provider: row.providerId as ProviderId,
        mode: (parsed.data.mode ?? row.mode) as AccountSummary["mode"],
        credentials: parsed.data.credentials,
        now: new Date(),
      });
      if (!probe.ok) {
        throw new HttpError(
          422,
          "PROVIDER_AUTH",
          probe.message ?? `${PROVIDER_LABELS[row.providerId as ProviderId]} 凭据校验失败。`,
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
      if (isLiveProvider(row.providerId as ProviderId)) {
        update.status = "connected";
        update.lastCheckedAt = now;
      }
    }
    database.db.update(providerAccounts).set(update).where(eq(providerAccounts.id, id)).run();

    if (parsed.data.credentials && isLiveProvider(row.providerId as ProviderId)) {
      try {
        await syncAccountDomains(database, config, id);
      } catch (error) {
        request.log.warn({ err: error, accountId: id }, "Sync after credential update failed");
      }
    }

    return accountSummary(database, id);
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

    const adapter = createProvider(parsed.data.provider, kind);
    const started = Date.now();
    const result = await adapter.testConnection({
      accountId: "probe",
      provider: parsed.data.provider,
      mode: "read_only",
      credentials: parsed.data.credentials ?? { apiKey: "", apiSecret: "" },
      now: new Date(),
    });
    return testResult(result.ok, Date.now() - started, result.message);
  });

  app.post("/:id/test", async (request) => {
    const id = (request.params as { id: string }).id;
    const row = getAccountRow(database, id);
    if (!row) throw new HttpError(404, "NOT_FOUND", "Account not found.");
    const adapter = createProvider(row.providerId as ProviderId, row.kind as "live" | "mock");
    const started = Date.now();
    let credentials: { apiKey: string; apiSecret: string };
    try {
      credentials = accountCredentials(row, config.masterKey);
    } catch {
      throw new HttpError(422, "CREDENTIALS_INVALID", "保存的凭据无法解密，请重新填写。");
    }
    const result = await adapter.testConnection({
      accountId: row.id,
      provider: row.providerId as ProviderId,
      mode: row.mode as AccountSummary["mode"],
      credentials,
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
