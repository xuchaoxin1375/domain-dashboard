import { eq } from "drizzle-orm";
import type { AppDatabase } from "../db/client.js";
import { providerAccounts } from "../db/schema.js";
import type {
  ProviderAccountProfile,
  ProviderAdapter,
  ProviderContext,
} from "../providers/types.js";
import {
  type AccountProfileColumns,
  normalizeProfileValue,
  profileFromColumns,
} from "./profile.js";
import { getAccountRow } from "./repository.js";

export interface ProfileRefreshFailure {
  accountId: string;
  provider: string;
  errorCode: string;
}

function providerErrorCode(error: unknown): string {
  if (!error || typeof error !== "object" || !("code" in error)) return "PROVIDER_ERROR";
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" && code.trim() !== "" ? code : "PROVIDER_ERROR";
}

/**
 * 只读资料刷新：仅在主操作（连接测试/域名同步）成功后调用。
 * 失败不改变账号状态或旧资料，只回调不含资料值与凭据的安全错误码。
 */
export async function refreshAccountProfile(params: {
  database: AppDatabase;
  accountId: string;
  provider: string;
  adapter: ProviderAdapter;
  ctx: ProviderContext;
  onFailure?: (failure: ProfileRefreshFailure) => void;
}): Promise<boolean> {
  const fetchProfile = params.adapter.fetchAccountProfile;
  if (!fetchProfile || params.ctx.signal?.aborted) return false;
  let profile: ProviderAccountProfile;
  try {
    profile = await fetchProfile.call(params.adapter, params.ctx);
  } catch (error) {
    if (params.ctx.signal?.aborted) return false;
    params.onFailure?.({
      accountId: params.accountId,
      provider: params.provider,
      errorCode: providerErrorCode(error),
    });
    return false;
  }
  const row = getAccountRow(params.database, params.accountId);
  if (!row) return false;
  const current = profileFromColumns(row);
  const candidates = [
    ["profileEmail", normalizeProfileValue(profile.email), current.email],
    ["profileName", normalizeProfileValue(profile.name), current.name],
    ["externalId", normalizeProfileValue(profile.externalId), current.externalId],
  ] as const;
  const changed: Partial<AccountProfileColumns> = {};
  for (const [column, value, existing] of candidates) {
    if (value === null || value === existing) continue;
    changed[column] = value;
  }
  if (Object.keys(changed).length === 0) return true;
  params.database.db
    .update(providerAccounts)
    .set({ ...changed, updatedAt: new Date() })
    .where(eq(providerAccounts.id, params.accountId))
    .run();
  return true;
}
