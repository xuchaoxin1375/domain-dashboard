import type { AccountPasteRowResult } from "@domain-dashboard/shared";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AccountPastePreviewTable } from "../src/components/AccountPasteView.js";
import { countMissingCredentialRows } from "../src/lib/account-paste.js";

const rows: AccountPasteRowResult[] = [
  {
    row: 1,
    provider: "spaceship",
    account: "alice",
    label: "Alice",
    action: "update",
    existingAccountId: "live-1",
    targetFile: "spaceship.csv",
    backupFile: "spaceship.csv.2026-12-31.bak",
    message: null,
  },
  {
    row: 2,
    provider: "namesilo",
    account: "bob",
    label: "Bob",
    action: "deduped",
    existingAccountId: null,
    targetFile: "namesilo.csv",
    backupFile: null,
    message: "与第 3 行重复，已由较新的第 3 行替代。",
  },
  {
    row: 3,
    provider: null,
    account: "broken",
    label: "Broken",
    action: "invalid",
    existingAccountId: null,
    targetFile: null,
    backupFile: null,
    message: "provider 列值不是受支持的注册商。",
  },
];

describe("AccountPastePreviewTable", () => {
  it("reuses shared table classes, sticky selection column and disabled non-applicable rows", () => {
    const html = renderToStaticMarkup(
      createElement(AccountPastePreviewTable, {
        rows,
        selected: new Set([1]),
        busy: false,
        allVisibleSelected: false,
        someVisibleSelected: true,
        onToggleVisible: vi.fn(),
        onToggleRow: vi.fn(),
      }),
    );
    expect(html).toContain('class="table-card import-table-card"');
    expect(html).toContain('class="table-scroll import-table-wrap"');
    expect(html).toContain('class="data-table"');
    expect(html).toContain('class="col-check"');
    expect(html).toContain("col-filler");
    expect(html).toContain("选择当前筛选内可应用行");
    expect(html).toContain("选择第 1 行 Alice");
    expect(html).toContain("第 2 行不可应用：与第 3 行重复，已由较新的第 3 行替代。");
    expect(html).toContain("第 3 行不可应用：provider 列值不是受支持的注册商。");
    expect(html).toContain("更新");
    expect(html).toContain("已去重");
    expect(html).toContain("已跳过");
    expect(html).toContain("spaceship.csv");
    expect(html).toContain("provider-badge provider-spaceship");
    expect(html).toContain('class="import-cell-text"');
    expect(html).not.toContain("col-actions");
  });

  it("counts only forced missing-credential create rows for pending-credential notices", () => {
    const forcedRows: AccountPasteRowResult[] = [
      {
        row: 1,
        provider: "namesilo",
        account: "forced",
        label: "Forced",
        action: "create",
        existingAccountId: null,
        targetFile: "namesilo.csv",
        backupFile: null,
        message: "缺少 api_key；已允许强制保存：仅写入配置 CSV 并创建未配置凭据的本地账号。",
        missingCredentials: true,
      },
      {
        row: 2,
        provider: "namesilo",
        account: "normal",
        label: "Normal",
        action: "create",
        existingAccountId: null,
        targetFile: "namesilo.csv",
        backupFile: null,
        message: null,
        missingCredentials: false,
      },
      {
        row: 3,
        provider: "namesilo",
        account: "skipped",
        label: "Skipped",
        action: "invalid",
        existingAccountId: null,
        targetFile: null,
        backupFile: null,
        message: "缺少 api_key。",
      },
    ];
    expect(countMissingCredentialRows(forcedRows)).toBe(1);
    expect(countMissingCredentialRows(forcedRows.slice(1))).toBe(0);

    const html = renderToStaticMarkup(
      createElement(AccountPastePreviewTable, {
        rows: forcedRows.slice(0, 1),
        selected: new Set([1]),
        busy: false,
        allVisibleSelected: true,
        someVisibleSelected: true,
        onToggleVisible: vi.fn(),
        onToggleRow: vi.fn(),
      }),
    );
    expect(html).toContain("选择第 1 行 Forced");
    expect(html).toContain("缺少 api_key；已允许强制保存");
    expect(html).toContain("新建");
  });
});
