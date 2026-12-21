import { z } from "zod";

/**
 * API 错误信封中允许出现的错误码。
 *
 * 服务端 `HttpError`、`sendError`、`errorBody` 与导入错误都使用该联合类型，
 * 未登记的字符串会在 TypeScript 类型检查阶段暴露。新增错误码时同时更新
 * `docs/design/api-contract.md` 的错误表（契约测试会核对两处是否一致）。
 */
export const ERROR_CODES = [
  "VALIDATION_ERROR",
  "INVALID_NAMESERVER",
  "AUTH_REQUIRED",
  "INVALID_CREDENTIALS",
  "AUTH_DISABLED",
  "SETUP_ALREADY_COMPLETED",
  "SETUP_LOCAL_ONLY",
  "OPS_AUTH_REQUIRED",
  "OPS_LOCAL_ONLY",
  "CSRF_INVALID",
  "MOCK_DISABLED",
  "LIFECYCLE_DISABLED",
  "LIFECYCLE_LOCAL_ONLY",
  "LIFECYCLE_RESTART_UNSUPPORTED",
  "LIFECYCLE_BUSY",
  "LIFECYCLE_IN_PROGRESS",
  "OPS_BUSY",
  "OPS_IN_PROGRESS",
  "NOT_FOUND",
  "CONFIG_NOT_FOUND",
  "CONFIG_INVALID",
  "CONFIG_CHANGED",
  "CONFIG_UNVERIFIED",
  "CONFIG_WRITE_FAILED",
  "IMPORT_FILE_NOT_FOUND",
  "IMPORT_ROW_NOT_FOUND",
  "IMPORT_ROW_NOT_IMPORTABLE",
  "IMPORT_EMPTY",
  "INVALID_ACCOUNT",
  "CREDENTIALS_REQUIRED",
  "CREDENTIALS_INVALID",
  "BILLING_UNSUPPORTED",
  "SYNC_NOT_SUPPORTED",
  "SYNC_FAILED",
  "ACCOUNT_BUSY",
  "PREVIEW_EXPIRED",
  "PREVIEW_CONSUMED",
  "INELIGIBLE_DOMAIN",
  "BATCH_TOO_LARGE",
  "BATCH_RUN_ACTIVE",
  "BATCH_NOT_RESUMABLE",
  "BATCH_NOT_ADVANCEABLE",
  "BATCH_APPLY_FAILED",
  "NO_ELIGIBLE_DOMAINS",
  "SYNC_RUN_ACTIVE",
  "WHOIS_JOB_ACTIVE",
  "WHOIS_JOB_RUNNING",
  "NO_RETRYABLE_ITEMS",
  "IDEMPOTENCY_CONFLICT",
  "NO_SYNCABLE_ACCOUNTS",
  "PROVIDER_AUTH",
  "PROVIDER_RATE_LIMITED",
  "PROVIDER_REJECTED",
  "PROVIDER_ERROR",
  "PROVIDER_UNAVAILABLE",
  "RATE_LIMITED",
  "INTERNAL",
] as const;

export type ApiErrorCode = (typeof ERROR_CODES)[number];

export const apiErrorSchema = z.object({
  error: z.object({
    code: z.enum(ERROR_CODES),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});
export type ApiError = z.infer<typeof apiErrorSchema>;
