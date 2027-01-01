import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  BulkActionBar,
  BulkActionMenu,
  BulkActionMenuTrigger,
  BulkActionTrigger,
  buildBulkMenuActions,
} from "../src/components/table/BulkActionBar.js";

describe("BulkActionBar", () => {
  it("renders a narrow compact bar with only summary, action trigger and no desktop actions", () => {
    const html = renderToStaticMarkup(
      createElement(BulkActionBar, {
        ariaLabel: "账号批量操作",
        countText: "已选 2 个账号",
        subParts: ["当前筛选内 1 个", "筛选外 1 个"],
        narrow: true,
        desktopActions: createElement("button", { type: "button" }, "桌面动作"),
        actions: [
          { id: "clear", label: "清除选择", icon: "x", onSelect: vi.fn() },
          { id: "refresh", label: "刷新所选（2）", icon: "refresh", onSelect: vi.fn() },
        ],
      }),
    );
    expect(html).toContain('class="bulk-bar glass-dock"');
    expect(html).toContain('role="toolbar"');
    expect(html).toContain('aria-label="账号批量操作"');
    expect(html).toContain('class="bulk-summary"');
    expect(html).toContain("已选 2 个账号");
    expect(html).toContain("当前筛选内 1 个 · 筛选外 1 个");
    expect(html).toContain("bulk-menu-trigger");
    expect(html).toContain('aria-haspopup="menu"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain("操作");
    expect(html).not.toContain("bulk-actions");
    expect(html).not.toContain("桌面动作");
    expect(html).not.toContain('role="menu"');
    expect(html).not.toContain("<dialog");
  });

  it("keeps the existing desktop action slot and omits the mobile trigger", () => {
    const html = renderToStaticMarkup(
      createElement(BulkActionBar, {
        ariaLabel: "注册局查询结果批量操作",
        countText: "已选 1 条",
        subParts: ["当前筛选内 1 条 · 筛选外 0 条"],
        srText: "已选 1 条 · 当前筛选内 1 条 · 筛选外 0 条",
        narrow: false,
        desktopActions: createElement("button", { type: "button" }, "导出所选 CSV（1）"),
        actions: [{ id: "export", label: "导出所选 CSV（1）", onSelect: vi.fn() }],
      }),
    );
    expect(html).toContain('class="bulk-actions"');
    expect(html).toContain("导出所选 CSV（1）");
    expect(html).toContain('class="sr-only"');
    expect(html).toContain('role="status"');
    expect(html).not.toContain("bulk-menu-trigger");
    expect(html).not.toContain('role="menu"');
  });

  it("renders trigger open state with menu semantics and controls id", () => {
    const html = renderToStaticMarkup(
      createElement(BulkActionMenuTrigger, {
        open: true,
        controlsId: "bulk-menu",
        label: "批量操作",
        onClick: vi.fn(),
      }),
    );
    expect(html).toContain('class="btn btn-secondary bulk-menu-trigger"');
    expect(html).toContain('aria-haspopup="menu"');
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('aria-controls="bulk-menu"');
    expect(html).toContain("操作");
  });

  it("renders no menu panel while closed", () => {
    const html = renderToStaticMarkup(
      createElement(BulkActionMenu, {
        id: "bulk-menu",
        open: false,
        anchorRef: { current: null },
        onOpenChange: vi.fn(),
        label: "批量操作",
        summaryText: "已选 2 个域名",
        actions: [{ id: "clear", label: "清除选择", onSelect: vi.fn() }],
      }),
    );
    expect(html).toBe("");
  });

  it("renders an anchored action menu with summary, descriptions and disabled reasons", () => {
    const html = renderToStaticMarkup(
      createElement(BulkActionMenu, {
        id: "bulk-menu",
        open: true,
        anchorRef: { current: null },
        onOpenChange: vi.fn(),
        label: "批量操作",
        summaryText: "已选 2 个域名 · 当前筛选内 1 个 · 筛选外 1 个",
        actions: [
          {
            id: "whois",
            label: "注册局查询（2）",
            icon: "search",
            disabled: true,
            disabledReason: "一次最多查询 500 个域名，请缩小选择范围",
            onSelect: vi.fn(),
          },
          {
            id: "nameserver",
            label: "变更名称服务器",
            icon: "network",
            description: "已选超过 500 个域名，可打开弹窗查看阻断原因",
            onSelect: vi.fn(),
          },
          {
            id: "export-xlsx",
            label: "导出已选 XLSX",
            icon: "fileDown",
            description: "Excel 工作簿（默认）",
            onSelect: vi.fn(),
          },
        ],
      }),
    );
    expect(html).toContain(
      'class="popover-panel glass-panel selection-scope-panel bulk-action-menu"',
    );
    expect(html).toContain('role="menu"');
    expect(html).toContain('aria-label="批量操作"');
    expect(html).toContain("已选 2 个域名 · 当前筛选内 1 个 · 筛选外 1 个");
    expect(html).toContain('role="menuitem"');
    expect(html).toContain("注册局查询（2）");
    expect(html).toContain("一次最多查询 500 个域名，请缩小选择范围");
    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain("变更名称服务器");
    expect(html).toContain("已选超过 500 个域名，可打开弹窗查看阻断原因");
    expect(html).toContain("导出已选 XLSX");
    expect(html).toContain("Excel 工作簿（默认）");
    expect(html).not.toContain("<dialog");
    expect(html).not.toContain("filter-sheet");
  });
});

describe("BulkActionTrigger", () => {
  it("renders a native button with fixed accessible name and expanded semantics", () => {
    const collapsed = renderToStaticMarkup(
      createElement(BulkActionTrigger, {
        controlsId: "bulk-dock",
        expanded: false,
        onClick: vi.fn(),
      }),
    );
    expect(collapsed).toContain('type="button"');
    expect(collapsed).toContain("bulk-action-trigger");
    expect(collapsed).toContain('aria-label="批量操作"');
    expect(collapsed).toContain('aria-expanded="false"');
    expect(collapsed).not.toContain("aria-controls");
    expect(collapsed).toContain("进入批量操作并查看可用的批量动作");
    expect(collapsed).toContain("批量操作");

    const expanded = renderToStaticMarkup(
      createElement(BulkActionTrigger, {
        controlsId: "bulk-dock",
        expanded: true,
        onClick: vi.fn(),
      }),
    );
    expect(expanded).toContain('aria-expanded="true"');
    expect(expanded).toContain('aria-controls="bulk-dock"');
  });
});

describe("BulkActionBar guide mode", () => {
  it("renders guide summary, scope trigger, disabled actions and collapse on desktop", () => {
    const html = renderToStaticMarkup(
      createElement(BulkActionBar, {
        id: "bulk-dock",
        ariaLabel: "批量操作",
        countText: "已选 0 个域名",
        subParts: ["当前筛选内 0 个"],
        narrow: false,
        guideMode: true,
        guideSubText: "勾选行，或使用“选择范围”选择要操作的域名",
        actions: [],
        guideActions: [
          {
            id: "whois",
            label: "注册局查询（0）",
            disabled: true,
            disabledReason: "请先选择域名",
            onSelect: vi.fn(),
          },
        ],
        guideDesktopActions: createElement(
          "button",
          { type: "button", disabled: true, title: "请先选择域名" },
          "注册局查询（0）",
        ),
        desktopActions: createElement("button", { type: "button" }, "正常动作"),
        selectionScope: createElement("button", { type: "button" }, "选择范围"),
        onOpenSelectionScope: vi.fn(),
        onCollapse: vi.fn(),
      }),
    );
    expect(html).toContain('id="bulk-dock"');
    expect(html).toContain('tabindex="-1"');
    expect(html).toContain('data-guide="true"');
    expect(html).toContain('role="toolbar"');
    expect(html).toContain("已选 0 个域名");
    expect(html).toContain("勾选行，或使用“选择范围”选择要操作的域名");
    expect(html).toContain("bulk-scope");
    expect(html).toContain("选择范围");
    expect(html).toContain("注册局查询（0）");
    expect(html).toContain('aria-label="收起批量操作浮条"');
    expect(html).toContain("收起");
    expect(html).not.toContain("正常动作");
    expect(html.indexOf("bulk-scope")).toBeLessThan(html.indexOf("bulk-actions"));
  });

  it("renders compact narrow guide with collapse control and no desktop actions", () => {
    const html = renderToStaticMarkup(
      createElement(BulkActionBar, {
        id: "bulk-dock",
        ariaLabel: "账号批量操作",
        countText: "已选 0 个账号",
        narrow: true,
        guideMode: true,
        guideSubText: "勾选卡片，或使用“选择范围”选择要操作的账号",
        actions: [],
        guideActions: [
          {
            id: "refresh",
            label: "刷新所选（0）",
            disabled: true,
            disabledReason: "请先选择账号",
            onSelect: vi.fn(),
          },
        ],
        desktopActions: createElement("button", { type: "button" }, "桌面动作"),
        onOpenSelectionScope: vi.fn(),
        onCollapse: vi.fn(),
      }),
    );
    expect(html).toContain("bulk-menu-trigger");
    expect(html).toContain("bulk-collapse-trigger");
    expect(html).toContain('aria-label="收起批量操作浮条"');
    expect(html).toContain("已选 0 个账号");
    expect(html).not.toContain("bulk-actions");
    expect(html).not.toContain("bulk-scope");
    expect(html).not.toContain("桌面动作");
  });
});

describe("buildBulkMenuActions", () => {
  it("prepends the enabled selection-scope item and keeps action order", () => {
    const anchor = {} as HTMLButtonElement;
    const onOpen = vi.fn();
    const actions = [
      { id: "delete", label: "删除所选（0）", disabled: true, onSelect: vi.fn() },
      { id: "export", label: "导出所选 CSV（0）", disabled: true, onSelect: vi.fn() },
    ];
    const menu = buildBulkMenuActions(actions, onOpen, () => anchor);
    expect(menu.map((item) => item.id)).toEqual(["selection-scope", "delete", "export"]);
    expect(menu[0]?.label).toBe("选择范围…");
    expect(menu[0]?.description).toContain("全选或反选当前筛选结果");
    menu[0]?.onSelect();
    expect(onOpen).toHaveBeenCalledWith(anchor);
  });

  it("returns actions unchanged without a selection-scope handler", () => {
    const actions = [{ id: "export", label: "导出", onSelect: vi.fn() }];
    expect(buildBulkMenuActions(actions, undefined, () => null)).toBe(actions);
  });
});
