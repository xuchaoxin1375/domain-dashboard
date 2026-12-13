import { z } from "zod";
import { NORMALIZED_STATUSES, PROVIDERS } from "./status.js";

export const nameserverSchema = z.object({
  host: z.string().min(1).max(253),
  provider: z.string().min(1).max(80).optional(),
});

export type Nameserver = z.infer<typeof nameserverSchema>;

export const domainSummarySchema = z.object({
  id: z.string().min(1),
  accountId: z.string().min(1),
  accountLabel: z.string(),
  provider: z.enum(PROVIDERS),
  name: z.string().min(1).max(253),
  unicodeName: z.string().max(255).nullable().optional(),
  tld: z.string().min(2).max(63),
  statusRaw: z.string(),
  statusNorm: z.enum(NORMALIZED_STATUSES),
  lifecycle: z.string().nullable().optional(),
  expiresAt: z.string().nullable(),
  renewalAt: z.string().nullable(),
  autoRenew: z.boolean(),
  locked: z.boolean(),
  privacy: z.boolean(),
  nameservers: z.array(nameserverSchema),
  lastSyncedAt: z.string(),
  detailSyncedAt: z.string().nullable(),
  syncError: z.string().nullable(),
});

export type DomainSummary = z.infer<typeof domainSummarySchema>;

export const domainDetailSchema = domainSummarySchema.extend({
  flags: z.record(z.string(), z.unknown()),
  rawStatus: z.string(),
  recentOperations: z.array(
    z.object({
      id: z.string(),
      action: z.string(),
      status: z.string(),
      createdAt: z.string(),
    }),
  ),
});

export type DomainDetail = z.infer<typeof domainDetailSchema>;

export const accountSummarySchema = z.object({
  id: z.string().min(1),
  provider: z.enum(PROVIDERS),
  label: z.string().min(1),
  mode: z.enum(["read_only", "read_write"]),
  status: z.enum(["ok", "error", "unknown"]),
  lastCheckedAt: z.string().nullable(),
  lastListSyncAt: z.string().nullable(),
  lastDetailSyncAt: z.string().nullable(),
  domainCount: z.number().int().nonnegative(),
});

export type AccountSummary = z.infer<typeof accountSummarySchema>;

export const providerCapabilitiesSchema = z.object({
  listDomains: z.boolean(),
  getDomain: z.boolean(),
  readNameservers: z.boolean(),
  updateNameservers: z.boolean(),
  dnsRecords: z.boolean(),
  renew: z.boolean(),
});

export type ProviderCapabilities = z.infer<typeof providerCapabilitiesSchema>;

export const expiryWindowSchema = z.enum([
  "all",
  "30d",
  "14d",
  "7d",
  "expired",
  "grace",
  "redemption",
]);

export const domainSortSchema = z.enum(["name", "expiresAt", "status", "provider", "recent"]);

export const domainListQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  provider: z.enum(PROVIDERS).optional(),
  accountId: z.string().min(1).max(64).optional(),
  status: z.enum(NORMALIZED_STATUSES).optional(),
  expiry: expiryWindowSchema.optional(),
  sort: domainSortSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(25),
});

export const statsSummarySchema = z.object({
  total: z.number().int().nonnegative(),
  active: z.number().int().nonnegative(),
  expiring30: z.number().int().nonnegative(),
  expiring14: z.number().int().nonnegative(),
  expiring7: z.number().int().nonnegative(),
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
  byProvider: z.array(
    z.object({
      provider: z.enum(PROVIDERS),
      count: z.number().int().nonnegative(),
    }),
  ),
  byAccount: z.array(
    z.object({
      accountId: z.string(),
      label: z.string(),
      count: z.number().int().nonnegative(),
    }),
  ),
  byTld: z.array(
    z.object({
      tld: z.string(),
      count: z.number().int().nonnegative(),
    }),
  ),
  latestSyncAt: z.string().nullable(),
  generatedAt: z.string(),
});

export const apiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});

export const nameserverTargetSchema = z.array(z.string().min(1).max(253)).min(2).max(6);

export function pagedSchema<T extends z.ZodTypeAny>(itemSchema: T) {
  return z.object({
    items: z.array(itemSchema),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1).max(200),
    total: z.number().int().nonnegative(),
  });
}

export const domainListResponseSchema = pagedSchema(domainSummarySchema);
export const accountListResponseSchema = pagedSchema(accountSummarySchema);

export type DomainListResponse = z.infer<typeof domainListResponseSchema>;
export type AccountListResponse = z.infer<typeof accountListResponseSchema>;
export type StatsSummary = z.infer<typeof statsSummarySchema>;
