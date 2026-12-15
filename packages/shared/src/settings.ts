import { z } from "zod";

export const DEFAULT_SKIP_FRESH_MINUTES = 0;
export const MAX_SKIP_FRESH_MINUTES = 1440;
export const DEFAULT_IGNORE_AUTH_FAILED_ACCOUNTS = true;

export const skipFreshMinutesSchema = z.number().int().min(0).max(MAX_SKIP_FRESH_MINUTES);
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
    accounts: z
      .object({
        directory: accountsDirectorySchema,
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
    accounts: z
      .object({
        directory: accountsDirectorySchema.optional(),
      })
      .strict()
      .optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.sync?.skipFreshMinutes !== undefined ||
      value.domains?.ignoreAuthFailedAccounts !== undefined ||
      value.accounts?.directory !== undefined,
    {
      message: "At least one setting field is required.",
    },
  );
export type SettingsUpdate = z.infer<typeof settingsUpdateSchema>;
