import { z } from "zod";

export const MAX_WHOIS_BATCH = 500;
export const MAX_WHOIS_HISTORY_DELETE = 500;
export const DEFAULT_WHOIS_CONCURRENCY = 2;
export const MIN_WHOIS_CONCURRENCY = 1;
export const MAX_WHOIS_CONCURRENCY = 32;
export const WHOIS_HISTORY_DEFAULT_PAGE_SIZE = 20;
export const WHOIS_HISTORY_MAX_PAGE_SIZE = 100;

export const whoisConcurrencySchema = z
  .number()
  .int()
  .min(MIN_WHOIS_CONCURRENCY)
  .max(MAX_WHOIS_CONCURRENCY);

export const WHOIS_TERMINAL_STATUSES = [
  "registered",
  "not_registered",
  "invalid",
  "timeout",
  "failed",
] as const;
export type WhoisTerminalStatus = (typeof WHOIS_TERMINAL_STATUSES)[number];

export const WHOIS_ITEM_STATUSES = ["queued", "running", ...WHOIS_TERMINAL_STATUSES] as const;
export type WhoisItemStatus = (typeof WHOIS_ITEM_STATUSES)[number];

export const WHOIS_JOB_STATUSES = ["running", "completed", "interrupted"] as const;
export type WhoisJobStatus = (typeof WHOIS_JOB_STATUSES)[number];

export const WHOIS_SOURCES = ["rdap", "whois"] as const;
export type WhoisSource = (typeof WHOIS_SOURCES)[number];

export const WHOIS_HOLD_STATUSES = ["clientHold", "serverHold"] as const;
export type WhoisHoldStatus = (typeof WHOIS_HOLD_STATUSES)[number];

export const WHOIS_RAW_FORMATS = ["rdap_json", "whois_text"] as const;
export type WhoisRawFormat = (typeof WHOIS_RAW_FORMATS)[number];

export const WHOIS_ATTEMPT_PHASES = [
  "rdap_bootstrap",
  "rdap",
  "rdap_link",
  "iana",
  "whois",
] as const;
export type WhoisAttemptPhase = (typeof WHOIS_ATTEMPT_PHASES)[number];

export const WHOIS_ATTEMPT_STAGES = ["connect", "read"] as const;
export type WhoisAttemptStage = (typeof WHOIS_ATTEMPT_STAGES)[number];

const isoString = z.string().min(1);
const nullableIso = isoString.nullable();

export const whoisRawSchema = z.object({
  format: z.enum(WHOIS_RAW_FORMATS),
  text: z.string(),
});
export type WhoisRaw = z.infer<typeof whoisRawSchema>;

export const whoisStatusDetailSchema = z.object({
  status: z.string().min(1),
  description: z.string().nullable(),
  raw: z.string().nullable(),
});
export type WhoisStatusDetail = z.infer<typeof whoisStatusDetailSchema>;

export const whoisDsRecordSchema = z.object({
  keyTag: z.number().int().nullable(),
  algorithm: z.number().int().nullable(),
  digestType: z.number().int().nullable(),
  digest: z.string().nullable(),
});
export type WhoisDsRecord = z.infer<typeof whoisDsRecordSchema>;

export const whoisNameserverDetailSchema = z.object({
  host: z.string().min(1),
  ipv4: z.array(z.string()),
  ipv6: z.array(z.string()),
});
export type WhoisNameserverDetail = z.infer<typeof whoisNameserverDetailSchema>;

export const whoisAttemptSchema = z.object({
  phase: z.enum(WHOIS_ATTEMPT_PHASES),
  server: z.string(),
  ok: z.boolean(),
  durationMs: z.number().int().nonnegative(),
  errorCode: z.string().nullable(),
  error: z.string().nullable(),
  stage: z.enum(WHOIS_ATTEMPT_STAGES).nullable(),
  partial: z.boolean(),
});
export type WhoisAttempt = z.infer<typeof whoisAttemptSchema>;

/** 注册局公开字段集合（不含状态、查询时间、原始响应与缓存命中标记）。 */
const whoisPublicBaseFields = {
  domain: z.string().min(1).max(300),
  source: z.enum(WHOIS_SOURCES).nullable(),
  tld: z.string().nullable(),
  unicodeName: z.string().nullable(),
  punycodeName: z.string().nullable(),
  registry: z.string().nullable(),
  reseller: z.string().nullable(),
  registrar: z.string().nullable(),
  registrarIanaId: z.string().nullable(),
  registrarUrl: z.string().nullable(),
  registrarEmail: z.string().nullable(),
  registrarPhone: z.string().nullable(),
  registrarAddress: z.string().nullable(),
  statuses: z.array(z.string()),
  statusDetails: z.array(whoisStatusDetailSchema),
  holdStatuses: z.array(z.enum(WHOIS_HOLD_STATUSES)),
  createdAt: nullableIso,
  updatedAt: nullableIso,
  expiresAt: nullableIso,
  deletionDate: nullableIso,
  transferLock: z.boolean().nullable(),
  nameservers: z.array(z.string()),
  nameserverDetails: z.array(whoisNameserverDetailSchema),
  dnssec: z.boolean().nullable(),
  dsRecords: z.array(whoisDsRecordSchema),
  privacyEnabled: z.boolean().nullable(),
  abuseEmail: z.string().nullable(),
  whoisServer: z.string().nullable(),
  rdapServers: z.array(z.string()),
  attempts: z.array(whoisAttemptSchema),
  errorCode: z.string().nullable(),
  errorMessage: z.string().nullable(),
  warnings: z.array(z.string()),
  fetchedAt: nullableIso,
  durationMs: z.number().int().nonnegative(),
};

/** 注册局快照使用的公开字段：不含 raw、cached 与完整联系人。 */
export const whoisSnapshotFields = whoisPublicBaseFields;

/** WHOIS 查询结果公开字段（含缓存命中标记）。 */
export const whoisPublicFields = {
  ...whoisPublicBaseFields,
  cached: z.boolean(),
};

/** 单域名查询结果：终态且始终带查询时间与原始响应字段。 */
export const whoisLookupResultSchema = z.object({
  ...whoisPublicFields,
  status: z.enum(WHOIS_TERMINAL_STATUSES),
  fetchedAt: isoString,
  raw: whoisRawSchema.nullable(),
});
export type WhoisLookupResult = z.infer<typeof whoisLookupResultSchema>;

/** 批量任务项：带任务态，不含原始响应，未完成时查询字段为空。 */
export const whoisBatchItemSchema = z.object({
  ...whoisPublicFields,
  status: z.enum(WHOIS_ITEM_STATUSES),
  startedAt: nullableIso,
});
export type WhoisBatchItem = z.infer<typeof whoisBatchItemSchema>;

export const whoisSummarySchema = z.object({
  total: z.number().int().nonnegative(),
  completed: z.number().int().nonnegative(),
  queued: z.number().int().nonnegative(),
  running: z.number().int().nonnegative(),
  registered: z.number().int().nonnegative(),
  notRegistered: z.number().int().nonnegative(),
  invalid: z.number().int().nonnegative(),
  timeout: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  cached: z.number().int().nonnegative(),
});
export type WhoisSummary = z.infer<typeof whoisSummarySchema>;

export const whoisJobSchema = z.object({
  id: z.string().min(1).max(80),
  status: z.enum(WHOIS_JOB_STATUSES),
  concurrency: whoisConcurrencySchema,
  createdAt: isoString,
  startedAt: nullableIso,
  finishedAt: nullableIso,
  summary: whoisSummarySchema,
  items: z.array(whoisBatchItemSchema),
});
export type WhoisJob = z.infer<typeof whoisJobSchema>;

export const whoisHistorySummarySchema = z.object({
  id: z.string().min(1).max(80),
  status: z.enum(WHOIS_JOB_STATUSES),
  concurrency: whoisConcurrencySchema,
  createdAt: isoString,
  startedAt: nullableIso,
  finishedAt: nullableIso,
  summary: whoisSummarySchema,
});
export type WhoisHistorySummary = z.infer<typeof whoisHistorySummarySchema>;

export const whoisHistoryListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce
      .number()
      .int()
      .min(1)
      .max(WHOIS_HISTORY_MAX_PAGE_SIZE)
      .default(WHOIS_HISTORY_DEFAULT_PAGE_SIZE),
    status: z.enum(WHOIS_JOB_STATUSES).optional(),
    q: z.string().trim().max(200).optional(),
  })
  .strict();
export type WhoisHistoryListQuery = z.infer<typeof whoisHistoryListQuerySchema>;

export const whoisHistoryListResponseSchema = z.object({
  items: z.array(whoisHistorySummarySchema),
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1).max(WHOIS_HISTORY_MAX_PAGE_SIZE),
  total: z.number().int().nonnegative(),
});
export type WhoisHistoryListResponse = z.infer<typeof whoisHistoryListResponseSchema>;

export const whoisHistorySelectionQuerySchema = z
  .object({
    status: z.enum(WHOIS_JOB_STATUSES).optional(),
    q: z.string().trim().max(200).optional(),
  })
  .strict();
export type WhoisHistorySelectionQuery = z.infer<typeof whoisHistorySelectionQuerySchema>;

export const whoisHistorySelectionResponseSchema = z.object({
  ids: z.array(z.string().min(1).max(80)),
  total: z.number().int().nonnegative(),
});
export type WhoisHistorySelectionResponse = z.infer<typeof whoisHistorySelectionResponseSchema>;

export const whoisHistorySelectionResolveRequestSchema = z
  .object({
    ids: z.array(z.string().trim().min(1).max(80)).min(1),
  })
  .strict();
export type WhoisHistorySelectionResolveRequest = z.infer<
  typeof whoisHistorySelectionResolveRequestSchema
>;

export const whoisHistoryDeleteBatchRequestSchema = z
  .object({
    ids: z.array(z.string().trim().min(1).max(80)).min(1).max(MAX_WHOIS_HISTORY_DELETE),
  })
  .strict();
export type WhoisHistoryDeleteBatchRequest = z.infer<typeof whoisHistoryDeleteBatchRequestSchema>;

export const whoisHistoryDeleteResponseSchema = z.object({
  deleted: z.number().int().nonnegative(),
});
export type WhoisHistoryDeleteResponse = z.infer<typeof whoisHistoryDeleteResponseSchema>;

export const whoisHistoryClearAllRequestSchema = z.object({}).strict();
export type WhoisHistoryClearAllRequest = z.infer<typeof whoisHistoryClearAllRequestSchema>;

export const whoisJobResponseSchema = z.object({
  job: whoisJobSchema.nullable(),
});
export type WhoisJobResponse = z.infer<typeof whoisJobResponseSchema>;

export const domainWhoisLookupRequestSchema = z
  .object({
    refresh: z.boolean().optional(),
  })
  .strict()
  .default({});
export type DomainWhoisLookupRequest = z.infer<typeof domainWhoisLookupRequestSchema>;

/** 工具页任意域名单查请求。 */
export const whoisLookupRequestSchema = z
  .object({
    domain: z.string().trim().min(1).max(300),
    refresh: z.boolean().optional(),
  })
  .strict();
export type WhoisLookupRequest = z.infer<typeof whoisLookupRequestSchema>;

export const whoisJobCreateRequestSchema = z
  .object({
    domains: z.array(z.string().max(300)).min(1).max(MAX_WHOIS_BATCH),
  })
  .strict()
  .refine((value) => value.domains.some((item) => item.trim().length > 0), {
    message: "At least one domain is required.",
  });
export type WhoisJobCreateRequest = z.infer<typeof whoisJobCreateRequestSchema>;

/** 批量任务重试可选请求体：省略 domains 时重试全部失败/超时项。 */
export const whoisJobRetryRequestSchema = z
  .object({
    domains: z.array(z.string().trim().min(1).max(300)).min(1).max(MAX_WHOIS_BATCH).optional(),
  })
  .strict();
export type WhoisJobRetryRequest = z.infer<typeof whoisJobRetryRequestSchema>;

const whoisExportDomainQuery = z.preprocess((value) => {
  if (value === undefined || value === null) return undefined;
  const raw = Array.isArray(value) ? value : [value];
  const values = raw.filter(
    (entry): entry is string => typeof entry === "string" && entry.trim().length > 0,
  );
  const unique = [...new Set(values)];
  return unique.length > 0 ? unique : undefined;
}, z.array(z.string().trim().min(1).max(300)).max(MAX_WHOIS_BATCH).optional());

/** 导出可选范围：重复 domain 查询参数，省略或空时导出全部任务项。 */
export const whoisExportQuerySchema = z
  .object({
    domain: whoisExportDomainQuery,
  })
  .strict();
export type WhoisExportQuery = z.infer<typeof whoisExportQuerySchema>;
