import { z } from "zod";
import { whoisConcurrencySchema } from "./whois.js";

export const DEFAULT_SKIP_FRESH_MINUTES = 0;
export const MAX_SKIP_FRESH_MINUTES = 1440;
export const DEFAULT_IGNORE_AUTH_FAILED_ACCOUNTS = true;
export const DEFAULT_PREFILL_MISSING_PROFILE_FROM_CONFIG = true;
export const LIST_PAGE_SIZE_OPTIONS = [10, 20, 50, 100] as const;
export type ListPageSize = (typeof LIST_PAGE_SIZE_OPTIONS)[number];
export const DEFAULT_LIST_PAGE_SIZE: ListPageSize = 50;

export const skipFreshMinutesSchema = z.number().int().min(0).max(MAX_SKIP_FRESH_MINUTES);
export const listPageSizeSchema = z.union([
  z.literal(LIST_PAGE_SIZE_OPTIONS[0]),
  z.literal(LIST_PAGE_SIZE_OPTIONS[1]),
  z.literal(LIST_PAGE_SIZE_OPTIONS[2]),
  z.literal(LIST_PAGE_SIZE_OPTIONS[3]),
]);
export const accountsDirectorySchema = z.string().trim().min(1).max(4096);

export const settingsSchema = z
  .object({
    sync: z
      .object({
        skipFreshMinutes: skipFreshMinutesSchema,
      })
      .strict(),
    domains: z
      .object({
        ignoreAuthFailedAccounts: z.boolean(),
      })
      .strict(),
    lists: z
      .object({
        defaultPageSize: listPageSizeSchema,
      })
      .strict(),
    whois: z
      .object({
        concurrency: whoisConcurrencySchema,
      })
      .strict(),
    accounts: z
      .object({
        directory: accountsDirectorySchema,
        prefillMissingProfileFromConfig: z.boolean(),
      })
      .strict(),
  })
  .strict();
export type Settings = z.infer<typeof settingsSchema>;

export const settingsUpdateSchema = z
  .object({
    sync: z
      .object({
        skipFreshMinutes: skipFreshMinutesSchema.optional(),
      })
      .strict()
      .optional(),
    domains: z
      .object({
        ignoreAuthFailedAccounts: z.boolean().optional(),
      })
      .strict()
      .optional(),
    lists: z
      .object({
        defaultPageSize: listPageSizeSchema.optional(),
      })
      .strict()
      .optional(),
    whois: z
      .object({
        concurrency: whoisConcurrencySchema.optional(),
      })
      .strict()
      .optional(),
    accounts: z
      .object({
        directory: accountsDirectorySchema.optional(),
        prefillMissingProfileFromConfig: z.boolean().optional(),
      })
      .strict()
      .optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.sync?.skipFreshMinutes !== undefined ||
      value.domains?.ignoreAuthFailedAccounts !== undefined ||
      value.lists?.defaultPageSize !== undefined ||
      value.whois?.concurrency !== undefined ||
      value.accounts?.directory !== undefined ||
      value.accounts?.prefillMissingProfileFromConfig !== undefined,
    {
      message: "At least one setting field is required.",
    },
  );
export type SettingsUpdate = z.infer<typeof settingsUpdateSchema>;
