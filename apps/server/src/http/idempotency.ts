import { HttpError } from "./errors.js";

export function requireIdempotencyKey(value: string | string[] | undefined): string {
  if (typeof value !== "string" || value.trim().length < 8 || value.length > 120) {
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      "Idempotency-Key header is required and must be 8-120 characters.",
    );
  }
  return value.trim();
}
