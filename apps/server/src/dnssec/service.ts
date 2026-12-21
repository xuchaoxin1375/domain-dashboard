import { randomUUID } from "node:crypto";
import {
  type DnssecDisableResult,
  type DomainDnssecStatus,
  PROVIDER_DNSSEC_SUPPORTED,
  type ProviderId,
} from "@domain-dashboard/shared";
import { eq } from "drizzle-orm";
import { accountCredentials } from "../accounts/repository.js";
import type { AppConfig } from "../config.js";
import type { AppDatabase } from "../db/client.js";
import { domains, operationItems, operations, providerAccounts } from "../db/schema.js";
import { domainRowToProviderDomain } from "../domains/provider-domain.js";
import { HttpError } from "../http/errors.js";
import { createProvider } from "../providers/index.js";
import { OpenProviderApiError } from "../providers/openprovider/api.js";
import type {
  ProviderContext,
  ProviderDnssecSnapshot,
  ProviderDnssecWriteResult,
} from "../providers/types.js";

type OperationRow = typeof operations.$inferSelect;
type OperationItemRow = typeof operationItems.$inferSelect;

function parseJson<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function providerErrorInfo(error: unknown): { code: string; message: string } {
  if (error instanceof OpenProviderApiError) {
    return { code: error.code, message: error.message };
  }
  return {
    code: "PROVIDER_ERROR",
    message: error instanceof Error ? error.message : "OpenProvider 请求失败。",
  };
}

function operationSummary(itemStatus: "succeeded" | "unknown" | "failed") {
  return {
    total: 1,
    succeeded: itemStatus === "succeeded" ? 1 : 0,
    failed: itemStatus === "failed" ? 1 : 0,
    unknown: itemStatus === "unknown" ? 1 : 0,
    skipped: 0,
  };
}

function resultFromStored(operation: OperationRow, item: OperationItemRow): DnssecDisableResult {
  const before = parseJson<{ dnssec?: DomainDnssecStatus }>(item.beforeJson, {});
  const readback = item.readbackJson
    ? parseJson<{ dnssec?: DomainDnssecStatus | null }>(item.readbackJson, {})
    : null;
  const beforeStatus: DomainDnssecStatus = before.dnssec ?? "unknown";
  const readbackStatus: DomainDnssecStatus | null = readback?.dnssec ?? null;
  const status: DnssecDisableResult["status"] =
    operation.status === "interrupted"
      ? "interrupted"
      : item.status === "succeeded"
        ? "succeeded"
        : item.status === "unknown"
          ? "unknown"
          : "failed";
  return {
    operationId: operation.id,
    status,
    changed: status === "succeeded" && beforeStatus !== "disabled",
    beforeStatus,
    readbackStatus,
    errorCode: item.errorCode ?? null,
    errorMessage: item.errorMessage ?? null,
  };
}

function storedResult(
  database: AppDatabase,
  domainId: string,
  idempotencyKey: string,
): DnssecDisableResult | null {
  const operation = database.db
    .select()
    .from(operations)
    .where(eq(operations.idempotencyKey, idempotencyKey))
    .get();
  if (!operation) return null;
  const item = database.db
    .select()
    .from(operationItems)
    .where(eq(operationItems.operationId, operation.id))
    .get();
  if (operation.action !== "dnssec.disable" || !item || item.domainId !== domainId) {
    throw new HttpError(409, "IDEMPOTENCY_CONFLICT", "同一幂等键已用于其他域名或其他操作。");
  }
  if (operation.status === "queued" || operation.status === "running") {
    throw new HttpError(409, "IDEMPOTENCY_CONFLICT", "相同幂等键的请求仍在处理中，请稍后重试。");
  }
  return resultFromStored(operation, item);
}

function updateLocalDomainDnssec(
  database: AppDatabase,
  domainId: string,
  snapshot: ProviderDnssecSnapshot,
  now: Date,
): void {
  const row = database.db.select().from(domains).where(eq(domains.id, domainId)).get();
  if (!row) return;
  const flags = parseJson<Record<string, unknown>>(row.flagsJson, {});
  const raw = parseJson<Record<string, unknown>>(row.rawJson, {});
  const isDnssecEnabled = snapshot.isDnssecEnabled ?? false;
  const dnssec = snapshot.dnssec ?? "unsigned";
  const nextFlags = {
    ...flags,
    isDnssecEnabled,
    dnssec,
  };
  const nextRaw = {
    ...raw,
    is_dnssec_enabled: isDnssecEnabled,
    dnssec,
    dnssec_keys: snapshot.dnssecKeys ?? [],
  };
  database.db
    .update(domains)
    .set({
      flagsJson: JSON.stringify(nextFlags),
      rawJson: JSON.stringify(nextRaw),
      detailSyncedAt: now,
    })
    .where(eq(domains.id, domainId))
    .run();
}

interface FinalizeInput {
  operationId: string;
  itemId: string;
  status: "succeeded" | "unknown" | "failed";
  beforeStatus: DomainDnssecStatus;
  readbackStatus: DomainDnssecStatus | null;
  errorCode: string | null;
  errorMessage: string | null;
}

function finalizeOperation(database: AppDatabase, input: FinalizeInput): DnssecDisableResult {
  const now = new Date();
  const itemStatus = input.status;
  const operationStatus = input.status === "succeeded" ? "succeeded" : "failed";
  const readbackJson =
    input.readbackStatus === null
      ? null
      : JSON.stringify({
          dnssec: input.readbackStatus,
          verified: input.readbackStatus === "disabled",
        });
  database.sqlite.transaction(() => {
    database.db
      .update(operationItems)
      .set({
        status: itemStatus,
        beforeJson: JSON.stringify({ dnssec: input.beforeStatus }),
        afterJson: JSON.stringify({ dnssec: "disabled" }),
        readbackJson,
        errorCode: input.errorCode,
        errorMessage: input.errorMessage,
        attempts: 1,
      })
      .where(eq(operationItems.id, input.itemId))
      .run();
    database.db
      .update(operations)
      .set({
        status: operationStatus,
        finishedAt: now,
        summaryJson: JSON.stringify(operationSummary(itemStatus)),
      })
      .where(eq(operations.id, input.operationId))
      .run();
  })();
  return {
    operationId: input.operationId,
    status: input.status,
    changed: input.status === "succeeded" && input.beforeStatus !== "disabled",
    beforeStatus: input.beforeStatus,
    readbackStatus: input.readbackStatus,
    errorCode: input.errorCode,
    errorMessage: input.errorMessage,
  };
}

export async function disableDomainDnssec(
  database: AppDatabase,
  config: AppConfig,
  domainId: string,
  input: { idempotencyKey: string },
): Promise<DnssecDisableResult> {
  const existing = storedResult(database, domainId, input.idempotencyKey);
  if (existing) return existing;

  const row = database.db
    .select({ domain: domains, account: providerAccounts })
    .from(domains)
    .innerJoin(providerAccounts, eq(domains.accountId, providerAccounts.id))
    .where(eq(domains.id, domainId))
    .get();
  if (!row) throw new HttpError(404, "NOT_FOUND", "Domain not found.");

  const account = row.account;
  const provider = account.providerId as ProviderId;
  if (
    account.kind !== "live" ||
    provider !== "openprovider" ||
    !PROVIDER_DNSSEC_SUPPORTED[provider]
  ) {
    throw new HttpError(
      422,
      "DNSSEC_UNSUPPORTED",
      "只有 OpenProvider 可写真实账号支持关闭 DNSSEC。",
    );
  }
  if (account.mode !== "read_write") {
    throw new HttpError(409, "INELIGIBLE_DOMAIN", "只读账号不能关闭 DNSSEC。");
  }

  const adapter = createProvider("openprovider", "live");
  if (!adapter.readDnssec || !adapter.disableDnssec) {
    throw new HttpError(422, "DNSSEC_UNSUPPORTED", "当前注册商适配器不支持关闭 DNSSEC。");
  }
  const readDnssec = adapter.readDnssec.bind(adapter);
  const disableDnssec = adapter.disableDnssec.bind(adapter);

  let credentials: ReturnType<typeof accountCredentials>;
  try {
    credentials = accountCredentials(account, config.masterKey);
  } catch {
    throw new HttpError(422, "CREDENTIALS_INVALID", "保存的凭据无法解密，请重新填写。");
  }

  const ctx: ProviderContext = {
    accountId: account.id,
    provider: "openprovider",
    mode: account.mode as ProviderContext["mode"],
    credentials,
    now: new Date(),
  };
  const providerDomain = domainRowToProviderDomain(row.domain);

  const operationId = randomUUID();
  const itemId = randomUUID();
  const now = new Date();
  database.sqlite.transaction(() => {
    database.db
      .insert(operations)
      .values({
        id: operationId,
        action: "dnssec.disable",
        status: "running",
        idempotencyKey: input.idempotencyKey,
        requestId: randomUUID(),
        createdAt: now,
        startedAt: now,
        summaryJson: JSON.stringify(operationSummary("unknown")),
      })
      .run();
    database.db
      .insert(operationItems)
      .values({
        id: itemId,
        operationId,
        domainId: row.domain.id,
        domainName: row.domain.name,
        status: "running",
        beforeJson: "{}",
        afterJson: "{}",
        attempts: 0,
      })
      .run();
  })();

  let before: ProviderDnssecSnapshot;
  try {
    before = await readDnssec(ctx, providerDomain);
  } catch (error) {
    const info = providerErrorInfo(error);
    return finalizeOperation(database, {
      operationId,
      itemId,
      status: "failed",
      beforeStatus: "unknown",
      readbackStatus: null,
      errorCode: info.code,
      errorMessage: info.message,
    });
  }

  if (before.status === "disabled") {
    updateLocalDomainDnssec(database, row.domain.id, before, new Date());
    return finalizeOperation(database, {
      operationId,
      itemId,
      status: "succeeded",
      beforeStatus: "disabled",
      readbackStatus: "disabled",
      errorCode: null,
      errorMessage: null,
    });
  }

  let writeResult: ProviderDnssecWriteResult;
  try {
    writeResult = await disableDnssec(ctx, providerDomain);
  } catch (error) {
    const info = providerErrorInfo(error);
    return finalizeOperation(database, {
      operationId,
      itemId,
      status: info.code === "PROVIDER_UNAVAILABLE" ? "unknown" : "failed",
      beforeStatus: before.status,
      readbackStatus: null,
      errorCode: info.code,
      errorMessage:
        info.code === "PROVIDER_UNAVAILABLE"
          ? "写入请求未收到注册商响应，无法确认 DNSSEC 是否已关闭；请到 OpenProvider 后台核对。"
          : info.message,
    });
  }

  if (!writeResult.ok) {
    const errorCode = writeResult.errorCode ?? "PROVIDER_ERROR";
    const errorMessage = writeResult.errorMessage ?? "注册商拒绝了本次变更。";
    const uncertain = errorCode === "PROVIDER_UNAVAILABLE";
    return finalizeOperation(database, {
      operationId,
      itemId,
      status: uncertain ? "unknown" : "failed",
      beforeStatus: before.status,
      readbackStatus: null,
      errorCode,
      errorMessage: uncertain
        ? "写入请求未收到注册商响应，无法确认 DNSSEC 是否已关闭；请到 OpenProvider 后台核对。"
        : errorMessage,
    });
  }

  const readback = writeResult.readback ?? null;
  if (!readback) {
    return finalizeOperation(database, {
      operationId,
      itemId,
      status: "unknown",
      beforeStatus: before.status,
      readbackStatus: null,
      errorCode: "READBACK_UNVERIFIED",
      errorMessage:
        "写入请求已提交，但回读失败，无法确认 DNSSEC 已关闭；请到 OpenProvider 后台核对。",
    });
  }

  if (readback.status === "disabled") {
    updateLocalDomainDnssec(database, row.domain.id, readback, new Date());
    return finalizeOperation(database, {
      operationId,
      itemId,
      status: "succeeded",
      beforeStatus: before.status,
      readbackStatus: "disabled",
      errorCode: null,
      errorMessage: null,
    });
  }

  return finalizeOperation(database, {
    operationId,
    itemId,
    status: "unknown",
    beforeStatus: before.status,
    readbackStatus: readback.status,
    errorCode: "READBACK_MISMATCH",
    errorMessage:
      "注册商回读仍显示 DNSSEC 开启或无法确认，关闭未生效；请稍后重新同步或到 OpenProvider 后台核对。",
  });
}
