import { z } from "zod";
import { skipFreshMinutesSchema } from "./settings.js";
import { PROVIDERS } from "./status.js";

const id = z.string().min(1).max(80);
const isoString = z.string().min(1);
const nullableIso = isoString.nullable();

export const SYNC_RUN_STATUSES = [
  "running",
  "completed",
  "partial",
  "failed",
  "cancelled",
] as const;
export type SyncRunStatus = (typeof SYNC_RUN_STATUSES)[number];

export const SYNC_RUN_ITEM_STATUSES = [
  "queued",
  "running",
  "succeeded",
  "failed",
  "cancelled",
  "skipped",
] as const;
export type SyncRunItemStatus = (typeof SYNC_RUN_ITEM_STATUSES)[number];

export const SYNC_PROGRESS_PHASES = ["listing", "details", "saving"] as const;
export type SyncProgressPhase = (typeof SYNC_PROGRESS_PHASES)[number];

export const syncProgressSchema = z.object({
  phase: z.enum(SYNC_PROGRESS_PHASES),
  processed: z.number().int().nonnegative(),
  total: z.number().int().nonnegative().nullable(),
  current: z.string().nullable(),
  detail: z.string().nullable(),
});
export type SyncProgress = z.infer<typeof syncProgressSchema>;

export const syncRunItemStatsSchema = z.object({
  pages: z.number().int().nonnegative(),
  listRequests: z.number().int().nonnegative(),
  detailRequests: z.number().int().nonnegative(),
  detailTargets: z.number().int().nonnegative(),
  detailFailures: z.number().int().nonnegative(),
  listOnly: z.number().int().nonnegative(),
});
export type SyncRunItemStats = z.infer<typeof syncRunItemStatsSchema>;

export const SYNC_RUN_EVENT_LEVELS = ["info", "warn"] as const;
export type SyncRunEventLevel = (typeof SYNC_RUN_EVENT_LEVELS)[number];

export const SYNC_RUN_SKIP_REASONS = ["paused", "auth_blocked", "fresh"] as const;
export type SyncRunSkipReason = (typeof SYNC_RUN_SKIP_REASONS)[number];

export const syncRunEventSchema = z.object({
  at: isoString,
  level: z.enum(SYNC_RUN_EVENT_LEVELS),
  message: z.string(),
});
export type SyncRunEvent = z.infer<typeof syncRunEventSchema>;

export const syncRunItemSchema = z.object({
  accountId: id,
  accountLabel: z.string(),
  provider: z.enum(PROVIDERS),
  status: z.enum(SYNC_RUN_ITEM_STATUSES),
  skipReason: z.enum(SYNC_RUN_SKIP_REASONS).nullable(),
  progress: syncProgressSchema.nullable(),
  stats: syncRunItemStatsSchema,
  events: z.array(syncRunEventSchema),
  domainCount: z.number().int().nonnegative().nullable(),
  removed: z.number().int().nonnegative().nullable(),
  error: z.string().nullable(),
  lastListSyncAt: nullableIso,
  startedAt: nullableIso,
  finishedAt: nullableIso,
});
export type SyncRunItem = z.infer<typeof syncRunItemSchema>;

export const syncRunSummarySchema = z.object({
  total: z.number().int().nonnegative(),
  queued: z.number().int().nonnegative(),
  running: z.number().int().nonnegative(),
  succeeded: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  cancelled: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
});
export type SyncRunSummary = z.infer<typeof syncRunSummarySchema>;

export const syncRunLaneSchema = z.object({
  provider: z.enum(PROVIDERS),
  concurrency: z.number().int().positive(),
  total: z.number().int().nonnegative(),
  queued: z.number().int().nonnegative(),
  running: z.number().int().nonnegative(),
  succeeded: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  cancelled: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
});
export type SyncRunLane = z.infer<typeof syncRunLaneSchema>;

export const syncRunSchema = z.object({
  id,
  status: z.enum(SYNC_RUN_STATUSES),
  createdAt: isoString,
  startedAt: nullableIso,
  finishedAt: nullableIso,
  cancelRequested: z.boolean(),
  force: z.boolean(),
  skipFreshMinutes: z.number().int().nonnegative(),
  summary: syncRunSummarySchema,
  lanes: z.array(syncRunLaneSchema),
  items: z.array(syncRunItemSchema),
});
export type SyncRun = z.infer<typeof syncRunSchema>;

export const syncRunResponseSchema = z.object({
  run: syncRunSchema.nullable(),
});
export type SyncRunResponse = z.infer<typeof syncRunResponseSchema>;

export const syncRunCreateRequestSchema = z
  .object({
    providerIds: z.array(z.enum(PROVIDERS)).min(1).max(PROVIDERS.length).optional(),
    accountIds: z.array(id).min(1).max(200).optional(),
    force: z.boolean().optional(),
    skipFreshMinutes: skipFreshMinutesSchema.optional(),
  })
  .default({});
export type SyncRunCreateRequest = z.infer<typeof syncRunCreateRequestSchema>;
