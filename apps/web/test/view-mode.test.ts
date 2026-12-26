import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ViewModeToggle } from "../src/components/table/ViewModeToggle.js";
import {
  DOMAINS_VIEW_MODE_STORAGE_KEY,
  readStoredListViewMode,
  resolveListViewMode,
  type ViewModeStorage,
  writeStoredListViewMode,
} from "../src/lib/view-mode.js";

function memoryStorage(initial: Record<string, string> = {}): ViewModeStorage & {
  values: Map<string, string>;
} {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
}

describe("resolveListViewMode", () => {
  it("uses breakpoint defaults when no explicit preference exists", () => {
    expect(resolveListViewMode(null, true)).toBe("card");
    expect(resolveListViewMode(null, false)).toBe("table");
    expect(resolveListViewMode(undefined, true)).toBe("card");
  });

  it("lets a valid explicit preference override the breakpoint in both directions", () => {
    expect(resolveListViewMode("table", true)).toBe("table");
    expect(resolveListViewMode("card", false)).toBe("card");
  });

  it("ignores invalid stored values and falls back to the breakpoint", () => {
    expect(resolveListViewMode("grid", true)).toBe("card");
    expect(resolveListViewMode("", false)).toBe("table");
    expect(resolveListViewMode(42, false)).toBe("table");
  });
});

describe("view mode storage helpers", () => {
  it("reads valid values and ignores missing or invalid values", () => {
    expect(readStoredListViewMode("k", memoryStorage({ k: "card" }))).toBe("card");
    expect(readStoredListViewMode("k", memoryStorage({ k: "table" }))).toBe("table");
    expect(readStoredListViewMode("k", memoryStorage({ k: "list" }))).toBeNull();
    expect(readStoredListViewMode("k", memoryStorage())).toBeNull();
    expect(readStoredListViewMode("k", null)).toBeNull();
  });

  it("writes the explicit preference and reports storage failures without throwing", () => {
    const storage = memoryStorage();
    expect(writeStoredListViewMode(DOMAINS_VIEW_MODE_STORAGE_KEY, "card", storage)).toBe(true);
    expect(storage.values.get(DOMAINS_VIEW_MODE_STORAGE_KEY)).toBe("card");

    const throwing: ViewModeStorage = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readStoredListViewMode("k", throwing)).toBeNull();
    expect(writeStoredListViewMode("k", "table", throwing)).toBe(false);
    expect(writeStoredListViewMode("k", "table", null)).toBe(false);
  });
});

describe("ViewModeToggle", () => {
  it("renders an accessible two-state group with the active view pressed", () => {
    const html = renderToStaticMarkup(
      createElement(ViewModeToggle, { value: "table", onChange: () => undefined }),
    );
    expect(html).toContain("<fieldset");
    expect(html).toContain('class="view-switch"');
    expect(html).toContain('aria-label="列表视图"');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain("表格视图");
    expect(html).toContain("卡片视图");
    expect(html).toContain('title="');
  });

  it("calls onChange with the clicked view mode", () => {
    const onChange = vi.fn();
    const tree = ViewModeToggle({ value: "table", onChange }) as ReactElement<{
      children: unknown;
    }>;
    const children = (
      Array.isArray(tree.props.children) ? tree.props.children : [tree.props.children]
    ).flat(Infinity) as ReactElement<{ onClick?: () => void }>[];
    const buttons = children.filter((child) => typeof child.props.onClick === "function");
    expect(buttons).toHaveLength(2);
    buttons[1]?.props.onClick?.();
    expect(onChange).toHaveBeenCalledWith("card");
    buttons[0]?.props.onClick?.();
    expect(onChange).toHaveBeenLastCalledWith("table");
  });
});
