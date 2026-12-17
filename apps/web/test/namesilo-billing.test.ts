import { describe, expect, it } from "vitest";
import { ApiError } from "../src/api/client.js";
import { formatUsdAmount } from "../src/lib/format.js";
import {
  formatOrderDate,
  formatYearsQty,
  namesiloBillingErrorMessage,
  namesiloOrderLineItems,
  supportsNamesiloBilling,
} from "../src/lib/namesilo-billing.js";
import { headerFitWidth } from "../src/lib/table-geometry.js";
import { NAMESILO_ORDER_COLUMNS } from "../src/lib/table-prefs.js";

describe("NameSilo billing UI helpers", () => {
  it("shows the billing entry only for live NameSilo accounts", () => {
    expect(supportsNamesiloBilling({ kind: "live", provider: "namesilo" })).toBe(true);
    expect(supportsNamesiloBilling({ kind: "mock", provider: "namesilo" })).toBe(false);
    expect(supportsNamesiloBilling({ kind: "live", provider: "spaceship" })).toBe(false);
    expect(supportsNamesiloBilling({ kind: "mock", provider: "spaceship" })).toBe(false);
  });

  it("formats USD amounts as decimal currency strings", () => {
    expect(formatUsdAmount("38.00")).toBe("$38.00");
    expect(formatUsdAmount("0")).toBe("$0.00");
    expect(formatUsdAmount("1234.5")).toBe("$1,234.50");
    expect(formatUsdAmount("-2.5")).toBe("-$2.50");
    expect(formatUsdAmount(null)).toBe("—");
    expect(formatUsdAmount("")).toBe("—");
    expect(formatUsdAmount("1e3")).toBe("—");
    expect(formatUsdAmount("not-a-number")).toBe("—");
  });

  it("keeps order dates and line item quantities readable", () => {
    expect(formatOrderDate("2026-12-16 03:39:33")).toBe("2026-12-16 03:39:33");
    expect(formatOrderDate("")).toBe("—");
    expect(formatYearsQty(2)).toBe("2 年");
    expect(formatYearsQty(null)).toBe("—");
  });

  it("maps billing API errors to readable Chinese messages", () => {
    expect(
      namesiloBillingErrorMessage(new ApiError("PROVIDER_AUTH", "NameSilo API Key 无效或已失效。")),
    ).toBe("NameSilo API Key 无效或已失效，请更新账号凭据后重试。");
    expect(namesiloBillingErrorMessage(new ApiError("PROVIDER_RATE_LIMITED", "限流"))).toBe(
      "NameSilo 暂时限流，请稍后重试。",
    );
    expect(namesiloBillingErrorMessage(new ApiError("BILLING_UNSUPPORTED", "不支持"))).toBe(
      "仅 NameSilo 真实账号支持账单查询。",
    );
    expect(
      namesiloBillingErrorMessage(
        new ApiError("PROVIDER_REJECTED", "订单不存在，或不属于当前 NameSilo 账号。"),
      ),
    ).toBe("订单不存在，或不属于当前 NameSilo 账号。");
    expect(namesiloBillingErrorMessage(new Error("boom"))).toBe("boom");
    expect(namesiloBillingErrorMessage(null)).toBe("账单查询失败，请稍后重试。");
  });

  it("keeps duplicate order line items addressable with distinct keys", () => {
    const item = {
      description: "Domain Renewal",
      yearsQty: 1,
      price: "8.99",
      subtotal: "8.99",
      status: "Completed",
    };
    const rows = namesiloOrderLineItems([item, { ...item }, { ...item, yearsQty: 2 }]);
    expect(rows.map((row) => row.item.yearsQty)).toEqual([1, 1, 2]);
    expect(new Set(rows.map((row) => row.key)).size).toBe(3);
  });

  it("keeps order column minimums wide enough for header labels and resizer safe zone", () => {
    for (const column of NAMESILO_ORDER_COLUMNS) {
      expect(column.min).toBeGreaterThanOrEqual(headerFitWidth(column.label));
      expect(column.width).toBeGreaterThanOrEqual(column.min);
      expect(column.max).toBeGreaterThanOrEqual(column.width);
    }
  });
});
