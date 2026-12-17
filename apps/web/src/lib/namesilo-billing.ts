import type { NamesiloOrderLine } from "@domain-dashboard/shared";
import { ApiError } from "../api/client.js";

export function namesiloBillingErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === "PROVIDER_AUTH") {
      return "NameSilo API Key 无效或已失效，请更新账号凭据后重试。";
    }
    if (error.code === "PROVIDER_RATE_LIMITED") {
      return "NameSilo 暂时限流，请稍后重试。";
    }
    if (error.code === "BILLING_UNSUPPORTED") {
      return "仅 NameSilo 真实账号支持账单查询。";
    }
    if (error.code === "CREDENTIALS_INVALID") {
      return "保存的凭据无法解密，请到账号编辑中重新填写。";
    }
    return error.message || "账单查询失败，请稍后重试。";
  }
  if (error instanceof Error && error.message) return error.message;
  return "账单查询失败，请稍后重试。";
}

export function formatOrderDate(value: string): string {
  return value || "—";
}

export function formatYearsQty(value: number | null): string {
  return value === null ? "—" : `${value} 年`;
}

export function supportsNamesiloBilling(account: { kind: string; provider: string }): boolean {
  return account.kind === "live" && account.provider === "namesilo";
}

export function namesiloOrderLineItems(
  items: NamesiloOrderLine[],
): Array<{ key: string; item: NamesiloOrderLine }> {
  const seen = new Map<string, number>();
  return items.map((item) => {
    const base = JSON.stringify([
      item.description,
      item.yearsQty,
      item.price,
      item.subtotal,
      item.status,
    ]);
    const occurrence = (seen.get(base) ?? 0) + 1;
    seen.set(base, occurrence);
    return { key: `${base}#${occurrence}`, item };
  });
}
