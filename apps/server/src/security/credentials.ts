import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { ProviderId } from "@domain-dashboard/shared";

export interface Credentials {
  apiKey: string;
  apiSecret: string;
  // 可选：OpenProvider 适配器据此使用生产/沙箱 API 基址；其他注册商忽略。
  endpoint?: string;
  // 可选：Wix 账号级 API 需要的 Account ID（GUID），其他注册商忽略。
  accountId?: string;
}

const ALGORITHM = "aes-256-gcm";

const CREDENTIAL_COMPLETENESS: Record<ProviderId, (credentials: Credentials) => boolean> = {
  spaceship: (credentials) =>
    credentials.apiKey.trim() !== "" && credentials.apiSecret.trim() !== "",
  hostinger: (credentials) => credentials.apiKey.trim() !== "",
  namesilo: (credentials) => credentials.apiKey.trim() !== "",
  ultahost: (credentials) => credentials.apiKey.trim() !== "",
  wix: (credentials) =>
    credentials.apiKey.trim() !== "" && (credentials.accountId ?? "").trim() !== "",
  dynadot: (credentials) => credentials.apiKey.trim() !== "" && credentials.apiSecret.trim() !== "",
  // OpenProvider 同时支持用户名/密码与 Token：Token 形式 apiSecret 为空，只要 apiKey 非空即可用。
  openprovider: (credentials) => credentials.apiKey.trim() !== "",
  truehost: (credentials) => credentials.apiKey.trim() !== "",
  westcn: (credentials) => credentials.apiKey.trim() !== "",
};

/** 判断已保存凭据是否满足该注册商外部 API 调用的最低要求；空凭据占位账号返回 false。 */
export function credentialsCompleteFor(provider: ProviderId, credentials: Credentials): boolean {
  return CREDENTIAL_COMPLETENESS[provider]?.(credentials) ?? false;
}

export function encryptCredentials(credentials: Credentials, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(credentials), "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `v1$${iv.toString("base64url")}$${tag.toString("base64url")}$${ciphertext.toString("base64url")}`;
}

export function decryptCredentials(payload: string, key: Buffer): Credentials | null {
  const [version, ivText, tagText, ciphertextText] = payload.split("$");
  if (version !== "v1" || !ivText || !tagText || !ciphertextText) return null;
  try {
    const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(ivText, "base64url"));
    decipher.setAuthTag(Buffer.from(tagText, "base64url"));
    const plaintext = Buffer.concat([
      decipher.update(Buffer.from(ciphertextText, "base64url")),
      decipher.final(),
    ]).toString("utf8");
    const parsed = JSON.parse(plaintext) as Credentials;
    if (typeof parsed.apiKey !== "string" || typeof parsed.apiSecret !== "string") return null;
    if (parsed.endpoint !== undefined && typeof parsed.endpoint !== "string") return null;
    if (parsed.accountId !== undefined && typeof parsed.accountId !== "string") return null;
    return parsed;
  } catch {
    return null;
  }
}
