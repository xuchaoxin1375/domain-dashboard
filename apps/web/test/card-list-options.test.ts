import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CardListOptions } from "../src/components/table/CardListOptions.js";
import { buildAccountCardSortOptions } from "../src/lib/account-card-fields.js";
import { ACCOUNT_TABLE_COLUMNS } from "../src/lib/table-prefs.js";

describe("CardListOptions", () => {
  it("renders generic sort and card display sections for any entity", () => {
    const options = buildAccountCardSortOptions(ACCOUNT_TABLE_COLUMNS);
    const html = renderToStaticMarkup(
      createElement(CardListOptions, {
        sortValue: "provider:asc",
        sortOptions: options,
        onSortChange: vi.fn(),
        cardDisplayMode: "compact",
        onCardDisplayModeChange: vi.fn(),
      }),
    );
    expect(html.match(/class="toolbar-sheet-section"/g)).toHaveLength(2);
    expect(html).toContain("排序");
    expect(html).toContain('aria-label="排序"');
    expect(html).toContain("账号 A→Z");
    expect(html).toContain("连接状态（降序）");
    expect(html).toContain("卡片显示");
    expect(html).toContain('aria-label="卡片显示模式"');
    expect(html).toContain("toolbar-sheet-view-switch");
    expect(html).toContain('value="provider:asc"');
  });

  it("supports grouped options and custom labels", () => {
    const html = renderToStaticMarkup(
      createElement(CardListOptions, {
        sortValue: "name:asc",
        sortOptions: [
          { value: "name:asc", label: "名称升序", group: "常用" },
          { value: "createdAt:desc", label: "最新创建", group: "时间" },
        ],
        onSortChange: vi.fn(),
        cardDisplayMode: "detailed",
        onCardDisplayModeChange: vi.fn(),
        sortLabel: "排序方式",
        displayLabel: "密度",
      }),
    );
    expect(html).toContain('aria-label="排序方式"');
    expect(html).toContain('<optgroup label="常用">');
    expect(html).toContain('<optgroup label="时间">');
    expect(html).toContain("密度");
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
  });
});
