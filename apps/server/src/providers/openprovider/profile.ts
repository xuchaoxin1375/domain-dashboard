import type { Credentials } from "../../security/credentials.js";
import type { ProviderAccountProfile } from "../types.js";
import { OpenProviderApiError, openProviderRequest } from "./api.js";

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function textFrom(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed === "" ? null : trimmed;
  }
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

function redactCredentials(message: string, credentials: Credentials): string {
  let redacted = message;
  for (const value of [credentials.apiKey, credentials.apiSecret]) {
    const secret = value.trim();
    if (secret && redacted.includes(secret)) {
      redacted = redacted.replaceAll(secret, "[redacted]");
    }
  }
  return redacted;
}

/**
 * 账号资料只读请求：复用 Bearer 认证缓存与错误分类，只提取白名单字段，
 * 不返回或以日志记录地址、电话、settings 等额外资料。
 */
export async function getOpenProviderProfile(
  credentials: Credentials,
  accountId: string,
  init: RequestInit = {},
): Promise<ProviderAccountProfile> {
  let reply: unknown;
  try {
    reply = await openProviderRequest<unknown>(
      credentials,
      accountId,
      "/resellers?with_settings=true",
      init,
    );
  } catch (error) {
    if (error instanceof OpenProviderApiError) {
      const message = redactCredentials(error.message, credentials);
      if (message !== error.message) {
        throw new OpenProviderApiError(error.status, error.code, message);
      }
    }
    throw error;
  }
  const record = asRecord(reply);
  if (!record) {
    throw new OpenProviderApiError(
      200,
      "PROVIDER_ERROR",
      "OpenProvider 返回了无法识别的账号资料。",
    );
  }
  const nameRecord = asRecord(record.name);
  const firstName = textFrom(nameRecord?.first_name);
  const lastName = textFrom(nameRecord?.last_name);
  const fullName = textFrom(nameRecord?.full_name);
  const combinedName = [firstName, lastName]
    .filter((part): part is string => Boolean(part))
    .join(" ");
  const name = fullName ?? (combinedName || null) ?? textFrom(record.company_name);
  return {
    email: textFrom(record.email),
    name,
    externalId: textFrom(record.id),
  };
}
