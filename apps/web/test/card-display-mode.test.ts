import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CardDisplayModeToggle } from "../src/components/table/CardDisplayModeToggle.js";
import { DomainCardListOptions } from "../src/components/table/DomainCardListOptions.js";
import {
  DOMAINS_CARD_DISPLAY_MODE_STORAGE_KEY,
  readStoredCardDisplayMode,
  resolveCardDisplayMode,
  writeStoredCardDisplayMode,
} from "../src/lib/card-display-mode.js";

function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
}

describe("resolveCardDisplayMode", () => {
  it("defaults to compact for missing and invalid values", () => {
    expect(resolveCardDisplayMode(null)).toBe("compact");
    expect(resolveCardDisplayMode(undefined)).toBe("compact");
    expect(resolveCardDisplayMode("")).toBe("compact");
    expect(resolveCardDisplayMode("expanded")).toBe("compact");
    expect(resolveCardDisplayMode(42)).toBe("compact");
  });

  it("accepts explicit compact and detailed values", () => {
    expect(resolveCardDisplayMode("compact")).toBe("compact");
    expect(resolveCardDisplayMode("detailed")).toBe("detailed");
  });
});

describe("card display mode storage helpers", () => {
  it("reads stored values and falls back to compact for missing or invalid storage", () => {
    expect(readStoredCardDisplayMode("k", memoryStorage({ k: "detailed" }))).toBe("detailed");
    expect(readStoredCardDisplayMode("k", memoryStorage({ k: "compact" }))).toBe("compact");
    expect(readStoredCardDisplayMode("k", memoryStorage({ k: "unknown" }))).toBe("compact");
    expect(readStoredCardDisplayMode("k", memoryStorage())).toBe("compact");
    expect(readStoredCardDisplayMode("k", null)).toBe("compact");
  });

  it("writes the explicit preference and reports storage failures without throwing", () => {
    const storage = memoryStorage();
    expect(
      writeStoredCardDisplayMode(DOMAINS_CARD_DISPLAY_MODE_STORAGE_KEY, "detailed", storage),
    ).toBe(true);
    expect(storage.values.get(DOMAINS_CARD_DISPLAY_MODE_STORAGE_KEY)).toBe("detailed");

    const throwing = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readStoredCardDisplayMode("k", throwing)).toBe("compact");
    expect(writeStoredCardDisplayMode("k", "detailed", throwing)).toBe(false);
    expect(writeStoredCardDisplayMode("k", "detailed", null)).toBe(false);
  });
});

describe("DomainCardListOptions", () => {
  it("renders sort and card display controls inside toolbar sheet sections", () => {
    const html = renderToStaticMarkup(
      createElement(DomainCardListOptions, {
        sort: "name",
        order: "asc",
        onSortChange: () => undefined,
        cardDisplayMode: "compact",
        onCardDisplayModeChange: () => undefined,
      }),
    );
    expect(html.match(/class="toolbar-sheet-section"/g)).toHaveLength(2);
    expect(html).toContain("排序");
    expect(html).toContain('aria-label="排序"');
    expect(html).toContain("域名 A→Z");
    expect(html).toContain("卡片显示");
    expect(html).toContain('aria-label="卡片显示模式"');
    expect(html).toContain("toolbar-sheet-view-switch");
    expect(html).toContain("更多字段与操作");
  });
});

describe("CardDisplayModeToggle", () => {
  it("renders an accessible two-state group with the active mode pressed", () => {
    const html = renderToStaticMarkup(
      createElement(CardDisplayModeToggle, { value: "compact", onChange: () => undefined }),
    );
    expect(html).toContain("<fieldset");
    expect(html).toContain('class="view-switch card-display-switch"');
    expect(html).toContain('aria-label="卡片显示模式"');
    expect(html).toContain("简洁");
    expect(html).toContain("详细");
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html.match(/aria-pressed="false"/g)).toHaveLength(1);
    expect(html).toContain("不受显示选项列显隐影响");
  });

  it("calls onChange with the clicked display mode", () => {
    const onChange = vi.fn();
    const tree = CardDisplayModeToggle({ value: "compact", onChange }) as ReactElement<{
      children: unknown;
    }>;
    const children = (
      Array.isArray(tree.props.children) ? tree.props.children : [tree.props.children]
    ).flat(Infinity) as ReactElement<{ onClick?: () => void }>[];
    const buttons = children.filter((child) => typeof child.props.onClick === "function");
    expect(buttons).toHaveLength(2);
    buttons[1]?.props.onClick?.();
    expect(onChange).toHaveBeenCalledWith("detailed");
    buttons[0]?.props.onClick?.();
    expect(onChange).toHaveBeenLastCalledWith("compact");
  });
});
