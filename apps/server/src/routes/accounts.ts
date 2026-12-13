import {
  type AccountSummary,
  accountConnectionTestSchema,
  accountCreateSchema,
  accountTestResultSchema,
  accountUpdateSchema,
  PROVIDER_AVAILABILITY,
} from "@domain-dashboard/shared";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { getAccountRow, listAccountSummaries, toAccountSummary } from "../accounts/repository.js";
import type { AppConfig } from "../config.js";
import type { AppDatabase } from "../db/client.js";
import { providerAccounts } from "../db/schema.js";
import { countDomainsByAccount } from "../domains/query.js";
import { HttpError } from "../http/errors.js";
import { createProvider } from "../providers/index.js";
import { encryptCredentials } from "../security/credentials.js";
import { createMockAccount } from "../services/seed.js";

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
    const row = getAccountRow(database, created.id);
    if (!row) throw new HttpError(500, "INTERNAL", "Account creation failed.");
    const summary: AccountSummary = toAccountSummary(row, created.domainCount);
    return reply.code(201).send(summary);
  });

  app.patch("/:id", async (request) => {
    const id = (request.params as { id: string }).id;
    const parsed = accountUpdateSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new HttpError(400, "VALIDATION_ERROR", "Invalid account update.", parsed.error.issues);
    }
    const row = getAccountRow(database, id);
    if (!row) throw new HttpError(404, "NOT_FOUND", "Account not found.");

    const update: Partial<typeof providerAccounts.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (parsed.data.label) update.label = parsed.data.label;
    if (parsed.data.mode) update.mode = parsed.data.mode;
    if (parsed.data.credentials) {
      update.credentialsCiphertext = encryptCredentials(parsed.data.credentials, config.masterKey);
    }
    database.db.update(providerAccounts).set(update).where(eq(providerAccounts.id, id)).run();
    const updated = getAccountRow(database, id);
    if (!updated) throw new HttpError(500, "INTERNAL", "Account update failed.");
    const counts = countDomainsByAccount(database);
    return toAccountSummary(updated, counts.get(id) ?? 0);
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
    const adapter = createProvider(parsed.data.provider);
    const started = Date.now();
    await new Promise((resolve) => setTimeout(resolve, 40));
    const result = await adapter.testConnection({
      accountId: "probe",
      provider: parsed.data.provider,
      mode: "read_only",
      credentials: parsed.data.credentials ?? { apiKey: "", apiSecret: "" },
      now: new Date(),
    });
    const checkedAt = new Date();
    return accountTestResultSchema.parse({
      ok: result.ok,
      status: result.ok ? "connected" : "error",
      latencyMs: Date.now() - started,
      checkedAt: checkedAt.toISOString(),
      message: result.message,
    });
  });

  app.post("/:id/test", async (request) => {
    const id = (request.params as { id: string }).id;
    const row = getAccountRow(database, id);
    if (!row) throw new HttpError(404, "NOT_FOUND", "Account not found.");
    const adapter = createProvider(row.providerId as AccountSummary["provider"]);
    const started = Date.now();
    await new Promise((resolve) => setTimeout(resolve, 40));
    const result = await adapter.testConnection({
      accountId: row.id,
      provider: row.providerId as AccountSummary["provider"],
      mode: row.mode as AccountSummary["mode"],
      credentials: { apiKey: "", apiSecret: "" },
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
    return accountTestResultSchema.parse({
      ok: result.ok,
      status: result.ok ? "connected" : "error",
      latencyMs: Date.now() - started,
      checkedAt: checkedAt.toISOString(),
      message: result.message,
    });
  });
}
