import type { AccountProfile } from "@domain-dashboard/shared";

const MAX_PROFILE_VALUE_LENGTH = 320;

export const PROFILE_KEYS = ["loginName", "email", "name", "externalId"] as const;
export type ProfileKey = (typeof PROFILE_KEYS)[number];

export function normalizeProfileValue(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, MAX_PROFILE_VALUE_LENGTH);
}

export function emptyAccountProfile(): AccountProfile {
  return { loginName: null, email: null, name: null, externalId: null };
}

export function normalizeAccountProfile(
  input: Partial<Record<keyof AccountProfile, unknown>>,
): AccountProfile {
  return {
    loginName: normalizeProfileValue(input.loginName),
    email: normalizeProfileValue(input.email),
    name: normalizeProfileValue(input.name),
    externalId: normalizeProfileValue(input.externalId),
  };
}

export interface AccountProfileColumns {
  loginName: string | null;
  profileEmail: string | null;
  profileName: string | null;
  externalId: string | null;
}

export function profileFromColumns(row: Partial<AccountProfileColumns>): AccountProfile {
  return normalizeAccountProfile({
    loginName: row.loginName,
    email: row.profileEmail,
    name: row.profileName,
    externalId: row.externalId,
  });
}

export function profileColumnValues(
  profile: Partial<AccountProfile>,
  keys: readonly ProfileKey[] = PROFILE_KEYS,
): Partial<AccountProfileColumns> {
  const values: Partial<AccountProfileColumns> = {};
  for (const key of keys) {
    if (!(key in profile)) continue;
    const value = normalizeProfileValue(profile[key]);
    if (key === "loginName") values.loginName = value;
    else if (key === "email") values.profileEmail = value;
    else if (key === "name") values.profileName = value;
    else values.externalId = value;
  }
  return values;
}

/** API 资料合并：仅取非空白名单字段，空/缺失字段不覆盖本地值。 */
export function nonEmptyProfileColumns(
  update: Partial<Record<keyof AccountProfile, unknown>>,
): Partial<AccountProfileColumns> {
  const values: Partial<AccountProfileColumns> = {};
  for (const key of PROFILE_KEYS) {
    const value = normalizeProfileValue(update[key]);
    if (value === null) continue;
    if (key === "loginName") values.loginName = value;
    else if (key === "email") values.profileEmail = value;
    else if (key === "name") values.profileName = value;
    else values.externalId = value;
  }
  return values;
}

export function profileDiffers(
  current: AccountProfile,
  next: Partial<AccountProfile>,
  keys: readonly ProfileKey[],
): boolean {
  return keys.some((key) => {
    if (!(key in next)) return false;
    return normalizeProfileValue(current[key]) !== normalizeProfileValue(next[key]);
  });
}
