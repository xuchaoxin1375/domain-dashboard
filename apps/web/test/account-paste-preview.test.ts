import type { AccountPasteRowResult } from "@domain-dashboard/shared";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AccountPastePreviewTable } from "../src/components/AccountPasteView.js";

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
});
