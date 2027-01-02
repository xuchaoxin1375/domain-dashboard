import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { DisplayPanel } from "../src/components/DisplayPanel.js";
import { ColumnResizer } from "../src/components/table/ColumnResizer.js";
import type { BaseColumnConfig, TablePrefsController } from "../src/lib/table-prefs.js";

type TestColumn = BaseColumnConfig<"domain" | "email" | "notes">;
type TestOptional = "email" | "notes";

const columns: TestColumn[] = [
  { key: "domain", label: "域名", width: 200, min: 160, max: 360, required: true },
  { key: "email", label: "注册邮箱", width: 220, min: 184, max: 320 },
  { key: "notes", label: "备注", width: 160, min: 120, max: 260 },
];

function makePrefs(hiddenNotes = true): TablePrefsController<TestColumn, TestOptional> {
  const visibility: Record<TestOptional, boolean> = { email: true, notes: !hiddenNotes };
  return {
    prefs: {
      columns: visibility,
      columnOrder: ["domain", "email", "notes"],
      widths: { domain: 200, email: 220, notes: 160 },
    },
    defaults: {
      columns: { email: true, notes: true },
      columnOrder: ["domain", "email", "notes"],
      widths: { domain: 200, email: 220, notes: 160 },
    },
    visibleColumns: columns.filter(
      (column) => column.required || visibility[column.key as TestOptional],
    ),
    setWidth: vi.fn(),
    setVisible: vi.fn(),
    moveColumn: vi.fn(),
    moveColumnTo: vi.fn(),
    resetColumns: vi.fn(),
    resetWidths: vi.fn(),
    resetOrder: vi.fn(),
    reset: vi.fn(),
  };
}

describe("DisplayPanel column fit controls", () => {
  it("renders per-column and all-column fit entries with hidden-column notes", () => {
    const html = renderToStaticMarkup(
      createElement(DisplayPanel, {
        prefs: makePrefs(),
        columns,
        optionalColumns: ["email", "notes"] as const,
        fit: { fitColumn: vi.fn(), fitVisible: vi.fn() },
        anchorRef: { current: null },
        onClose: vi.fn(),
      }),
    );
    expect(html).toContain("全部自适应");
    expect(html).toContain("data-display-fit-all");
    expect(html).toContain('data-display-fit-column="domain"');
    expect(html).toContain('data-display-fit-column="email"');
    expect(html).toContain('data-display-fit-column="notes"');
    expect(html).toContain("最适合域名列宽");
    expect(html).toContain("最适合备注列宽（隐藏列不可用）");
    expect(html).toContain("已隐藏");
    expect(html).toContain("隐藏列不参与自适应，重新显示后可单独设置。");
    expect(html).toContain('title="当前列宽 200px"');
    expect(html).toContain("范围 160–360 px");
    expect((html.match(/disabled=""/g) ?? []).length).toBe(4);
  });

  it("shows a visible reason and disables every fit entry when unavailable", () => {
    const html = renderToStaticMarkup(
      createElement(DisplayPanel, {
        prefs: makePrefs(false),
        columns,
        optionalColumns: ["email", "notes"] as const,
        fit: { fitColumn: vi.fn(), fitVisible: vi.fn() },
        fitUnavailableReason: "当前为卡片视图，切换到表格视图后可用",
        anchorRef: { current: null },
        onClose: vi.fn(),
      }),
    );
    expect(html).toContain("当前为卡片视图，切换到表格视图后可用");
    expect(html).toContain('role="note"');
    expect(html).toContain("全部自适应");
    expect((html.match(/disabled=""/g) ?? []).length).toBe(9);
  });

  it("explains the unsupported fallback when no fit controller is provided", () => {
    const html = renderToStaticMarkup(
      createElement(DisplayPanel, {
        prefs: makePrefs(false),
        columns,
        optionalColumns: ["email", "notes"] as const,
        anchorRef: { current: null },
        onClose: vi.fn(),
      }),
    );
    expect(html).toContain("当前表格不支持自适应列宽");
    expect((html.match(/disabled=""/g) ?? []).length).toBe(9);
  });
});

describe("ColumnResizer double-click contract", () => {
  it("advertises auto-fit when onAutoFit is provided and keeps restore fallback otherwise", () => {
    const auto = renderToStaticMarkup(
      createElement(ColumnResizer, {
        label: "域名",
        width: 200,
        min: 160,
        max: 360,
        defaultWidth: 200,
        onChange: vi.fn(),
        onAutoFit: vi.fn(),
      }),
    );
    expect(auto).toContain("双击按当前页内容自适应");
    expect(auto).toContain("Enter 恢复默认");

    const fallback = renderToStaticMarkup(
      createElement(ColumnResizer, {
        label: "域名",
        width: 200,
        min: 160,
        max: 360,
        defaultWidth: 200,
        onChange: vi.fn(),
      }),
    );
    expect(fallback).toContain("双击恢复默认");
    expect(fallback).not.toContain("双击按当前页内容自适应");
  });
});
