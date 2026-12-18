import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export interface Credentials {
  apiKey: string;
  apiSecret: string;
  // 可选：OpenProvider 适配器据此使用生产/沙箱 API 基址；其他注册商忽略。
  endpoint?: string;
  // 可选：Wix 账号级 API 需要的 Account ID（GUID），其他注册商忽略。
  accountId?: string;
}

const ALGORITHM = "aes-256-gcm";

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
