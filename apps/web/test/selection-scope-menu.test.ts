import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  SelectionScopeMenu,
  SelectionScopeTrigger,
} from "../src/components/table/SelectionScopeMenu.js";

describe("SelectionScope components", () => {
  it("renders a toolbar trigger with menu semantics and controlled state", () => {
    const html = renderToStaticMarkup(
      createElement(SelectionScopeTrigger, {
        open: true,
        controlsId: "scope-menu",
        onClick: vi.fn(),
        className: "btn btn-secondary btn-sm toolbar-inline-action",
      }),
    );
    expect(html).toContain(
      'class="btn btn-secondary btn-sm toolbar-inline-action selection-scope-trigger"',
    );
    expect(html).toContain('aria-label="选择范围"');
    expect(html).toContain('aria-haspopup="menu"');
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('aria-controls="scope-menu"');
    expect(html).toContain("选择范围");
  });

  it("omits aria-controls when collapsed and renders no panel when closed", () => {
    const trigger = renderToStaticMarkup(
      createElement(SelectionScopeTrigger, {
        open: false,
        controlsId: "scope-menu",
        onClick: vi.fn(),
      }),
    );
    expect(trigger).toContain('aria-expanded="false"');
    expect(trigger).not.toContain("aria-controls");

    const menu = renderToStaticMarkup(
      createElement(SelectionScopeMenu, {
        id: "scope-menu",
        open: false,
        anchorRef: { current: null },
        onOpenChange: vi.fn(),
        selectedCount: 0,
        filteredCount: 0,
        selectedInFilter: 0,
        selectedOutside: 0,
        allFilteredSelected: false,
        pageCount: 0,
        selectedOnPage: 0,
        onToggleFiltered: vi.fn(),
        onInvertPage: vi.fn(),
        onInvertFiltered: vi.fn(),
        onSelectOnlyFiltered: vi.fn(),
      }),
    );
    expect(menu).toBe("");
  });
});
