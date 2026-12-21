import { randomUUID } from "node:crypto";
import {
  type AccountMode,
  DNSSEC_DS_COOLDOWN_MS,
  emptyOperationSummary,
  isDnssecRiskCode,
  MAX_NAMESERVER_BATCH,
  MAX_NAMESERVER_SELECTION,
  type NameserverPlan,
  type NameserverPlanRequest,
  type NameserverPreview,
  type NameserverPreviewRequest,
  normalizeOperationSummary,
  type Operation,
  type OperationItem,
  type OperationStatus,
  type OperationSummary,
  operationAbortReason,
  PROVIDER_NAMESERVER_LIMITS,
  type ProviderId,
  resolveDomainDnssecStatus,
  summarizeOperationItems,
} from "@domain-dashboard/shared";
import { and, eq, gte, inArray } from "drizzle-orm";
import { accountCredentials, getAccountRow } from "../accounts/repository.js";
import type { AppConfig } from "../config.js";
import type { AppDatabase } from "../db/client.js";
import {
  domains,
  nameserverPreviews,
  operationItems,
  operations,
  providerAccounts,
} from "../db/schema.js";
import { domainRowToProviderDomain } from "../domains/provider-domain.js";
import { HttpError } from "../http/errors.js";
import { createProvider } from "../providers/index.js";

const PREVIEW_TTL_MS = 10 * 60_000;
const LIVE_WRITE_INTERVAL_MS = 2_000;
const MOCK_WRITE_INTERVAL_MS = 15;
const ABNORMAL_STATUSES = new Set(["suspended", "pending_verification", "grace", "redemption"]);

/** Minimum delay between provider writes. Live providers are throttled conservatively. */
export function writeIntervalMs(kind: string): number {
  return kind === "live" ? LIVE_WRITE_INTERVAL_MS : MOCK_WRITE_INTERVAL_MS;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function fqdn(value: string): boolean {
  return /^(?=.{1,253}$)(?!-)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(value);
}

export function normalizeTargetNameservers(values: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of values) {
    const value = raw.trim().toLowerCase().replace(/\.$/, "");
    if (!fqdn(value)) {
      throw new HttpError(
        400,
        "INVALID_NAMESERVER",
        `Invalid nameserver: ${raw}. Use a lowercase FQDN, not an IP.`,
      );
    }
    if (seen.has(value)) {
      throw new HttpError(400, "INVALID_NAMESERVER", `Duplicate nameserver: ${value}.`);
    }
    seen.add(value);
    result.push(value);
  }
  if (result.length < 2 || result.length > 6) {
    throw new HttpError(400, "INVALID_NAMESERVER", "Use between 2 and 6 nameservers.");
  }
  return result;
}

function parseJson<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function requiredDnssecRiskCodesForItems(
  items: Array<{ eligible: boolean; riskCodes: string[] }>,
): string[] {
  const codes = new Set<string>();
  for (const item of items) {
    if (!item.eligible) continue;
    for (const code of item.riskCodes) {
      if (isDnssecRiskCode(code)) codes.add(code);
    }
  }
  return [...codes];
}

function domainRows(database: AppDatabase, ids: string[]) {
  return database.db
    .select({ domain: domains, account: providerAccounts })
    .from(domains)
    .innerJoin(providerAccounts, eq(domains.accountId, providerAccounts.id))
    .where(inArray(domains.id, ids))
    .all();
}

type PreviewItemWithDiff = NameserverPreview["items"][number] & {
  added: string[];
  removed: string[];
};

interface PreviewBuild {
  ids: string[];
  targets: string[];
  items: PreviewItemWithDiff[];
  preview: Omit<NameserverPreview, "id" | "expiresAt">;
}

function buildPreview(
  database: AppDatabase,
  input: { domainIds: string[]; targetNameservers: string[] },
): PreviewBuild {
  const ids = [...new Set(input.domainIds)];
  const rows = domainRows(database, ids);
  if (rows.length !== ids.length) {
    const found = new Set(rows.map((row) => row.domain.id));
    throw new HttpError(404, "NOT_FOUND", "One or more domains were not found.", {
      missing: ids.filter((id) => !found.has(id)),
    });
  }

  const targets = normalizeTargetNameservers(input.targetNameservers);
  const targetSet = new Set(targets);
  const recentCutoff = new Date(Date.now() - DNSSEC_DS_COOLDOWN_MS);
  const recentDisabledRows =
    ids.length === 0
      ? []
      : database.db
          .select({ domainId: operationItems.domainId })
          .from(operations)
          .innerJoin(operationItems, eq(operationItems.operationId, operations.id))
          .where(
            and(
              eq(operations.action, "dnssec.disable"),
              eq(operations.status, "succeeded"),
              gte(operations.finishedAt, recentCutoff),
              inArray(operationItems.domainId, ids),
            ),
          )
          .all();
  const recentlyDisabled = new Set(
    recentDisabledRows
      .map((row) => row.domainId)
      .filter((value): value is string => typeof value === "string"),
  );
  const items = rows.map(({ domain, account }): PreviewItemWithDiff => {
    const current = parseJson<Array<{ host: string }>>(domain.nameserversJson, []).map((ns) =>
      ns.host.toLowerCase(),
    );
    const flags = parseJson<Record<string, unknown>>(domain.flagsJson, {});
    const added = targets.filter((host) => !current.includes(host));
    const removed = current.filter((host) => !targetSet.has(host));
    const riskCodes: string[] = [];
    if (account.mode !== "read_write") riskCodes.push("READ_ONLY_ACCOUNT");
    if (ABNORMAL_STATUSES.has(domain.statusNorm)) riskCodes.push("ABNORMAL_STATUS");
    if (added.length === 0 && removed.length === 0) riskCodes.push("ALREADY_MATCHING");
    if (flags.nameserversKnown === false) riskCodes.push("CURRENT_NAMESERVERS_UNKNOWN");
    if (
      domain.providerId === "openprovider" &&
      typeof flags.nsGroup === "string" &&
      flags.nsGroup.trim() !== ""
    ) {
      riskCodes.push("NS_GROUP_RESET");
    }
    const provider = domain.providerId as ProviderId;
    const limit = PROVIDER_NAMESERVER_LIMITS[provider] ?? { min: 2, max: 6 };
    const withinProviderLimit = targets.length >= limit.min && targets.length <= limit.max;
    if (!withinProviderLimit) riskCodes.push("PROVIDER_NAMESERVER_LIMIT");
    if (account.kind === "live") {
      const dnssecStatus = resolveDomainDnssecStatus(provider, flags);
      if (dnssecStatus === "enabled") riskCodes.push("DNSSEC_ENABLED");
      else if (dnssecStatus === "unknown") riskCodes.push("DNSSEC_STATUS_UNKNOWN");
      if (dnssecStatus !== "enabled" && recentlyDisabled.has(domain.id)) {
        riskCodes.push("DNSSEC_RECENTLY_DISABLED");
      }
    }
    return {
      domainId: domain.id,
      name: domain.name,
      accountId: account.id,
      accountLabel: account.label,
      provider,
      accountMode: account.mode as AccountMode,
      accountStatus: account.status as NameserverPreview["items"][number]["accountStatus"],
      accountBlocked: account.status === "error" && account.lastErrorCode === "PROVIDER_AUTH",
      statusNorm: domain.statusNorm as NameserverPreview["items"][number]["statusNorm"],
      currentNameservers: current,
      targetNameservers: targets,
      changes: {
        added: added.length,
        removed: removed.length,
        unchanged: current.filter((host) => targetSet.has(host)).length,
      },
      eligible: account.mode === "read_write" && withinProviderLimit,
      riskCodes,
      added,
      removed,
    };
  });

  const readOnly = items.filter((item) => item.riskCodes.includes("READ_ONLY_ACCOUNT"));
  const abnormal = items.filter((item) => item.riskCodes.includes("ABNORMAL_STATUS"));
  const matching = items.filter((item) => item.riskCodes.includes("ALREADY_MATCHING"));
  const groupReset = items.filter((item) => item.riskCodes.includes("NS_GROUP_RESET"));
  const unknownCurrent = items.filter((item) =>
    item.riskCodes.includes("CURRENT_NAMESERVERS_UNKNOWN"),
  );
  const limitItems = items.filter((item) => item.riskCodes.includes("PROVIDER_NAMESERVER_LIMIT"));
  const risks: NameserverPreview["risks"] = [];
  if (readOnly.length > 0) {
    risks.push({
      code: "READ_ONLY_ACCOUNT",
      message: `${readOnly.length} 个域名属于只读账号，不能执行变更。`,
      domainIds: readOnly.map((item) => item.domainId),
    });
  }
  if (abnormal.length > 0) {
    risks.push({
      code: "ABNORMAL_STATUS",
      message: `${abnormal.length} 个域名处于被停止解析、待验证、宽限或赎回状态，注册商可能拒绝变更。`,
      domainIds: abnormal.map((item) => item.domainId),
    });
  }
  if (matching.length > 0) {
    risks.push({
      code: "ALREADY_MATCHING",
      message: `${matching.length} 个域名已经是目标 NS。`,
      domainIds: matching.map((item) => item.domainId),
    });
  }
  if (groupReset.length > 0) {
    risks.push({
      code: "NS_GROUP_RESET",
      message: `${groupReset.length} 个 OpenProvider 域名当前使用 NS 分组；切换为自定义 NS 会解除分组，该写入路径尚未用真实域名验证。`,
      domainIds: groupReset.map((item) => item.domainId),
    });
  }
  if (unknownCurrent.length > 0) {
    risks.push({
      code: "CURRENT_NAMESERVERS_UNKNOWN",
      message: `${unknownCurrent.length} 个域名（Ultahost）当前名称服务器未知：API 不返回当前 NS，无法比较差异；写入后无法回读确认，结果将标记为未知。`,
      domainIds: unknownCurrent.map((item) => item.domainId),
    });
  }
  if (limitItems.length > 0) {
    const details = [
      ...new Set(
        limitItems.map((item) => {
          const limit = PROVIDER_NAMESERVER_LIMITS[item.provider] ?? { min: 2, max: 6 };
          const name =
            item.provider === "ultahost"
              ? "Ultahost"
              : item.provider === "wix"
                ? "Wix"
                : item.provider;
          return limit.min === limit.max
            ? `${name} 仅支持恰好 ${limit.max} 个名称服务器`
            : `${name} 支持 ${limit.min}–${limit.max} 个名称服务器`;
        }),
      ),
    ];
    risks.push({
      code: "PROVIDER_NAMESERVER_LIMIT",
      message: `${limitItems.length} 个域名的目标名称服务器数量不满足注册商限制（${details.join("；")}）。`,
      domainIds: limitItems.map((item) => item.domainId),
    });
  }
  const dnssecEnabledItems = items.filter((item) => item.riskCodes.includes("DNSSEC_ENABLED"));
  if (dnssecEnabledItems.length > 0) {
    risks.push({
      code: "DNSSEC_ENABLED",
      message: `${dnssecEnabledItems.length} 个域名已启用 DNSSEC；直接切换名称服务器可能导致解析失败。请先在注册商处关闭 DNSSEC 或完成密钥迁移，并等待 DS 缓存过期（常见 24–48 小时，可用 dig DS 确认）。`,
      domainIds: dnssecEnabledItems.map((item) => item.domainId),
    });
  }
  const dnssecUnknownItems = items.filter((item) =>
    item.riskCodes.includes("DNSSEC_STATUS_UNKNOWN"),
  );
  if (dnssecUnknownItems.length > 0) {
    risks.push({
      code: "DNSSEC_STATUS_UNKNOWN",
      message: `${dnssecUnknownItems.length} 个域名的 DNSSEC 状态无法通过注册商 API 确认；切换名称服务器前请到注册商后台确认 DNSSEC 已关闭，或在目标 DNS 完成密钥迁移并等待 DS 缓存过期。`,
      domainIds: dnssecUnknownItems.map((item) => item.domainId),
    });
  }
  const dnssecRecentlyDisabledItems = items.filter((item) =>
    item.riskCodes.includes("DNSSEC_RECENTLY_DISABLED"),
  );
  if (dnssecRecentlyDisabledItems.length > 0) {
    risks.push({
      code: "DNSSEC_RECENTLY_DISABLED",
      message: `${dnssecRecentlyDisabledItems.length} 个域名在最近 24 小时内关闭过 DNSSEC；注册局或解析器可能仍缓存旧 DS，请先用 dig DS 或注册局查询确认 DS 已移除后再切换名称服务器。`,
      domainIds: dnssecRecentlyDisabledItems.map((item) => item.domainId),
    });
  }

  const preview: Omit<NameserverPreview, "id" | "expiresAt"> = {
    targetNameservers: targets,
    summary: {
      requested: items.length,
      eligible: items.filter((item) => item.eligible).length,
      ineligible: items.filter((item) => !item.eligible).length,
      alreadyMatching: matching.length,
      riskCount: risks.length,
    },
    items: items.map(({ added: _added, removed: _removed, ...item }) => item),
    risks,
  };

  return { ids, targets, items, preview };
}

export function createPreview(
  database: AppDatabase,
  input: NameserverPreviewRequest,
): NameserverPreview {
  if (input.domainIds.length > MAX_NAMESERVER_BATCH) {
    throw new HttpError(409, "BATCH_TOO_LARGE", `At most ${MAX_NAMESERVER_BATCH} domains.`);
  }
  const built = buildPreview(database, input);
  const now = new Date();
  const previewId = randomUUID();
  const expiresAt = new Date(now.getTime() + PREVIEW_TTL_MS);

  database.db
    .insert(nameserverPreviews)
    .values({
      id: previewId,
      domainIdsJson: JSON.stringify(built.ids),
      targetNameserversJson: JSON.stringify(built.targets),
      itemsJson: JSON.stringify(built.items),
      createdAt: now,
      expiresAt,
    })
    .run();

  return {
    id: previewId,
    expiresAt: expiresAt.toISOString(),
    ...built.preview,
  };
}

export function createPlan(database: AppDatabase, input: NameserverPlanRequest): NameserverPlan {
  if (input.domainIds.length > MAX_NAMESERVER_SELECTION) {
    throw new HttpError(409, "BATCH_TOO_LARGE", `At most ${MAX_NAMESERVER_SELECTION} domains.`);
  }
  return buildPreview(database, input).preview;
}

export function applyPreview(
  database: AppDatabase,
  config: AppConfig,
  input: {
    previewId: string;
    idempotencyKey: string;
    acknowledgedRiskCodes?: string[];
  },
): { operationId: string; status: OperationStatus } {
  const existing = database.db
    .select({ id: operations.id, status: operations.status })
    .from(operations)
    .where(eq(operations.idempotencyKey, input.idempotencyKey))
    .get();
  if (existing) {
    return {
      operationId: existing.id,
      status: existing.status as OperationStatus,
    };
  }

  const preview = database.db
    .select()
    .from(nameserverPreviews)
    .where(eq(nameserverPreviews.id, input.previewId))
    .get();
  if (!preview) throw new HttpError(404, "NOT_FOUND", "Nameserver preview not found.");
  if (preview.consumedAt) throw new HttpError(409, "PREVIEW_CONSUMED", "Preview already consumed.");
  if (preview.expiresAt.getTime() <= Date.now()) {
    throw new HttpError(409, "PREVIEW_EXPIRED", "Preview expired; create a new preview.");
  }

  const storedItems = parseJson<
    Array<NameserverPreview["items"][number] & { added: string[]; removed: string[] }>
  >(preview.itemsJson, []);
  const requiredRiskCodes = requiredDnssecRiskCodesForItems(storedItems);
  if (requiredRiskCodes.length > 0) {
    const acknowledged = new Set(input.acknowledgedRiskCodes ?? []);
    const missing = requiredRiskCodes.filter((code) => !acknowledged.has(code));
    if (missing.length > 0) {
      throw new HttpError(
        409,
        "DNSSEC_ACK_REQUIRED",
        "域名存在 DNSSEC 风险，需要先确认已知晓风险。",
        { riskCodes: missing },
      );
    }
  }
  const rows = domainRows(
    database,
    storedItems.map((item) => item.domainId),
  );
  const byId = new Map(rows.map((row) => [row.domain.id, row]));
  const targetNameservers = parseJson<string[]>(preview.targetNameserversJson, []);
  const ineligible = storedItems
    .filter((item) => {
      const row = byId.get(item.domainId);
      if (row?.account.mode !== "read_write") return true;
      const limit = PROVIDER_NAMESERVER_LIMITS[row.domain.providerId as ProviderId] ?? {
        min: 2,
        max: 6,
      };
      return targetNameservers.length < limit.min || targetNameservers.length > limit.max;
    })
    .map((item) => item.domainId);
  if (ineligible.length > 0) {
    throw new HttpError(409, "INELIGIBLE_DOMAIN", "One or more domains are no longer eligible.", {
      domainIds: ineligible,
    });
  }

  const now = new Date();
  const operationId = randomUUID();
  database.sqlite.transaction(() => {
    database.db
      .insert(operations)
      .values({
        id: operationId,
        action: "nameservers.update",
        status: "queued",
        previewId: preview.id,
        idempotencyKey: input.idempotencyKey,
        requestId: randomUUID(),
        createdAt: now,
        summaryJson: JSON.stringify(emptyOperationSummary(storedItems.length)),
      })
      .run();
    for (const item of storedItems) {
      const row = byId.get(item.domainId);
      if (!row) continue;
      database.db
        .insert(operationItems)
        .values({
          id: randomUUID(),
          operationId,
          domainId: row.domain.id,
          domainName: row.domain.name,
          status: "queued",
          beforeJson: JSON.stringify({ nameservers: item.currentNameservers }),
          afterJson: JSON.stringify({ nameservers: targetNameservers }),
          attempts: 0,
        })
        .run();
    }
    database.db
      .update(nameserverPreviews)
      .set({ consumedAt: now })
      .where(eq(nameserverPreviews.id, preview.id))
      .run();
  })();

  setImmediate(() => {
    void processOperation(database, config, operationId, targetNameservers);
  });

  return { operationId, status: "queued" };
}

async function processOperation(
  database: AppDatabase,
  config: AppConfig,
  operationId: string,
  targetNameservers: string[],
): Promise<void> {
  const startedAt = new Date();
  database.db
    .update(operations)
    .set({ status: "running", startedAt })
    .where(eq(operations.id, operationId))
    .run();

  const items = database.db
    .select()
    .from(operationItems)
    .where(eq(operationItems.operationId, operationId))
    .all();

  let abortReason: ReturnType<typeof operationAbortReason> = null;

  for (const [index, item] of items.entries()) {
    const attempt = item.attempts + 1;
    database.db
      .update(operationItems)
      .set({ status: "running", attempts: attempt })
      .where(eq(operationItems.id, item.id))
      .run();

    const row =
      item.domainId === null
        ? undefined
        : database.db
            .select({ domain: domains, account: providerAccounts })
            .from(domains)
            .innerJoin(providerAccounts, eq(domains.accountId, providerAccounts.id))
            .where(eq(domains.id, item.domainId))
            .get();

    if (!row) {
      database.db
        .update(operationItems)
        .set({
          status: "failed",
          errorCode: "NOT_FOUND",
          errorMessage: "Domain no longer exists.",
        })
        .where(eq(operationItems.id, item.id))
        .run();
      continue;
    }

    if (row.account.mode !== "read_write") {
      database.db
        .update(operationItems)
        .set({
          status: "failed",
          errorCode: "READ_ONLY_ACCOUNT",
          errorMessage: "Account is read-only.",
        })
        .where(eq(operationItems.id, item.id))
        .run();
      await sleep(15);
      continue;
    }

    try {
      const adapter = createProvider(
        row.domain.providerId as ProviderId,
        row.account.kind as "live" | "mock",
      );
      const account = getAccountRow(database, row.account.id);
      if (!account) throw new Error("Account vanished.");
      const domain = domainRowToProviderDomain(row.domain);
      const result = await adapter.updateNameservers(
        {
          accountId: account.id,
          provider: account.providerId as ProviderId,
          mode: account.mode as AccountMode,
          credentials: accountCredentials(account, config.masterKey),
          now: new Date(),
        },
        domain,
        targetNameservers,
      );

      if (!result.ok) {
        database.db
          .update(operationItems)
          .set({
            status: "failed",
            errorCode: result.errorCode ?? "PROVIDER_ERROR",
            errorMessage: result.errorMessage ?? "注册商拒绝了本次变更。",
            providerRequestId: result.providerRequestId ?? null,
          })
          .where(eq(operationItems.id, item.id))
          .run();
        abortReason = operationAbortReason(result.errorCode);
      } else {
        const readback = result.nameservers ?? targetNameservers;
        const expected = new Set(targetNameservers.map((host) => host.toLowerCase()));
        const actual = new Set(readback.map((host) => host.toLowerCase()));
        const verified =
          actual.size === expected.size && [...expected].every((host) => actual.has(host));
        const now = new Date();
        const unverifiedMessage =
          result.unverifiedMessage ??
          (readback.length === 0
            ? "注册商未返回回读结果，无法确认名称服务器是否生效。"
            : "Readback did not match the requested nameservers.");
        database.db
          .update(domains)
          .set({
            nameserversJson: JSON.stringify(
              readback.map((host) => ({ host, provider: row.domain.providerId })),
            ),
            lastSyncedAt: now,
            detailSyncedAt: now,
            syncError: null,
          })
          .where(eq(domains.id, row.domain.id))
          .run();
        database.db
          .update(operationItems)
          .set({
            status: verified ? "succeeded" : "unknown",
            readbackJson: JSON.stringify({ verified, nameservers: readback }),
            afterJson: JSON.stringify({ nameservers: readback }),
            providerRequestId: result.providerRequestId ?? null,
            errorCode: verified ? null : "READBACK_UNVERIFIED",
            errorMessage: verified ? null : unverifiedMessage,
          })
          .where(eq(operationItems.id, item.id))
          .run();
      }
    } catch (error) {
      database.db
        .update(operationItems)
        .set({
          status: "failed",
          errorCode: "PROVIDER_ERROR",
          errorMessage: error instanceof Error ? error.message : "Provider update failed.",
        })
        .where(eq(operationItems.id, item.id))
        .run();
    }
    if (abortReason) break;
    if (index < items.length - 1) {
      await sleep(writeIntervalMs(row.account.kind));
    }
  }

  if (abortReason) {
    const reasonLabel = abortReason === "rate_limited" ? "注册商限流" : "注册商认证失败";
    const skippedCode =
      abortReason === "rate_limited" ? "SKIPPED_AFTER_RATE_LIMITED" : "SKIPPED_AFTER_AUTH";
    database.db
      .update(operationItems)
      .set({
        status: "skipped",
        errorCode: skippedCode,
        errorMessage: `前一个域名触发${reasonLabel}，本域名未执行。`,
      })
      .where(
        and(
          eq(operationItems.operationId, operationId),
          inArray(operationItems.status, ["queued", "running"]),
        ),
      )
      .run();
  }

  const finalItems = database.db
    .select()
    .from(operationItems)
    .where(eq(operationItems.operationId, operationId))
    .all();
  const summary = summarizeOperationItems(finalItems as Array<Pick<OperationItem, "status">>);
  const status: OperationStatus =
    finalItems.length > 0 && summary.succeeded === finalItems.length
      ? "succeeded"
      : summary.succeeded > 0
        ? "partial"
        : "failed";
  database.db
    .update(operations)
    .set({
      status,
      finishedAt: new Date(),
      summaryJson: JSON.stringify(summary),
    })
    .where(eq(operations.id, operationId))
    .run();
}

export function getOperation(database: AppDatabase, id: string): Operation {
  const row = database.db.select().from(operations).where(eq(operations.id, id)).get();
  if (row?.action !== "nameservers.update") {
    throw new HttpError(404, "NOT_FOUND", "Operation not found.");
  }
  const items = database.db
    .select()
    .from(operationItems)
    .where(eq(operationItems.operationId, id))
    .all();
  return {
    id: row.id,
    action: "nameservers.update",
    status: row.status as OperationStatus,
    createdAt: row.createdAt.toISOString(),
    startedAt: row.startedAt ? row.startedAt.toISOString() : null,
    finishedAt: row.finishedAt ? row.finishedAt.toISOString() : null,
    summary: normalizeOperationSummary(
      parseJson<Partial<OperationSummary> | null>(row.summaryJson, null),
      items.length,
    ),
    items: items.map(
      (item): OperationItem => ({
        id: item.id,
        domainId: item.domainId,
        domainName: item.domainName,
        status: item.status as OperationItem["status"],
        before: parseJson(item.beforeJson, { nameservers: [] }),
        after: item.afterJson === "{}" ? null : parseJson(item.afterJson, { nameservers: [] }),
        readback: item.readbackJson ? parseJson(item.readbackJson, null) : null,
        errorCode: item.errorCode,
        errorMessage: item.errorMessage,
        attempts: item.attempts,
      }),
    ),
  };
}

export function recoverInterruptedOperations(database: AppDatabase): void {
  const running = database.db
    .select({ id: operations.id })
    .from(operations)
    .where(
      and(
        eq(operations.status, "running"),
        inArray(operations.action, ["nameservers.update", "dnssec.disable"]),
      ),
    )
    .all();
  const queued = database.db
    .select({ id: operations.id })
    .from(operations)
    .where(
      and(
        eq(operations.status, "queued"),
        inArray(operations.action, ["nameservers.update", "dnssec.disable"]),
      ),
    )
    .all();
  for (const operation of [...running, ...queued]) {
    database.db
      .update(operations)
      .set({
        status: "interrupted",
        finishedAt: new Date(),
        error: "Process restarted before the operation finished.",
      })
      .where(eq(operations.id, operation.id))
      .run();
    database.db
      .update(operationItems)
      .set({
        status: "unknown",
        errorCode: "INTERRUPTED",
        errorMessage: "Process restarted; check the registrar before retrying.",
      })
      .where(
        and(
          eq(operationItems.operationId, operation.id),
          inArray(operationItems.status, ["running", "queued"]),
        ),
      )
      .run();
    const items = database.db
      .select()
      .from(operationItems)
      .where(eq(operationItems.operationId, operation.id))
      .all();
    database.db
      .update(operations)
      .set({
        summaryJson: JSON.stringify(
          summarizeOperationItems(items as Array<Pick<OperationItem, "status">>),
        ),
      })
      .where(eq(operations.id, operation.id))
      .run();
  }
}
