import { z } from "zod";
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
] as const;
export type SyncRunItemStatus = (typeof SYNC_RUN_ITEM_STATUSES)[number];

export const SYNC_PROGRESS_PHASES = ["listing", "details", "saving"] as const;
export type SyncProgressPhase = (typeof SYNC_PROGRESS_PHASES)[number];

export const syncProgressSchema = z.object({
  phase: z.enum(SYNC_PROGRESS_PHASES),
  processed: z.number().int().nonnegative(),
  total: z.number().int().nonnegative().nullable(),
  current: z.string().nullable(),
});
export type SyncProgress = z.infer<typeof syncProgressSchema>;

export const syncRunItemSchema = z.object({
  accountId: id,
  accountLabel: z.string(),
  provider: z.enum(PROVIDERS),
  status: z.enum(SYNC_RUN_ITEM_STATUSES),
  progress: syncProgressSchema.nullable(),
  domainCount: z.number().int().nonnegative().nullable(),
  removed: z.number().int().nonnegative().nullable(),
  error: z.string().nullable(),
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
});
export type SyncRunSummary = z.infer<typeof syncRunSummarySchema>;

export const syncRunSchema = z.object({
  id,
  status: z.enum(SYNC_RUN_STATUSES),
  createdAt: isoString,
  startedAt: nullableIso,
  finishedAt: nullableIso,
  cancelRequested: z.boolean(),
  summary: syncRunSummarySchema,
  items: z.array(syncRunItemSchema),
});
export type SyncRun = z.infer<typeof syncRunSchema>;

export const syncRunResponseSchema = z.object({
  run: syncRunSchema.nullable(),
});
export type SyncRunResponse = z.infer<typeof syncRunResponseSchema>;

export const syncRunCreateRequestSchema = z
  .object({
    accountIds: z.array(id).min(1).max(200).optional(),
  })
  .default({});
export type SyncRunCreateRequest = z.infer<typeof syncRunCreateRequestSchema>;
