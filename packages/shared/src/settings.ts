import { z } from "zod";

export const DEFAULT_SKIP_FRESH_MINUTES = 0;
export const MAX_SKIP_FRESH_MINUTES = 1440;

export const skipFreshMinutesSchema = z.number().int().min(0).max(MAX_SKIP_FRESH_MINUTES);

export const settingsSchema = z
  .object({
    sync: z
      .object({
        skipFreshMinutes: skipFreshMinutesSchema,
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
  })
  .strict()
  .refine((value) => value.sync?.skipFreshMinutes !== undefined, {
    message: "At least one setting field is required.",
  });
export type SettingsUpdate = z.infer<typeof settingsUpdateSchema>;
