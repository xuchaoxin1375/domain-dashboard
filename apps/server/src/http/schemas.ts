import { z } from "zod";

/**
 * 可选 JSON 请求体：Fastify 对无 body 请求传入 undefined/null，
 * 统一归一为 {} 后再交给原 schema 校验，以保持“省略 body 合法”的既有契约。
 */
export function optionalJsonBody<T extends z.ZodType>(schema: T) {
  return z.preprocess((value) => (value === undefined || value === null ? {} : value), schema);
}
