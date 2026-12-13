import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export interface Credentials {
  apiKey: string;
  apiSecret: string;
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
    return typeof parsed.apiKey === "string" && typeof parsed.apiSecret === "string"
      ? parsed
      : null;
  } catch {
    return null;
  }
}
