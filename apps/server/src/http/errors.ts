import type { ApiErrorCode } from "@domain-dashboard/shared";
import type { ZodFastifySchemaValidationError } from "@fastify/type-provider-zod";
import type { FastifyReply } from "fastify";

/** 将 type-provider-zod 的校验错误转换为原有 Zod issue 形状的 details。 */
export function validationErrorDetails(validation: ZodFastifySchemaValidationError[]) {
  return validation.map((issue) => {
    const path = issue.instancePath
      .split("/")
      .slice(1)
      .filter(Boolean)
      .map((segment) => (/^\d+$/.test(segment) ? Number(segment) : segment));
    return {
      ...issue.params,
      code: issue.keyword,
      path,
      message: issue.message,
    };
  });
}

export class HttpError extends Error {
  readonly statusCode: number;
  readonly code: ApiErrorCode;
  readonly details?: unknown;

  constructor(statusCode: number, code: ApiErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = "HttpError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function errorBody(code: ApiErrorCode, message: string, details?: unknown) {
  return {
    error: {
      code,
      message,
      ...(details === undefined ? {} : { details }),
    },
  };
}

export function sendError(
  reply: FastifyReply,
  statusCode: number,
  code: ApiErrorCode,
  message: string,
  details?: unknown,
) {
  return reply.code(statusCode).send(errorBody(code, message, details));
}
