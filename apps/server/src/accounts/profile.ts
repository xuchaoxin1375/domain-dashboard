import type {
  AccountProfile,
  AccountProfileSource,
  AccountProfileSources,
} from "@domain-dashboard/shared";

const MAX_PROFILE_VALUE_LENGTH = 320;

export const PROFILE_KEYS = ["loginName", "email", "name", "externalId"] as const;
export type ProfileKey = (typeof PROFILE_KEYS)[number];

export function normalizeProfileValue(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, MAX_PROFILE_VALUE_LENGTH);
}

export function normalizeProfileSource(value: unknown): AccountProfileSource | null {
  return value === "config" || value === "api" ? value : null;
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

export interface AccountProfileSourceColumns {
  loginNameSource: string | null;
  profileEmailSource: string | null;
  profileNameSource: string | null;
  externalIdSource: string | null;
}

export const PROFILE_VALUE_COLUMN = {
  loginName: "loginName",
  email: "profileEmail",
  name: "profileName",
  externalId: "externalId",
} as const satisfies Record<ProfileKey, keyof AccountProfileColumns>;

export const PROFILE_SOURCE_COLUMN = {
  loginName: "loginNameSource",
  email: "profileEmailSource",
  name: "profileNameSource",
  externalId: "externalIdSource",
} as const satisfies Record<ProfileKey, keyof AccountProfileSourceColumns>;

export function profileFromColumns(row: Partial<AccountProfileColumns>): AccountProfile {
  return normalizeAccountProfile({
    loginName: row.loginName,
    email: row.profileEmail,
    name: row.profileName,
    externalId: row.externalId,
  });
}

export function profileSourcesFromColumns(
  row: Partial<AccountProfileSourceColumns>,
): AccountProfileSources {
  return {
    loginName: normalizeProfileSource(row.loginNameSource),
    email: normalizeProfileSource(row.profileEmailSource),
    name: normalizeProfileSource(row.profileNameSource),
    externalId: normalizeProfileSource(row.externalIdSource),
  };
}

export function profileColumnValues(
  profile: Partial<AccountProfile>,
  keys: readonly ProfileKey[] = PROFILE_KEYS,
): Partial<AccountProfileColumns> {
  const values: Partial<AccountProfileColumns> = {};
  for (const key of keys) {
    if (!(key in profile)) continue;
    values[PROFILE_VALUE_COLUMN[key]] = normalizeProfileValue(profile[key]);
  }
  return values;
}

export function profileSourceColumnValues(
  profile: Partial<AccountProfile>,
  keys: readonly ProfileKey[] = PROFILE_KEYS,
  source: AccountProfileSource = "config",
): Partial<AccountProfileSourceColumns> {
  const values = profileColumnValues(profile, keys);
  const sources: Partial<AccountProfileSourceColumns> = {};
  for (const key of keys) {
    if (!(key in profile)) continue;
    const value = values[PROFILE_VALUE_COLUMN[key]] ?? null;
    sources[PROFILE_SOURCE_COLUMN[key]] = value === null ? null : source;
  }
  return sources;
}

export function profileWriteColumns(
  profile: Partial<AccountProfile>,
  keys: readonly ProfileKey[] = PROFILE_KEYS,
  source: AccountProfileSource = "config",
): Partial<AccountProfileColumns & AccountProfileSourceColumns> {
  return {
    ...profileColumnValues(profile, keys),
    ...profileSourceColumnValues(profile, keys, source),
  };
}

/** API 资料合并：仅取非空白名单字段，空/缺失字段不覆盖本地值。 */
export function nonEmptyProfileColumns(
  update: Partial<Record<keyof AccountProfile, unknown>>,
): Partial<AccountProfileColumns> {
  const values: Partial<AccountProfileColumns> = {};
  for (const key of PROFILE_KEYS) {
    const value = normalizeProfileValue(update[key]);
    if (value === null) continue;
    values[PROFILE_VALUE_COLUMN[key]] = value;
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
