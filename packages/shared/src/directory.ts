import { z } from "zod";
import { accountsDirectorySchema } from "./settings.js";

export const ACCOUNT_DIRECTORY_VALIDATION_STATUSES = [
  "ok",
  "not_found",
  "not_directory",
  "unreadable",
] as const;

export const accountDirectoryValidationRequestSchema = z
  .object({
    directory: accountsDirectorySchema,
  })
  .strict();
export type AccountDirectoryValidationRequest = z.infer<
  typeof accountDirectoryValidationRequestSchema
>;

export const accountDirectoryValidationSchema = z
  .object({
    valid: z.boolean(),
    status: z.enum(ACCOUNT_DIRECTORY_VALIDATION_STATUSES),
    input: z.string(),
    directory: z.string(),
    message: z.string(),
    csvFileCount: z.number().int().nonnegative().nullable(),
  })
  .strict();
export type AccountDirectoryValidation = z.infer<typeof accountDirectoryValidationSchema>;
