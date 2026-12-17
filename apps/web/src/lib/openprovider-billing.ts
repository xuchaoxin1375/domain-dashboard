import { ApiError } from "../api/client.js";

export const OPENPROVIDER_DATE_HINT = "OpenProvider 返回时间，未做时区换算";

export function supportsOpenproviderBilling(account: { kind: string; provider: string }): boolean {
  return account.kind === "live" && account.provider === "openprovider";
}

export function openproviderBillingErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === "PROVIDER_AUTH") {
      return "OpenProvider 凭据无效，或 API / IP 白名单未开启，请更新凭据后重试。";
    }
    if (error.code === "PROVIDER_RATE_LIMITED") {
      return "OpenProvider 暂时限流，请稍后重试。";
    }
    if (error.code === "BILLING_UNSUPPORTED") {
      return "仅 OpenProvider 真实账号支持账单查询。";
    }
    if (error.code === "CREDENTIALS_INVALID") {
      return "保存的凭据无法解密，请到账号编辑中重新填写。";
    }
    if (error.code === "PROVIDER_REJECTED") {
      return error.message || "OpenProvider 拒绝了本次账单查询。";
    }
    return error.message || "账单查询失败，请稍后重试。";
  }
  if (error instanceof Error && error.message) return error.message;
  return "账单查询失败，请稍后重试。";
}

export function formatOpenproviderDate(value: string): string {
  return value || "—";
}

export function openproviderRecordKeys<T>(items: T[]): Array<{ key: string; item: T }> {
  const seen = new Map<string, number>();
  return items.map((item) => {
    const base = JSON.stringify(item);
    const occurrence = (seen.get(base) ?? 0) + 1;
    seen.set(base, occurrence);
    return { key: `${base}#${occurrence}`, item };
  });
}
