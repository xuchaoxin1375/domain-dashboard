import {
  type AccountSummary,
  accountConnectionTestSchema,
  accountCreateSchema,
  accountTestResultSchema,
  accountUpdateSchema,
  PROVIDER_AVAILABILITY,
  PROVIDER_CREDENTIAL_KIND,
  PROVIDER_LABELS,
  type ProviderId,
} from "@domain-dashboard/shared";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { accountSummary, createLiveAccount } from "../accounts/live.js";
import { accountCredentials, getAccountRow, listAccountSummaries } from "../accounts/repository.js";
import type { AppConfig } from "../config.js";
import type { AppDatabase } from "../db/client.js";
import { providerAccounts } from "../db/schema.js";
import { syncAccountDomains } from "../domains/sync.js";
import { HttpError } from "../http/errors.js";
import { createProvider, isLiveProvider } from "../providers/index.js";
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

function credentialMessage(provider: ProviderId): string {
  return PROVIDER_CREDENTIAL_KIND[provider] === "token"
    ? `${PROVIDER_LABELS[provider]} 需要 API Token。`
    : `${PROVIDER_LABELS[provider]} 需要 API Key 和 API Secret。`;
}

function hasRequiredCredentials(
  provider: ProviderId,
  credentials: { apiKey: string; apiSecret: string } | undefined,
): credentials is { apiKey: string; apiSecret: string } {
  if (!credentials) return false;
  return PROVIDER_CREDENTIAL_KIND[provider] === "token"
    ? Boolean(credentials.apiKey)
    : Boolean(credentials.apiKey && credentials.apiSecret);
}

export function registerAccountRoutes(
  app: FastifyInstance,
  database: AppDatabase,
  config: AppConfig,
): void {
  app.get("/", async () => ({ items: listAccountSummaries(database) }));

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

    if (isLiveProvider(data.provider)) {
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
          "Initial Spaceship sync failed",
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
        throw new HttpError(422, "PROVIDER_AUTH", probe.message ?? "Spaceship 凭据校验失败。");
      }
    }

    const now = new Date();
    const update: Partial<typeof providerAccounts.$inferInsert> = { updatedAt: now };
    if (parsed.data.label) update.label = parsed.data.label;
    if (parsed.data.mode) update.mode = parsed.data.mode;
    if (parsed.data.credentials) {
      update.credentialsCiphertext = encryptCredentials(parsed.data.credentials, config.masterKey);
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
        request.log.warn(
          { err: error, accountId: id },
          "Spaceship sync after credential update failed",
        );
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

    if (
      isLiveProvider(parsed.data.provider) &&
      !hasRequiredCredentials(parsed.data.provider, parsed.data.credentials)
    ) {
      return testResult(false, 0, credentialMessage(parsed.data.provider));
    }

    const adapter = createProvider(
      parsed.data.provider,
      isLiveProvider(parsed.data.provider) ? "live" : "mock",
    );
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
        updatedAt: checkedAt,
      })
      .where(eq(providerAccounts.id, id))
      .run();
    return testResult(result.ok, Date.now() - started, result.message);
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
      request.log.info({ accountId: id, ...result }, "Spaceship account synced");
    } catch (error) {
      throw new HttpError(
        502,
        "SYNC_FAILED",
        error instanceof Error ? error.message : "Spaceship 域名同步失败。",
      );
    }
    return accountSummary(database, id);
  });
}
