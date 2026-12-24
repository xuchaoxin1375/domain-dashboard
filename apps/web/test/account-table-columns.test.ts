import { ACCOUNT_SORTS } from "@domain-dashboard/shared";
import { describe, expect, it } from "vitest";
import { headerFitWidth } from "../src/lib/table-geometry.js";
import { ACCOUNT_OPTIONAL_COLUMNS, ACCOUNT_TABLE_COLUMNS } from "../src/lib/table-prefs.js";

describe("account table profile columns", () => {
  it("defines the default column order with four visible optional profile columns", () => {
    expect(ACCOUNT_TABLE_COLUMNS.map((column) => column.key)).toEqual([
      "account",
      "loginName",
      "email",
      "name",
      "externalId",
      "provider",
      "status",
      "domainCount",
      "lastSync",
      "skipSync",
    ]);
    expect(ACCOUNT_SORTS).toEqual(ACCOUNT_TABLE_COLUMNS.map((column) => column.key));
    expect(ACCOUNT_OPTIONAL_COLUMNS).toEqual([
      "loginName",
      "email",
      "name",
      "externalId",
      "domainCount",
      "lastSync",
      "skipSync",
    ]);
    expect(
      ACCOUNT_TABLE_COLUMNS.filter((column) => column.required).map((column) => column.key),
    ).toEqual(["account", "provider", "status"]);
  });

  it("keeps default and minimum widths within bounds and clear of header labels/resizers", () => {
    for (const column of ACCOUNT_TABLE_COLUMNS) {
      expect(column.width).toBeGreaterThanOrEqual(column.min);
      expect(column.min).toBeGreaterThanOrEqual(headerFitWidth(column.label));
      expect(column.max).toBeGreaterThanOrEqual(column.width);
    }
    const profileColumns = ACCOUNT_TABLE_COLUMNS.filter((column) =>
      ["loginName", "email", "name", "externalId"].includes(column.key),
    );
    expect(profileColumns).toEqual([
      { key: "loginName", label: "登录名", width: 160, min: 140, max: 260 },
      { key: "email", label: "注册邮箱", width: 220, min: 184, max: 320 },
      { key: "name", label: "账号名称", width: 152, min: 128, max: 260 },
      { key: "externalId", label: "外部 ID", width: 140, min: 120, max: 260 },
    ]);
    expect(
      ACCOUNT_TABLE_COLUMNS.filter((column) =>
        ["account", "provider", "status", "skipSync"].includes(column.key),
      ),
    ).toEqual([
      { key: "account", label: "账号", width: 200, min: 180, max: 360, required: true },
      { key: "provider", label: "注册商", width: 148, min: 140, max: 220, required: true },
      { key: "status", label: "连接状态", width: 156, min: 148, max: 200, required: true },
      { key: "skipSync", label: "跳过全量", width: 156, min: 148, max: 180 },
    ]);
    // 带 32px 列头漏斗的列需要额外容纳漏斗命中区与把手安全区。
    for (const column of ACCOUNT_TABLE_COLUMNS.filter((item) =>
      ["account", "provider", "status", "skipSync"].includes(item.key),
    )) {
      expect(column.min).toBeGreaterThanOrEqual(headerFitWidth(column.label) + 60);
    }
  });
});
