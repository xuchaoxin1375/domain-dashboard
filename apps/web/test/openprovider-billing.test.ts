import { describe, expect, it } from "vitest";
import { ApiError } from "../src/api/client.js";
import { formatCurrencyAmount, formatCurrencyValue } from "../src/lib/format.js";
import {
  formatOpenproviderDate,
  OPENPROVIDER_DATE_HINT,
  openproviderBillingErrorMessage,
  openproviderRecordKeys,
  supportsOpenproviderBilling,
} from "../src/lib/openprovider-billing.js";
import { headerFitWidth } from "../src/lib/table-geometry.js";
import {
  OPENPROVIDER_INVOICE_COLUMNS,
  OPENPROVIDER_PAYMENT_COLUMNS,
  OPENPROVIDER_TRANSACTION_COLUMNS,
} from "../src/lib/table-prefs.js";

describe("OpenProvider billing UI helpers", () => {
  it("shows the billing entry only for live OpenProvider accounts", () => {
    expect(supportsOpenproviderBilling({ kind: "live", provider: "openprovider" })).toBe(true);
    expect(supportsOpenproviderBilling({ kind: "mock", provider: "openprovider" })).toBe(false);
    expect(supportsOpenproviderBilling({ kind: "live", provider: "namesilo" })).toBe(false);
    expect(supportsOpenproviderBilling({ kind: "live", provider: "spaceship" })).toBe(false);
  });

  it("formats account currency values with safe fallbacks", () => {
    expect(formatCurrencyValue("4.26", "USD")).toBe("$4.26");
    expect(formatCurrencyValue("0", "usd")).toBe("$0.00");
    expect(formatCurrencyValue("1234.5", "USD")).toBe("$1,234.50");
    expect(formatCurrencyAmount("4.26", "USD")).toBe("$4.26 USD");
    expect(formatCurrencyAmount("0", "USD")).toBe("$0.00 USD");
    expect(formatCurrencyValue("4.26", "US")).toBe("4.26");
    expect(formatCurrencyAmount("4.26", "US")).toBe("4.26");
    expect(formatCurrencyValue("4.26", "")).toBe("4.26");
    expect(formatCurrencyValue(null, "USD")).toBe("—");
    expect(formatCurrencyValue("", "USD")).toBe("—");
    expect(formatCurrencyValue("1e3", "USD")).toBe("—");
    expect(formatCurrencyAmount("not-a-number", "USD")).toBe("—");
    expect(formatCurrencyAmount(null, "USD")).toBe("—");
  });

  it("keeps OpenProvider date text unshifted and provides the timezone hint", () => {
    expect(formatOpenproviderDate("2026-12-11 10:12:51")).toBe("2026-12-11 10:12:51");
    expect(formatOpenproviderDate("")).toBe("—");
    expect(OPENPROVIDER_DATE_HINT).toBe("OpenProvider 返回时间，未做时区换算");
  });

  it("maps OpenProvider billing API errors to readable Chinese messages", () => {
    expect(openproviderBillingErrorMessage(new ApiError("PROVIDER_AUTH", "Access denied"))).toBe(
      "OpenProvider 凭据无效，或 API / IP 白名单未开启，请更新凭据后重试。",
    );
    expect(openproviderBillingErrorMessage(new ApiError("PROVIDER_RATE_LIMITED", "Too many"))).toBe(
      "OpenProvider 暂时限流，请稍后重试。",
    );
    expect(openproviderBillingErrorMessage(new ApiError("BILLING_UNSUPPORTED", "不支持"))).toBe(
      "仅 OpenProvider 真实账号支持账单查询。",
    );
    expect(openproviderBillingErrorMessage(new ApiError("CREDENTIALS_INVALID", "解密失败"))).toBe(
      "保存的凭据无法解密，请到账号编辑中重新填写。",
    );
    expect(openproviderBillingErrorMessage(new ApiError("PROVIDER_REJECTED", "已拒绝"))).toBe(
      "已拒绝",
    );
    expect(
      openproviderBillingErrorMessage(new ApiError("PROVIDER_ERROR", "Temporarily unavailable")),
    ).toBe("Temporarily unavailable");
    expect(openproviderBillingErrorMessage(new Error("boom"))).toBe("boom");
    expect(openproviderBillingErrorMessage(null)).toBe("账单查询失败，请稍后重试。");
  });

  it("assigns distinct keys to duplicate OpenProvider records", () => {
    const record = { id: 1, creationDate: "2026-12-11 10:09:37", method: "bank" };
    const rows = openproviderRecordKeys([record, { ...record }, { ...record, id: 2 }]);
    expect(rows.map((row) => row.item.id)).toEqual([1, 1, 2]);
    expect(new Set(rows.map((row) => row.key)).size).toBe(3);
  });

  it("keeps all OpenProvider column minimums wide enough for header labels and resizer safe zone", () => {
    for (const columns of [
      OPENPROVIDER_TRANSACTION_COLUMNS,
      OPENPROVIDER_PAYMENT_COLUMNS,
      OPENPROVIDER_INVOICE_COLUMNS,
    ]) {
      for (const column of columns) {
        expect(column.min).toBeGreaterThanOrEqual(headerFitWidth(column.label));
        expect(column.width).toBeGreaterThanOrEqual(column.min);
        expect(column.max).toBeGreaterThanOrEqual(column.width);
      }
    }
  });
});
