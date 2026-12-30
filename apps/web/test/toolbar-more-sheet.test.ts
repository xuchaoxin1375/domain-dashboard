import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  TOOLBAR_MORE_HOVER_CLOSE_DELAY_MS,
  TOOLBAR_MORE_HOVER_OPEN_DELAY_MS,
  TOOLBAR_MORE_PANEL_WIDTH,
  ToolbarInlineAction,
  ToolbarMoreSheet,
} from "../src/components/table/ToolbarMoreSheet.js";
import { ViewModeToggle } from "../src/components/table/ViewModeToggle.js";

describe("ToolbarMoreSheet", () => {
  it("renders a collapsed dialog trigger with its overflow label and badge", () => {
    const html = renderToStaticMarkup(
      createElement(ToolbarMoreSheet, {
        open: false,
        onOpenChange: vi.fn(),
        label: "更多操作，2 项筛选已生效",
        triggerBadge: 2,
        items: [
          { id: "display-options", label: "显示选项", onSelect: vi.fn() },
          { id: "paste-domains", label: "按清单勾选", onSelect: vi.fn() },
        ],
      }),
    );
    expect(html).toContain('class="toolbar-more"');
    expect(html).toContain('aria-label="更多操作，2 项筛选已生效"');
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain("更多");
    expect(html).toContain("filter-trigger-count");
    expect(html).not.toContain("<dialog");
    expect(html).not.toContain("显示选项");
  });

  it("renders an open native dialog sheet on narrow viewports with summary, controls and action rows", () => {
    const html = renderToStaticMarkup(
      createElement(
        ToolbarMoreSheet,
        {
          open: true,
          narrow: true,
          onOpenChange: vi.fn(),
          title: "更多操作",
          summary: "共 12 个域名",
          items: [
            {
              id: "condition-filter",
              label: "条件筛选",
              icon: "filter",
              description: "按字段、操作符和值组合筛选域名",
              badge: 2,
              ariaLabel: "条件筛选，2 条条件已生效",
              onSelect: vi.fn(),
            },
            {
              id: "display-options",
              label: "显示选项",
              icon: "columns",
              description: "列显隐、列顺序与列宽",
              onSelect: vi.fn(),
            },
          ],
        },
        createElement(ViewModeToggle, {
          value: "card",
          onChange: vi.fn(),
          className: "toolbar-sheet-view-switch",
        }),
      ),
    );
    expect(html).toContain('class="filter-sheet toolbar-sheet"');
    expect(html).toContain('data-state="open"');
    expect(html).not.toContain("toolbar-more-panel");
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain("关闭更多操作");
    expect(html).toContain("共 12 个域名");
    expect(html).toContain("列表视图");
    expect(html).toContain("toolbar-sheet-view-switch");
    expect(html).toContain("条件筛选");
    expect(html).toContain("按字段、操作符和值组合筛选域名");
    expect(html).toContain('aria-label="条件筛选，2 条条件已生效"');
    expect(html).toContain("显示选项");
    expect(html).toContain("列显隐、列顺序与列宽");
  });

  it("renders an anchored popover on desktop with the same content template and no modal dialog", () => {
    const html = renderToStaticMarkup(
      createElement(
        ToolbarMoreSheet,
        {
          open: true,
          triggerRef: { current: null },
          onOpenChange: vi.fn(),
          title: "更多操作",
          summary: "共 2,082 个域名",
          items: [
            {
              id: "paste-domains",
              label: "按清单勾选",
              icon: "check",
              description: "粘贴或导入域名清单，批量勾选",
              onSelect: vi.fn(),
            },
            {
              id: "select-filtered",
              label: "全选当前筛选结果（2082）",
              icon: "square",
              description: "对当前筛选结果跨页生效，保留筛选外已选",
              badge: 3,
              onSelect: vi.fn(),
            },
          ],
        },
        createElement(ViewModeToggle, {
          value: "card",
          onChange: vi.fn(),
          className: "toolbar-sheet-view-switch",
        }),
      ),
    );
    expect(html).toContain('class="popover-panel glass-panel toolbar-more-panel"');
    expect(html).toContain('role="dialog"');
    expect(html).toContain('tabindex="-1"');
    expect(html).toContain('class="popover-arrow glass-panel-arrow"');
    expect(html).toContain("aria-labelledby=");
    expect(html).toContain("<h2 id=");
    expect(html).toContain("更多操作");
    expect(html).toContain("关闭更多操作");
    expect(html).toContain("共 2,082 个域名");
    expect(html).toContain("列表视图");
    expect(html).toContain("toolbar-sheet-view-switch");
    expect(html).toContain("按清单勾选");
    expect(html).toContain("粘贴或导入域名清单，批量勾选");
    expect(html).toContain("全选当前筛选结果（2082）");
    expect(html).toContain("对当前筛选结果跨页生效，保留筛选外已选");
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain("aria-controls=");
    expect(html).not.toContain("<dialog");
    expect(html).not.toContain('class="filter-sheet toolbar-sheet"');
  });

  it("keeps the desktop popover hover timings and width contract explicit", () => {
    expect(TOOLBAR_MORE_HOVER_OPEN_DELAY_MS).toBe(120);
    expect(TOOLBAR_MORE_HOVER_CLOSE_DELAY_MS).toBe(200);
    expect(TOOLBAR_MORE_PANEL_WIDTH).toBe(360);
  });

  it("renders nothing when there are no actions, no sections and no open sheet", () => {
    const html = renderToStaticMarkup(
      createElement(ToolbarMoreSheet, {
        open: false,
        onOpenChange: vi.fn(),
        items: [],
      }),
    );
    expect(html).toBe("");
  });

  it("can hide the trigger while keeping an open narrow sheet mounted for its exit transition", () => {
    const html = renderToStaticMarkup(
      createElement(ToolbarMoreSheet, {
        open: true,
        narrow: true,
        showTrigger: false,
        onOpenChange: vi.fn(),
        items: [],
      }),
    );
    expect(html).toContain('class="filter-sheet toolbar-sheet"');
    expect(html).not.toContain("toolbar-more-trigger");
    expect(html).not.toContain('class="toolbar-more"');
  });

  it("renders a promoted single action inline with shared button attributes", () => {
    const html = renderToStaticMarkup(
      createElement(ToolbarInlineAction, {
        item: {
          id: "select-filtered",
          label: "全选当前筛选（12）",
          icon: "square",
          description: "对当前筛选结果跨页生效",
          badge: 2,
          ariaLabel: "全选当前筛选，12 个账号",
          onSelect: vi.fn(),
        },
      }),
    );
    expect(html).toContain('class="btn btn-secondary btn-sm toolbar-inline-action"');
    expect(html).toContain('aria-label="全选当前筛选，12 个账号"');
    expect(html).toContain('title="全选当前筛选（12）：对当前筛选结果跨页生效"');
    expect(html).toContain("全选当前筛选（12）");
    expect(html).toContain("filter-trigger-count");
  });

  it("supports a custom trigger label and class name", () => {
    const html = renderToStaticMarkup(
      createElement(ToolbarMoreSheet, {
        open: false,
        onOpenChange: vi.fn(),
        triggerLabel: "操作",
        label: "更多域名列表操作",
        className: "domains-more",
        items: [{ id: "display-options", label: "显示选项", onSelect: vi.fn() }],
      }),
    );
    expect(html).toContain('class="toolbar-more domains-more"');
    expect(html).toContain('aria-label="更多域名列表操作"');
    expect(html).toContain('title="更多域名列表操作"');
    expect(html).toContain("操作");
  });
});
