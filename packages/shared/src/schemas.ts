import { z } from "zod";
import {
  ACCOUNT_FILTER_MATCHES,
  MAX_ACCOUNT_FILTER_CONDITIONS,
  validateAccountFilterCondition,
} from "./account-filters.js";
import { DOMAIN_DNSSEC_STATUSES } from "./dnssec.js";
import {
  DOMAIN_FILTER_MATCHES,
  MAX_DOMAIN_FILTER_CONDITIONS,
  validateDomainFilterCondition,
} from "./domain-filter-conditions.js";
import { MAX_DOMAIN_MATCH, MAX_REGISTRY_NAMESERVER_BATCH } from "./domains.js";
import {
  ACCOUNT_SORTS,
  ACCOUNT_STATUS_FILTER_VALUES,
  ACCOUNT_STATUSES,
  ACCOUNT_SYNC_FILTER_VALUES,
  DOMAIN_ACCOUNT_DISPLAY_STATUSES,
  DOMAIN_BUCKET_FILTERS,
  DOMAIN_EXPIRY_FILTERS,
  DOMAIN_SORTS,
  MAX_NAMESERVER_BATCH,
  MAX_NAMESERVER_SELECTION,
  NAMESERVER_BATCH_PAUSE_CODES,
  NAMESERVER_BATCH_STATUSES,
  NORMALIZED_STATUSES,
  OPERATION_ITEM_STATUSES,
  OPERATION_STATUSES,
  PROVIDERS,
  SORT_ORDERS,
} from "./status.js";
import { WHOIS_SOURCES, whoisSnapshotFields } from "./whois.js";

const isoString = z.string().min(1);
const nullableIso = isoString.nullable();
const id = z.string().min(1).max(80);
const name = z.string().min(1).max(253);

export const nameserverSchema = z.object({
  host: z.string().min(1).max(253),
  provider: z.string().min(1).max(80).optional(),
});
export type Nameserver = z.infer<typeof nameserverSchema>;

export const providerCapabilitiesSchema = z.object({
  listDomains: z.boolean(),
  getDomain: z.boolean(),
  readNameservers: z.boolean(),
  updateNameservers: z.boolean(),
  dnsRecords: z.boolean(),
  renew: z.boolean(),
});
export type ProviderCapabilitiesDto = z.infer<typeof providerCapabilitiesSchema>;

export const accountProfileSchema = z.object({
  loginName: z.string().min(1).max(320).nullable(),
  email: z.string().min(1).max(320).nullable(),
  name: z.string().min(1).max(320).nullable(),
  externalId: z.string().min(1).max(320).nullable(),
});
export type AccountProfile = z.infer<typeof accountProfileSchema>;

export const accountProfileSourceSchema = z.enum(["config", "api"]);
export type AccountProfileSource = z.infer<typeof accountProfileSourceSchema>;

export const accountProfileSourcesSchema = z.object({
  loginName: accountProfileSourceSchema.nullable(),
  email: accountProfileSourceSchema.nullable(),
  name: accountProfileSourceSchema.nullable(),
  externalId: accountProfileSourceSchema.nullable(),
});
export type AccountProfileSources = z.infer<typeof accountProfileSourcesSchema>;

export const accountSummarySchema = z.object({
  id,
  provider: z.enum(PROVIDERS),
  kind: z.enum(["mock", "live"]),
  label: z.string().min(1).max(80),
  profile: accountProfileSchema,
  profileSources: accountProfileSourcesSchema,
  status: z.enum(ACCOUNT_STATUSES),
  capabilities: providerCapabilitiesSchema,
  domainCount: z.number().int().nonnegative(),
  domainInventory: z.array(z.string().min(1).max(253)),
  syncPaused: z.boolean(),
  lastErrorCode: z.string().nullable(),
  lastErrorMessage: z.string().nullable(),
  lastErrorAt: nullableIso,
  lastCheckedAt: nullableIso,
  lastListSyncAt: nullableIso,
  createdAt: isoString,
  updatedAt: isoString,
});
export type AccountSummary = z.infer<typeof accountSummarySchema>;

export const accountListResponseSchema = z.object({
  items: z.array(accountSummarySchema),
});
export type AccountListResponse = z.infer<typeof accountListResponseSchema>;

export const domainSummarySchema = z.object({
  id,
  accountId: id,
  accountLabel: z.string(),
  accountKind: z.enum(["mock", "live"]),
  accountStatus: z.enum(ACCOUNT_STATUSES),
  accountBlocked: z.boolean(),
  stopped: z.boolean(),
  provider: z.enum(PROVIDERS),
  name,
  unicodeName: z.string().max(255).nullable(),
  tld: z.string().min(2).max(63),
  statusRaw: z.string(),
  statusNorm: z.enum(NORMALIZED_STATUSES),
  lifecycle: z.string().nullable(),
  expiresAt: nullableIso,
  renewalAt: nullableIso,
  autoRenew: z.boolean(),
  autoRenewKnown: z.boolean(),
  locked: z.boolean(),
  privacy: z.boolean(),
  nameservers: z.array(nameserverSchema),
  nameserversKnown: z.boolean(),
  lastSyncedAt: isoString,
  detailSyncedAt: nullableIso,
  syncError: z.string().nullable(),
});
export type DomainSummary = z.infer<typeof domainSummarySchema>;

export const REGISTRY_DOMAIN_SNAPSHOT_STATUSES = ["registered", "not_registered"] as const;
export type RegistryDomainSnapshotStatus = (typeof REGISTRY_DOMAIN_SNAPSHOT_STATUSES)[number];

/** 域名注册局基本信息长期快照：只保存公开、确定性的归一化字段，不含 raw/cached 与完整联系人。 */
export const registryDomainSnapshotSchema = z.object({
  ...whoisSnapshotFields,
  status: z.enum(REGISTRY_DOMAIN_SNAPSHOT_STATUSES),
  fetchedAt: isoString,
  partial: z.boolean(),
});
export type RegistryDomainSnapshot = z.infer<typeof registryDomainSnapshotSchema>;

/** 列表与批量补齐用的注册局快照紧凑投影。 */
export const registryDomainSummarySchema = z.object({
  status: z.enum(REGISTRY_DOMAIN_SNAPSHOT_STATUSES),
  source: z.enum(WHOIS_SOURCES).nullable(),
  fetchedAt: isoString,
  partial: z.boolean(),
  registrar: z.string().nullable(),
  registry: z.string().nullable(),
  expiresAt: nullableIso,
  createdAt: nullableIso,
  updatedAt: nullableIso,
  deletionDate: nullableIso,
  transferLock: z.boolean().nullable(),
  dnssec: z.boolean().nullable(),
  privacyEnabled: z.boolean().nullable(),
  nameservers: z.array(z.string()),
  statuses: z.array(z.string()),
});
export type RegistryDomainSummary = z.infer<typeof registryDomainSummarySchema>;

export const domainListItemSchema = domainSummarySchema.extend({
  registryDomain: registryDomainSummarySchema.nullable(),
});
export type DomainListItem = z.infer<typeof domainListItemSchema>;

export const registryDomainResolveRequestSchema = z.object({
  domainIds: z.array(id).min(1).max(MAX_REGISTRY_NAMESERVER_BATCH),
});
export type RegistryDomainResolveRequest = z.infer<typeof registryDomainResolveRequestSchema>;

export const registryDomainResolveItemSchema = z.object({
  domainId: id,
  registryDomain: registryDomainSummarySchema.nullable(),
  errorCode: z.string().nullable(),
});
export type RegistryDomainResolveItem = z.infer<typeof registryDomainResolveItemSchema>;

export const registryDomainResolveResponseSchema = z.object({
  items: z.array(registryDomainResolveItemSchema),
});
export type RegistryDomainResolveResponse = z.infer<typeof registryDomainResolveResponseSchema>;

export const OPERATION_ACTIONS = ["nameservers.update", "dnssec.disable"] as const;
export type OperationAction = (typeof OPERATION_ACTIONS)[number];

export const recentOperationSchema = z.object({
  id,
  action: z.enum(OPERATION_ACTIONS),
  status: z.enum(OPERATION_STATUSES),
  createdAt: isoString,
});
export type RecentOperation = z.infer<typeof recentOperationSchema>;

export const domainDnssecSchema = z.object({
  status: z.enum(DOMAIN_DNSSEC_STATUSES),
  supported: z.boolean(),
  canDisable: z.boolean(),
});
export type DomainDnssecInfo = z.infer<typeof domainDnssecSchema>;

export const domainDetailSchema = domainSummarySchema.extend({
  flags: z.record(z.string(), z.unknown()),
  rawStatus: z.string(),
  recentOperations: z.array(recentOperationSchema),
  dnssec: domainDnssecSchema,
  registryDomain: registryDomainSnapshotSchema.nullable(),
});
export type DomainDetail = z.infer<typeof domainDetailSchema>;

export const dnssecDisableRequestSchema = z.object({
  confirmed: z.literal(true),
});
export type DnssecDisableRequest = z.infer<typeof dnssecDisableRequestSchema>;

export const DNSSEC_DISABLE_RESULT_STATUSES = [
  "succeeded",
  "unknown",
  "failed",
  "interrupted",
] as const;
export type DnssecDisableResultStatusValue = (typeof DNSSEC_DISABLE_RESULT_STATUSES)[number];

export const dnssecDisableResultSchema = z.object({
  operationId: id,
  status: z.enum(DNSSEC_DISABLE_RESULT_STATUSES),
  changed: z.boolean(),
  beforeStatus: z.enum(DOMAIN_DNSSEC_STATUSES),
  readbackStatus: z.enum(DOMAIN_DNSSEC_STATUSES).nullable(),
  errorCode: z.string().nullable(),
  errorMessage: z.string().nullable(),
});
export type DnssecDisableResult = z.infer<typeof dnssecDisableResultSchema>;

/**
 * 重复 query 参数解析：同时兼容单值（旧链接）和重复键数组，
 * 过滤空项并去重；空数组/无有效项视为未筛选。
 */
function repeatableQuery<T extends z.ZodType>(item: T) {
  return z.preprocess((value) => {
    if (value === undefined || value === null) return undefined;
    const raw = Array.isArray(value) ? value : [value];
    const values: string[] = [];
    for (const entry of raw) {
      if (typeof entry !== "string") continue;
      if (entry.length === 0) continue;
      values.push(entry);
    }
    const unique = [...new Set(values)];
    return unique.length > 0 ? unique : undefined;
  }, z.array(item).optional());
}

const domainExpiryQuery = z.preprocess((value) => {
  if (value === undefined || value === null) return undefined;
  const raw = Array.isArray(value) ? value : [value];
  const values = raw
    .filter((entry): entry is string => typeof entry === "string" && entry.length > 0)
    .filter((entry) => entry !== "all");
  const unique = [...new Set(values)];
  return unique.length > 0 ? unique : undefined;
}, z.array(z.enum(DOMAIN_EXPIRY_FILTERS)).optional());

const domainConditionSchema = z.string().superRefine((value, ctx) => {
  const message = validateDomainFilterCondition(value);
  if (message) {
    ctx.addIssue({ code: "custom", message });
  }
});

const domainConditionQuery = z.preprocess((value) => {
  if (value === undefined || value === null) return undefined;
  return Array.isArray(value) ? value : [value];
}, z.array(domainConditionSchema).max(MAX_DOMAIN_FILTER_CONDITIONS).optional());

export const domainFilterQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  match: z.enum(DOMAIN_FILTER_MATCHES).optional(),
  condition: domainConditionQuery,
  provider: repeatableQuery(z.enum(PROVIDERS)),
  accountId: repeatableQuery(id),
  accountDisplayStatus: repeatableQuery(z.enum(DOMAIN_ACCOUNT_DISPLAY_STATUSES)),
  status: repeatableQuery(z.enum(NORMALIZED_STATUSES)),
  expiry: domainExpiryQuery,
  attention: z.enum(["true", "1"]).optional(),
  bucket: z.enum(DOMAIN_BUCKET_FILTERS).optional(),
});
export type DomainFilterQuery = z.infer<typeof domainFilterQuerySchema>;

export const domainListQuerySchema = domainFilterQuerySchema.extend({
  sort: z.enum(DOMAIN_SORTS).default("name"),
  order: z.enum(SORT_ORDERS).default("asc"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(25),
});
export type DomainListQuery = z.infer<typeof domainListQuerySchema>;

export const domainFacetsResponseSchema = z.object({
  provider: z.array(z.object({ value: z.enum(PROVIDERS), count: z.number().int().nonnegative() })),
  accountId: z.array(z.object({ value: id, count: z.number().int().nonnegative() })),
  accountDisplayStatus: z.array(
    z.object({
      value: z.enum(DOMAIN_ACCOUNT_DISPLAY_STATUSES),
      count: z.number().int().nonnegative(),
    }),
  ),
  status: z.array(
    z.object({ value: z.enum(NORMALIZED_STATUSES), count: z.number().int().nonnegative() }),
  ),
  expiry: z.array(
    z.object({ value: z.enum(DOMAIN_EXPIRY_FILTERS), count: z.number().int().nonnegative() }),
  ),
});
export type DomainFacetsResponse = z.infer<typeof domainFacetsResponseSchema>;

export const domainListResponseSchema = z.object({
  items: z.array(domainListItemSchema),
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1).max(200),
  total: z.number().int().nonnegative(),
});
export type DomainListResponse = z.infer<typeof domainListResponseSchema>;

export const domainSelectionResponseSchema = z.object({
  items: z.array(domainListItemSchema),
  total: z.number().int().nonnegative(),
});
export type DomainSelectionResponse = z.infer<typeof domainSelectionResponseSchema>;

export const domainSelectionResolveRequestSchema = z
  .object({
    ids: z.array(id).min(1),
  })
  .strict();
export type DomainSelectionResolveRequest = z.infer<typeof domainSelectionResolveRequestSchema>;

export const domainMatchRequestSchema = z.object({
  names: z.array(z.string().trim().min(1).max(300)).min(1).max(MAX_DOMAIN_MATCH),
  normalize: z.boolean().default(true),
});
export type DomainMatchRequest = z.infer<typeof domainMatchRequestSchema>;

export const domainMatchResponseSchema = z.object({
  items: z.array(domainSummarySchema),
  missing: z.array(z.string().max(300)),
});
export type DomainMatchResponse = z.infer<typeof domainMatchResponseSchema>;

export const statsSummarySchema = z.object({
  total: z.number().int().nonnegative(),
  active: z.number().int().nonnegative(),
  expiring7: z.number().int().nonnegative(),
  expiring14: z.number().int().nonnegative(),
  expiring30: z.number().int().nonnegative(),
  expired: z.number().int().nonnegative(),
  grace: z.number().int().nonnegative(),
  redemption: z.number().int().nonnegative(),
  suspended: z.number().int().nonnegative(),
  pendingVerification: z.number().int().nonnegative(),
  transferring: z.number().int().nonnegative(),
  unknown: z.number().int().nonnegative(),
  autoRenewOff: z.number().int().nonnegative(),
  lockOff: z.number().int().nonnegative(),
  privacyOff: z.number().int().nonnegative(),
  buckets: z.object({
    active: z.number().int().nonnegative(),
    accountBlocked: z.number().int().nonnegative(),
    stopped: z.number().int().nonnegative(),
    total: z.number().int().nonnegative(),
  }),
  duplicateDomains: z.number().int().nonnegative(),
  duplicateAccountIds: z.array(id),
  byProvider: z.array(
    z.object({ provider: z.enum(PROVIDERS), count: z.number().int().nonnegative() }),
  ),
  byAccount: z.array(
    z.object({ accountId: id, label: z.string(), count: z.number().int().nonnegative() }),
  ),
  byTld: z.array(z.object({ tld: z.string(), count: z.number().int().nonnegative() })),
  expiringBuckets: z.object({
    expired: z.number().int().nonnegative(),
    within7: z.number().int().nonnegative(),
    within14: z.number().int().nonnegative(),
    within30: z.number().int().nonnegative(),
    within90: z.number().int().nonnegative(),
    beyond90: z.number().int().nonnegative(),
    unknown: z.number().int().nonnegative(),
  }),
  latestSyncedAt: nullableIso,
  generatedAt: isoString,
});
export type StatsSummary = z.infer<typeof statsSummarySchema>;

export const exportQuerySchema = domainListQuerySchema.omit({ page: true, pageSize: true }).extend({
  scope: z.enum(["filtered", "selected"]).default("filtered"),
  ids: z.string().max(20_000).optional(),
});

export type ExportQuery = z.infer<typeof exportQuerySchema>;

const accountExportConditionSchema = z.string().superRefine((value, ctx) => {
  const message = validateAccountFilterCondition(value);
  if (message) {
    ctx.addIssue({ code: "custom", message });
  }
});

const accountConditionQuery = z.preprocess((value) => {
  if (value === undefined || value === null) return undefined;
  return Array.isArray(value) ? value : [value];
}, z.array(accountExportConditionSchema).max(MAX_ACCOUNT_FILTER_CONDITIONS).optional());

export const accountExportQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  match: z.enum(ACCOUNT_FILTER_MATCHES).optional(),
  condition: accountConditionQuery,
  accountId: repeatableQuery(id),
  provider: repeatableQuery(z.enum(PROVIDERS)),
  status: repeatableQuery(z.enum(ACCOUNT_STATUS_FILTER_VALUES)),
  sync: repeatableQuery(z.enum(ACCOUNT_SYNC_FILTER_VALUES)),
  sort: z.union([z.enum(ACCOUNT_SORTS), z.literal("")]).default("provider"),
  order: z.union([z.enum(SORT_ORDERS), z.literal("")]).default("asc"),
});
export type AccountExportQuery = z.infer<typeof accountExportQuerySchema>;

export const exportSelectedRequestSchema = z.object({
  ids: z.array(id).min(1),
});
export type ExportSelectedRequest = z.infer<typeof exportSelectedRequestSchema>;

export const idParamSchema = z.object({
  id: z.string().min(1),
});
export type IdParam = z.infer<typeof idParamSchema>;

export const nameserverPreviewRequestSchema = z.object({
  domainIds: z.array(id).min(1).max(MAX_NAMESERVER_BATCH),
  targetNameservers: z.array(z.string().min(1).max(253)).min(2).max(6),
});
export type NameserverPreviewRequest = z.infer<typeof nameserverPreviewRequestSchema>;

export const nameserverPlanRequestSchema = z.object({
  domainIds: z.array(id).min(1).max(MAX_NAMESERVER_SELECTION),
  targetNameservers: z.array(z.string().min(1).max(253)).min(2).max(6),
});
export type NameserverPlanRequest = z.infer<typeof nameserverPlanRequestSchema>;

export const nameserverPreviewItemSchema = z.object({
  domainId: id,
  name: z.string(),
  accountId: id,
  accountLabel: z.string(),
  provider: z.enum(PROVIDERS),
  accountStatus: z.enum(ACCOUNT_STATUSES),
  accountBlocked: z.boolean(),
  statusNorm: z.enum(NORMALIZED_STATUSES),
  currentNameservers: z.array(z.string()),
  targetNameservers: z.array(z.string()),
  changes: z.object({
    added: z.number().int().nonnegative(),
    removed: z.number().int().nonnegative(),
    unchanged: z.number().int().nonnegative(),
  }),
  eligible: z.boolean(),
  riskCodes: z.array(z.string()),
});
export type NameserverPreviewItem = z.infer<typeof nameserverPreviewItemSchema>;

export const nameserverPreviewSchema = z.object({
  id: id,
  expiresAt: isoString,
  targetNameservers: z.array(z.string()),
  summary: z.object({
    requested: z.number().int().nonnegative(),
    eligible: z.number().int().nonnegative(),
    ineligible: z.number().int().nonnegative(),
    alreadyMatching: z.number().int().nonnegative(),
    riskCount: z.number().int().nonnegative(),
  }),
  items: z.array(nameserverPreviewItemSchema),
  risks: z.array(
    z.object({
      code: z.string(),
      message: z.string(),
      domainIds: z.array(id),
    }),
  ),
});
export type NameserverPreview = z.infer<typeof nameserverPreviewSchema>;

export const nameserverApplyRequestSchema = z.object({
  previewId: id,
  confirmed: z.literal(true),
  acknowledgedRiskCodes: z.array(z.string().min(1).max(80)).max(20).optional(),
});
export type NameserverApplyRequest = z.infer<typeof nameserverApplyRequestSchema>;

export const operationSummarySchema = z.object({
  total: z.number().int().nonnegative(),
  succeeded: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  unknown: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative().default(0),
});
export type OperationSummary = z.infer<typeof operationSummarySchema>;

export const nameserverPlanSchema = nameserverPreviewSchema.omit({ id: true, expiresAt: true });
export type NameserverPlan = z.infer<typeof nameserverPlanSchema>;

export const operationItemSchema = z.object({
  id,
  domainId: id.nullable(),
  domainName: z.string(),
  status: z.enum(OPERATION_ITEM_STATUSES),
  before: z.object({ nameservers: z.array(z.string()) }).nullable(),
  after: z.object({ nameservers: z.array(z.string()) }).nullable(),
  readback: z
    .object({
      verified: z.boolean(),
      nameservers: z.array(z.string()),
    })
    .nullable(),
  errorCode: z.string().nullable(),
  errorMessage: z.string().nullable(),
  attempts: z.number().int().nonnegative(),
});
export type OperationItem = z.infer<typeof operationItemSchema>;

export const operationSchema = z.object({
  id,
  action: z.literal("nameservers.update"),
  status: z.enum(OPERATION_STATUSES),
  createdAt: isoString,
  startedAt: nullableIso,
  finishedAt: nullableIso,
  summary: operationSummarySchema,
  items: z.array(operationItemSchema),
});
export type Operation = z.infer<typeof operationSchema>;

export const operationAcceptedSchema = z.object({
  operationId: id,
  status: z.enum(OPERATION_STATUSES),
});
export type OperationAccepted = z.infer<typeof operationAcceptedSchema>;

export const nameserverBatchStatusSchema = z.enum(NAMESERVER_BATCH_STATUSES);
export type NameserverBatchStatusValue = z.infer<typeof nameserverBatchStatusSchema>;

export const nameserverBatchPauseCodeSchema = z.enum(NAMESERVER_BATCH_PAUSE_CODES);
export type NameserverBatchPauseCodeValue = z.infer<typeof nameserverBatchPauseCodeSchema>;

export const nameserverBatchCoreSchema = z.object({
  id,
  status: nameserverBatchStatusSchema,
  targetNameservers: z.array(z.string()),
  totalDomains: z.number().int().nonnegative(),
  processedDomains: z.number().int().nonnegative(),
  batchSize: z.number().int().positive(),
  totalBatches: z.number().int().nonnegative(),
  nextBatchIndex: z.number().int().nonnegative(),
  currentBatchIndex: z.number().int().nonnegative().nullable(),
  currentOperationId: id.nullable(),
  currentOperationStatus: z.enum(OPERATION_STATUSES).nullable(),
  currentSummary: operationSummarySchema.nullable(),
  pauseCode: nameserverBatchPauseCodeSchema.nullable(),
  pauseMessage: z.string().nullable(),
  stopRequested: z.boolean(),
  summary: operationSummarySchema,
  createdAt: isoString,
  startedAt: nullableIso,
  finishedAt: nullableIso,
});
export type NameserverBatchCore = z.infer<typeof nameserverBatchCoreSchema>;

export const nameserverBatchOperationSchema = z.object({
  index: z.number().int().nonnegative(),
  operationId: id,
  status: z.enum(OPERATION_STATUSES),
  summary: operationSummarySchema,
  operation: operationSchema.nullable(),
});
export type NameserverBatchOperation = z.infer<typeof nameserverBatchOperationSchema>;

export const nameserverBatchDetailSchema = nameserverBatchCoreSchema.extend({
  batches: z.array(nameserverBatchOperationSchema),
  currentOperation: operationSchema.nullable(),
});
export type NameserverBatchDetail = z.infer<typeof nameserverBatchDetailSchema>;

export const nameserverBatchAdvanceSchema = nameserverBatchCoreSchema.extend({
  operationStatus: z.enum(OPERATION_STATUSES).nullable(),
});
export type NameserverBatchAdvance = z.infer<typeof nameserverBatchAdvanceSchema>;

export const nameserverBatchCreateRequestSchema = z.object({
  domainIds: z.array(id).min(1).max(MAX_NAMESERVER_SELECTION),
  targetNameservers: z.array(z.string().min(1).max(253)).min(2).max(6),
  acknowledgedRiskCodes: z.array(z.string().min(1).max(80)).max(20).optional(),
});
export type NameserverBatchCreateRequest = z.infer<typeof nameserverBatchCreateRequestSchema>;

export const nameserverBatchListQuerySchema = z.object({
  status: nameserverBatchStatusSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type NameserverBatchListQuery = z.infer<typeof nameserverBatchListQuerySchema>;

export const nameserverBatchListResponseSchema = z.object({
  items: z.array(nameserverBatchCoreSchema),
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1).max(100),
  total: z.number().int().nonnegative(),
});
export type NameserverBatchListResponse = z.infer<typeof nameserverBatchListResponseSchema>;

export const nameserverBatchActionResponseSchema = nameserverBatchCoreSchema;
export type NameserverBatchActionResponse = z.infer<typeof nameserverBatchActionResponseSchema>;

export const APP_SHELLS = ["browser", "webui", "electron"] as const;
export const LIFECYCLE_CONTROLS = ["off", "local", "managed"] as const;
export const LIFECYCLE_ACTIONS = ["stop", "restart"] as const;

export const runtimeCapabilitiesSchema = z.object({
  host: z.enum(APP_SHELLS),
  actions: z.object({
    stopService: z.boolean(),
    restartService: z.boolean(),
  }),
});
export type RuntimeCapabilities = z.infer<typeof runtimeCapabilitiesSchema>;

export const lifecycleActionSchema = z.enum(LIFECYCLE_ACTIONS);
export type LifecycleAction = z.infer<typeof lifecycleActionSchema>;

export const lifecycleRequestSchema = z
  .object({
    action: lifecycleActionSchema,
    force: z.boolean().optional(),
  })
  .strict();
export type LifecycleRequest = z.infer<typeof lifecycleRequestSchema>;

export const lifecycleAcceptedSchema = z.object({
  accepted: z.literal(true),
  action: lifecycleActionSchema,
});
export type LifecycleAccepted = z.infer<typeof lifecycleAcceptedSchema>;

export const lifecycleBusyDetailsSchema = z.object({
  activeSyncRun: z.boolean(),
  activeBatches: z.number().int().nonnegative(),
  runningOperations: z.number().int().nonnegative(),
});
export type LifecycleBusyDetails = z.infer<typeof lifecycleBusyDetailsSchema>;

export const opsShutdownRequestSchema = z
  .object({
    force: z.boolean().optional(),
  })
  .strict();
export type OpsShutdownRequest = z.infer<typeof opsShutdownRequestSchema>;

export const opsShutdownAcceptedSchema = z.object({
  accepted: z.literal(true),
});
export type OpsShutdownAccepted = z.infer<typeof opsShutdownAcceptedSchema>;

export const authStatusSchema = z.object({
  authMode: z.enum(["off", "password"]),
  lanAccess: z.boolean(),
  setupRequired: z.boolean(),
  setupAllowed: z.boolean(),
  authenticated: z.boolean(),
  user: z.object({ id: z.string(), label: z.string() }).nullable(),
  csrfToken: z.string().optional(),
  runtime: runtimeCapabilitiesSchema,
});
export type AuthStatus = z.infer<typeof authStatusSchema>;

export const authSessionSchema = z.object({
  user: z.object({ id: z.string(), label: z.string() }),
  csrfToken: z.string(),
});
export type AuthSession = z.infer<typeof authSessionSchema>;

export const setupRequestSchema = z.object({
  password: z.string().min(1).max(200),
});
export const loginRequestSchema = z.object({
  password: z.string().min(1).max(200),
});

export const metaSchema = z.object({
  version: z.string(),
  mockMode: z.boolean(),
  maxNameserverBatch: z.number().int().positive(),
  maxNameserverSelection: z.number().int().positive(),
  providers: z.array(
    z.object({
      id: z.enum(PROVIDERS),
      label: z.string(),
      available: z.boolean(),
      reason: z.string().nullable(),
      capabilities: providerCapabilitiesSchema,
    }),
  ),
  statuses: z.array(z.object({ id: z.enum(NORMALIZED_STATUSES), label: z.string() })),
});
export type Meta = z.infer<typeof metaSchema>;

export const accountSyncPausedBatchRequestSchema = z.object({
  accountIds: z.array(id).min(1).max(200),
  paused: z.boolean(),
});
export type AccountSyncPausedBatchRequest = z.infer<typeof accountSyncPausedBatchRequestSchema>;

export const accountSyncPausedBatchResponseSchema = z.object({
  updated: z.array(accountSummarySchema),
});
export type AccountSyncPausedBatchResponse = z.infer<typeof accountSyncPausedBatchResponseSchema>;

export const accountRemoveRequestSchema = z
  .object({
    removeConfigRow: z.boolean().optional(),
    verifyConfigAbsent: z.boolean().optional(),
  })
  .refine((value) => !(value.removeConfigRow && value.verifyConfigAbsent), {
    message: "removeConfigRow and verifyConfigAbsent cannot both be true.",
  });
export type AccountRemoveRequest = z.infer<typeof accountRemoveRequestSchema>;

export const accountRemovalConfigRowSchema = z.object({
  removed: z.boolean(),
  file: z.string().nullable(),
  row: z.number().int().positive().nullable(),
});
export type AccountRemovalConfigRow = z.infer<typeof accountRemovalConfigRowSchema>;

export const accountRemoveResultSchema = z.object({
  accountId: id,
  label: z.string(),
  provider: z.enum(PROVIDERS),
  domainCount: z.number().int().nonnegative(),
  configRow: accountRemovalConfigRowSchema,
});
export type AccountRemoveResult = z.infer<typeof accountRemoveResultSchema>;

const domainInventoryInputSchema = z.array(z.string().min(1).max(253)).max(1000);

export const accountTestRequestSchema = z.object({
  domainInventory: domainInventoryInputSchema.optional(),
});
export type AccountTestRequest = z.infer<typeof accountTestRequestSchema>;

export const accountTestResultSchema = z.object({
  ok: z.boolean(),
  status: z.enum(ACCOUNT_STATUSES),
  latencyMs: z.number().int().nonnegative(),
  checkedAt: isoString,
  message: z.string().nullable(),
});
export type AccountTestResult = z.infer<typeof accountTestResultSchema>;

export const ACCOUNT_IMPORT_ACTIONS = [
  "create",
  "update",
  "unchanged",
  "conflict",
  "missing",
] as const;
export type AccountImportAction = (typeof ACCOUNT_IMPORT_ACTIONS)[number];

export const ACCOUNT_IMPORT_CREDENTIAL_KINDS = [
  "key-secret",
  "token",
  "account-id-token",
  "username-password",
] as const;
export type AccountImportCredentialKind = (typeof ACCOUNT_IMPORT_CREDENTIAL_KINDS)[number];

export const accountImportRowSchema = z.object({
  file: z.string().min(1).max(255),
  fileHash: z.string().min(1).max(128),
  row: z.number().int().positive(),
  provider: z.enum(PROVIDERS),
  label: z.string().min(1).max(200),
  action: z.enum(ACCOUNT_IMPORT_ACTIONS),
  existingAccountId: z.string().nullable(),
  renamedFrom: z.string().nullable(),
  hasCredentials: z.boolean(),
  credentialKind: z.enum(ACCOUNT_IMPORT_CREDENTIAL_KINDS),
  message: z.string().nullable(),
});
export type AccountImportRow = z.infer<typeof accountImportRowSchema>;

export const accountImportPreviewSchema = z.object({
  columns: z.array(z.string()),
  rows: z.array(z.array(z.string())),
  maskedColumns: z.array(z.number().int().nonnegative()),
});
export type AccountImportPreview = z.infer<typeof accountImportPreviewSchema>;

export const accountImportFileSchema = z.object({
  name: z.string(),
  fileHash: z.string(),
  provider: z.enum(PROVIDERS).nullable(),
  rows: z.array(accountImportRowSchema),
  preview: accountImportPreviewSchema,
  error: z.string().nullable(),
});
export type AccountImportFile = z.infer<typeof accountImportFileSchema>;

export const accountRemovalCandidateSchema = z.object({
  accountId: id,
  provider: z.enum(PROVIDERS),
  label: z.string(),
  status: z.enum(ACCOUNT_STATUSES),
  accountBlocked: z.boolean(),
  domainCount: z.number().int().nonnegative(),
  lastListSyncAt: nullableIso,
});
export type AccountRemovalCandidate = z.infer<typeof accountRemovalCandidateSchema>;

export const accountImportResetPreviewSchema = z.object({
  importableCount: z.number().int().nonnegative(),
  skippedCount: z.number().int().nonnegative(),
  blockedReason: z.string().nullable(),
});
export type AccountImportResetPreview = z.infer<typeof accountImportResetPreviewSchema>;

export const accountImportLocalSummarySchema = z.object({
  accounts: z.number().int().nonnegative(),
  configAccounts: z.number().int().nonnegative(),
  mockAccounts: z.number().int().nonnegative(),
  domains: z.number().int().nonnegative(),
});
export type AccountImportLocalSummary = z.infer<typeof accountImportLocalSummarySchema>;

export const accountImportListSchema = z.object({
  directory: z.string(),
  files: z.array(accountImportFileSchema),
  removedAccounts: z.array(accountRemovalCandidateSchema),
  removalBlockedReason: z.string().nullable(),
  fingerprint: z.string(),
  resetPreview: accountImportResetPreviewSchema,
  localSummary: accountImportLocalSummarySchema,
});
export type AccountImportList = z.infer<typeof accountImportListSchema>;

export const accountImportRowRequestSchema = z.object({
  file: z.string().min(1).max(255),
  fileHash: z.string().min(1).max(128),
  row: z.number().int().positive(),
});
export type AccountImportRowRequest = z.infer<typeof accountImportRowRequestSchema>;

const accountImportRowValuesSchema = z.array(z.string().max(65_535)).min(1).max(200);

export const accountImportRowCreateRequestSchema = z.object({
  file: z.string().min(1).max(255),
  fileHash: z.string().min(1).max(128),
  values: accountImportRowValuesSchema,
});
export type AccountImportRowCreateRequest = z.infer<typeof accountImportRowCreateRequestSchema>;

export const accountImportRowUpdateRequestSchema = accountImportRowRequestSchema.extend({
  values: accountImportRowValuesSchema,
});
export type AccountImportRowUpdateRequest = z.infer<typeof accountImportRowUpdateRequestSchema>;

export const accountImportRowSaveResultSchema = z.object({
  list: accountImportListSchema,
  saved: z.object({
    file: z.string().min(1).max(255),
    row: z.number().int().positive(),
    action: z.enum(["created", "updated", "unchanged"]),
    accountId: id.nullable(),
  }),
});
export type AccountImportRowSaveResult = z.infer<typeof accountImportRowSaveResultSchema>;

export const accountImportDirectoryUpdateSchema = z.object({
  directory: z.string().trim().min(1).max(4096),
});
export type AccountImportDirectoryUpdate = z.infer<typeof accountImportDirectoryUpdateSchema>;

export const accountImportApplyResultSchema = z.object({
  account: accountSummarySchema,
  action: z.enum(["created", "updated"]),
});
export type AccountImportApplyResult = z.infer<typeof accountImportApplyResultSchema>;

export const accountImportResetRequestSchema = z.object({
  fingerprint: z.string().min(1).max(128),
});
export type AccountImportResetRequest = z.infer<typeof accountImportResetRequestSchema>;

export const accountImportResetResultSchema = z.object({
  importedCount: z.number().int().nonnegative(),
  skippedCount: z.number().int().nonnegative(),
  clearedAccounts: z.number().int().nonnegative(),
  clearedDomains: z.number().int().nonnegative(),
});
export type AccountImportResetResult = z.infer<typeof accountImportResetResultSchema>;

export const ACCOUNT_IMPORT_UPLOAD_LIMITS = {
  maxFiles: 50,
  maxCsvBytes: 1024 * 1024,
  maxTotalCsvBytes: 4 * 1024 * 1024,
  maxZipBytes: 4 * 1024 * 1024,
  maxZipEntries: 200,
  maxZipUncompressedBytes: 32 * 1024 * 1024,
  maxRowErrors: 20,
  bodyLimitBytes: 8 * 1024 * 1024,
} as const;

const accountImportUploadSchema = z.object({
  name: z.string().min(1).max(1024),
  contentBase64: z.string().max(6_000_000),
});
export type AccountImportUpload = z.infer<typeof accountImportUploadSchema>;

export const accountImportUploadValidateRequestSchema = z.object({
  uploads: z.array(accountImportUploadSchema).min(1).max(100),
});
export type AccountImportUploadValidateRequest = z.infer<
  typeof accountImportUploadValidateRequestSchema
>;

export const accountImportUploadErrorSchema = z.object({
  row: z.number().int().positive().nullable(),
  message: z.string(),
});
export type AccountImportUploadError = z.infer<typeof accountImportUploadErrorSchema>;

export const accountImportUploadFileResultSchema = z.object({
  sourceName: z.string(),
  provider: z.enum(PROVIDERS).nullable(),
  targetFile: z.string().nullable(),
  targetExists: z.boolean(),
  targetFileHash: z.string().nullable(),
  backupFile: z.string().nullable(),
  rowCount: z.number().int().nonnegative(),
  columns: z.array(z.string()),
  valid: z.boolean(),
  errors: z.array(accountImportUploadErrorSchema),
});
export type AccountImportUploadFileResult = z.infer<typeof accountImportUploadFileResultSchema>;

export const accountImportUploadValidationSchema = z.object({
  directory: z.string(),
  valid: z.boolean(),
  files: z.array(accountImportUploadFileResultSchema),
  errors: z.array(z.string()),
});
export type AccountImportUploadValidation = z.infer<typeof accountImportUploadValidationSchema>;

export const accountImportUploadExpectedTargetSchema = z.object({
  file: z.string().min(1).max(255),
  fileHash: z.string().min(1).max(128).nullable(),
});
export type AccountImportUploadExpectedTarget = z.infer<
  typeof accountImportUploadExpectedTargetSchema
>;

export const accountImportUploadApplyRequestSchema = z.object({
  uploads: z.array(accountImportUploadSchema).min(1).max(100),
  expectedTargets: z
    .array(accountImportUploadExpectedTargetSchema)
    .min(1)
    .max(ACCOUNT_IMPORT_UPLOAD_LIMITS.maxFiles)
    .refine((items) => new Set(items.map((item) => item.file)).size === items.length, {
      message: "expectedTargets 文件不能重复。",
    }),
});
export type AccountImportUploadApplyRequest = z.infer<typeof accountImportUploadApplyRequestSchema>;

export const accountImportUploadAppliedFileSchema = z.object({
  sourceName: z.string(),
  provider: z.enum(PROVIDERS),
  targetFile: z.string(),
  backupFile: z.string().nullable(),
  rows: z.number().int().nonnegative(),
  created: z.boolean(),
});
export type AccountImportUploadAppliedFile = z.infer<typeof accountImportUploadAppliedFileSchema>;

export const accountImportUploadApplyResultSchema = z.object({
  applied: z.array(accountImportUploadAppliedFileSchema),
  list: accountImportListSchema,
});
export type AccountImportUploadApplyResult = z.infer<typeof accountImportUploadApplyResultSchema>;

export const ACCOUNT_PASTE_LIMITS = {
  maxRows: 10_000,
  maxColumns: 100,
  maxCellLength: 65_535,
  bodyLimitBytes: 8 * 1024 * 1024,
} as const;

export const ACCOUNT_PASTE_ACTIONS = [
  "create",
  "update",
  "unchanged",
  "deduped",
  "invalid",
] as const;
export type AccountPasteAction = (typeof ACCOUNT_PASTE_ACTIONS)[number];

export const accountPasteTableSchema = z.object({
  columns: z.array(z.string().max(500)).min(1).max(ACCOUNT_PASTE_LIMITS.maxColumns),
  rows: z
    .array(
      z
        .array(z.string().max(ACCOUNT_PASTE_LIMITS.maxCellLength))
        .max(ACCOUNT_PASTE_LIMITS.maxColumns),
    )
    .max(ACCOUNT_PASTE_LIMITS.maxRows),
});
export type AccountPasteTable = z.infer<typeof accountPasteTableSchema>;

export const accountPasteValidateRequestSchema = z.object({
  table: accountPasteTableSchema,
  allowMissingCredentials: z.boolean().optional(),
});
export type AccountPasteValidateRequest = z.infer<typeof accountPasteValidateRequestSchema>;

export const accountPasteRowResultSchema = z.object({
  row: z.number().int().positive(),
  provider: z.enum(PROVIDERS).nullable(),
  account: z.string(),
  label: z.string(),
  action: z.enum(ACCOUNT_PASTE_ACTIONS),
  existingAccountId: z.string().nullable(),
  targetFile: z.string().nullable(),
  backupFile: z.string().nullable(),
  message: z.string().nullable(),
  missingCredentials: z.boolean().optional(),
});
export type AccountPasteRowResult = z.infer<typeof accountPasteRowResultSchema>;

export const accountPasteSummarySchema = z.object({
  create: z.number().int().nonnegative(),
  update: z.number().int().nonnegative(),
  unchanged: z.number().int().nonnegative(),
  deduped: z.number().int().nonnegative(),
  invalid: z.number().int().nonnegative(),
});
export type AccountPasteSummary = z.infer<typeof accountPasteSummarySchema>;

export const accountPasteTargetSchema = z.object({
  provider: z.enum(PROVIDERS),
  file: z.string(),
  exists: z.boolean(),
  fileHash: z.string().nullable(),
  backupFile: z.string().nullable(),
  pendingRows: z.number().int().nonnegative(),
});
export type AccountPasteTarget = z.infer<typeof accountPasteTargetSchema>;

export const accountPasteValidationSchema = z.object({
  directory: z.string(),
  valid: z.boolean(),
  columns: z.array(z.string()),
  rows: z.array(accountPasteRowResultSchema),
  targets: z.array(accountPasteTargetSchema),
  summary: accountPasteSummarySchema,
  errors: z.array(z.string()),
});
export type AccountPasteValidation = z.infer<typeof accountPasteValidationSchema>;

export const accountPasteExpectedTargetSchema = z.object({
  file: z.string().min(1).max(255),
  fileHash: z.string().min(1).max(128).nullable(),
});
export type AccountPasteExpectedTarget = z.infer<typeof accountPasteExpectedTargetSchema>;

export const accountPasteApplyRequestSchema = z.object({
  table: accountPasteTableSchema,
  allowMissingCredentials: z.boolean().optional(),
  selectedRows: z
    .array(z.number().int().positive())
    .min(1)
    .max(ACCOUNT_PASTE_LIMITS.maxRows)
    .refine((items) => new Set(items).size === items.length, {
      message: "selectedRows 不能重复。",
    }),
  expectedTargets: z
    .array(accountPasteExpectedTargetSchema)
    .min(1)
    .max(ACCOUNT_PASTE_LIMITS.maxColumns)
    .refine((items) => new Set(items.map((item) => item.file)).size === items.length, {
      message: "expectedTargets 文件不能重复。",
    }),
});
export type AccountPasteApplyRequest = z.infer<typeof accountPasteApplyRequestSchema>;

export const accountPasteAppliedFileSchema = z.object({
  provider: z.enum(PROVIDERS),
  targetFile: z.string(),
  backupFile: z.string().nullable(),
  rows: z.number().int().nonnegative(),
  created: z.number().int().nonnegative(),
  updated: z.number().int().nonnegative(),
});
export type AccountPasteAppliedFile = z.infer<typeof accountPasteAppliedFileSchema>;

export const accountPasteApplyResultSchema = z.object({
  applied: z.object({
    files: z.array(accountPasteAppliedFileSchema),
    created: z.number().int().nonnegative(),
    updated: z.number().int().nonnegative(),
  }),
  list: accountImportListSchema,
});
export type AccountPasteApplyResult = z.infer<typeof accountPasteApplyResultSchema>;

const moneyText = z
  .string()
  .min(1)
  .max(40)
  .regex(/^-?\d+(?:\.\d+)?$/, "Expected a decimal amount.");

export const namesiloOrderNumberSchema = z.string().regex(/^\d{1,20}$/, "Invalid order number.");

export const namesiloOrderSummarySchema = z.object({
  orderNumber: z.string().min(1).max(32),
  orderDate: z.string().min(1).max(40),
  method: z.string().max(80),
  total: moneyText,
});
export type NamesiloOrderSummary = z.infer<typeof namesiloOrderSummarySchema>;

export const namesiloOrderLineSchema = z.object({
  description: z.string().max(500),
  yearsQty: z.number().nonnegative().nullable(),
  price: moneyText.nullable(),
  subtotal: moneyText.nullable(),
  status: z.string().max(80),
});
export type NamesiloOrderLine = z.infer<typeof namesiloOrderLineSchema>;

export const namesiloBillingOverviewSchema = z.object({
  accountId: id,
  provider: z.literal("namesilo"),
  currency: z.literal("USD"),
  balance: moneyText,
  fetchedAt: isoString,
  orders: z.array(namesiloOrderSummarySchema),
});
export type NamesiloBillingOverview = z.infer<typeof namesiloBillingOverviewSchema>;

export const namesiloOrderDetailSchema = z.object({
  accountId: id,
  provider: z.literal("namesilo"),
  currency: z.literal("USD"),
  orderNumber: z.string().min(1).max(32),
  orderDate: z.string().min(1).max(40),
  method: z.string().max(80),
  total: moneyText,
  items: z.array(namesiloOrderLineSchema),
  fetchedAt: isoString,
});
export type NamesiloOrderDetail = z.infer<typeof namesiloOrderDetailSchema>;

const openproviderCurrencyCode = z
  .string()
  .regex(/^[A-Z]{3}$/, "Expected a 3-letter currency code.");

export const openproviderBillingSummarySchema = z.object({
  accountId: id,
  provider: z.literal("openprovider"),
  currency: openproviderCurrencyCode,
  balance: moneyText,
  reservedBalance: moneyText,
  fetchedAt: isoString,
});
export type OpenproviderBillingSummary = z.infer<typeof openproviderBillingSummarySchema>;

export const openproviderTransactionSchema = z.object({
  referenceId: z.number().int().nonnegative(),
  creationDate: z.string().min(1).max(40),
  action: z.string().max(120),
  subject: z.string().max(500),
  objectType: z.string().max(120),
  quantity: z.number().nonnegative().nullable(),
  total: moneyText,
  currency: openproviderCurrencyCode,
});
export type OpenproviderTransaction = z.infer<typeof openproviderTransactionSchema>;

export const openproviderPaymentSchema = z.object({
  id: z.number().int().nonnegative(),
  creationDate: z.string().min(1).max(40),
  method: z.string().max(120),
  status: z.string().max(120),
  amount: moneyText,
  currency: openproviderCurrencyCode,
});
export type OpenproviderPayment = z.infer<typeof openproviderPaymentSchema>;

export const openproviderInvoiceSchema = z.object({
  id: z.number().int().nonnegative(),
  invoiceNumber: z.string().max(120),
  creationDate: z.string().min(1).max(40),
  amount: moneyText,
  currency: openproviderCurrencyCode,
  invoiceUrl: z.string().max(2048).nullable(),
  attachmentUrl: z.string().max(2048).nullable(),
});
export type OpenproviderInvoice = z.infer<typeof openproviderInvoiceSchema>;

const openproviderBillingListFields = {
  accountId: id,
  provider: z.literal("openprovider"),
  total: z.number().int().nonnegative(),
  limit: z.number().int().min(1).max(100),
  offset: z.number().int().min(0),
  fetchedAt: isoString,
};

export const openproviderTransactionListSchema = z.object({
  ...openproviderBillingListFields,
  resource: z.literal("transactions"),
  items: z.array(openproviderTransactionSchema),
});
export type OpenproviderTransactionList = z.infer<typeof openproviderTransactionListSchema>;

export const openproviderPaymentListSchema = z.object({
  ...openproviderBillingListFields,
  resource: z.literal("payments"),
  items: z.array(openproviderPaymentSchema),
});
export type OpenproviderPaymentList = z.infer<typeof openproviderPaymentListSchema>;

export const openproviderInvoiceListSchema = z.object({
  ...openproviderBillingListFields,
  resource: z.literal("invoices"),
  items: z.array(openproviderInvoiceSchema),
});
export type OpenproviderInvoiceList = z.infer<typeof openproviderInvoiceListSchema>;

export const healthSchema = z.object({
  status: z.literal("ok"),
  service: z.literal("domain-dashboard"),
  version: z.string(),
  database: z.literal("ok"),
  uptimeSeconds: z.number().nonnegative(),
  startedAt: z.string(),
  buildChanged: z.boolean(),
  webBuildId: z.string().nullable(),
});
export type HealthStatus = z.infer<typeof healthSchema>;
