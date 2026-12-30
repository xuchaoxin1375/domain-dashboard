import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ThemeMenu, ThemeMenuPanel } from "../src/components/ThemeMenu.js";
import {
  applyEffectiveTheme,
  normalizeThemePreference,
  readThemePreference,
  resolveEffectiveTheme,
  THEME_STORAGE_KEY,
  type ThemeStorage,
  writeThemePreference,
} from "../src/lib/theme.js";

function memoryStorage(initial: Record<string, string> = {}): ThemeStorage & {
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

describe("theme preference resolution", () => {
  it("normalizes only system/light/dark and falls back to system", () => {
    expect(normalizeThemePreference("system")).toBe("system");
    expect(normalizeThemePreference("light")).toBe("light");
    expect(normalizeThemePreference("dark")).toBe("dark");
    expect(normalizeThemePreference("auto")).toBe("system");
    expect(normalizeThemePreference("")).toBe("system");
    expect(normalizeThemePreference(null)).toBe("system");
    expect(normalizeThemePreference(undefined)).toBe("system");
  });

  it("resolves system-follow against the current system appearance", () => {
    expect(resolveEffectiveTheme("system", true)).toBe("dark");
    expect(resolveEffectiveTheme("system", false)).toBe("light");
    expect(resolveEffectiveTheme("light", true)).toBe("light");
    expect(resolveEffectiveTheme("dark", false)).toBe("dark");
  });
});

describe("theme preference storage", () => {
  it("reads valid values and falls back to system for missing or invalid values", () => {
    expect(readThemePreference(memoryStorage({ [THEME_STORAGE_KEY]: "dark" }))).toBe("dark");
    expect(readThemePreference(memoryStorage({ [THEME_STORAGE_KEY]: "light" }))).toBe("light");
    expect(readThemePreference(memoryStorage({ [THEME_STORAGE_KEY]: "system" }))).toBe("system");
    expect(readThemePreference(memoryStorage({ [THEME_STORAGE_KEY]: "sepia" }))).toBe("system");
    expect(readThemePreference(memoryStorage())).toBe("system");
    expect(readThemePreference(null)).toBe("system");
  });

  it("writes the preference and reports storage failures without throwing", () => {
    const storage = memoryStorage();
    expect(writeThemePreference("dark", storage)).toBe(true);
    expect(storage.values.get(THEME_STORAGE_KEY)).toBe("dark");

    const throwing: ThemeStorage = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readThemePreference(throwing)).toBe("system");
    expect(writeThemePreference("light", throwing)).toBe(false);
    expect(writeThemePreference("light", null)).toBe(false);
  });

  it("applies the effective theme attribute and color scheme to the document root", () => {
    const root = {
      dataset: {} as DOMStringMap,
      style: {} as CSSStyleDeclaration,
    } as unknown as HTMLElement;
    applyEffectiveTheme("dark", root);
    expect(root.dataset.theme).toBe("dark");
    expect(root.style.colorScheme).toBe("dark");
    applyEffectiveTheme("light", root);
    expect(root.dataset.theme).toBe("light");
    expect(root.style.colorScheme).toBe("light");
  });
});

describe("ThemeMenu rendering contract", () => {
  it("renders an accessible topbar trigger in the server default state", () => {
    const html = renderToStaticMarkup(createElement(ThemeMenu));
    expect(html).toContain('class="icon-btn theme-trigger"');
    expect(html).toContain('aria-label="主题设置：跟随系统（当前浅色）"');
    expect(html).toContain('title="主题设置：跟随系统（当前浅色）"');
    expect(html).toContain('aria-haspopup="menu"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('role="menu"');
  });

  it("renders the three radio options with the current checked item and effective label", () => {
    const html = renderToStaticMarkup(
      createElement(ThemeMenuPanel, {
        id: "theme-menu-test",
        anchorRef: { current: null },
        preference: "system",
        effectiveTheme: "dark",
        onChoose: vi.fn(),
        onClose: vi.fn(),
      }),
    );
    expect(html).toContain('role="menu"');
    expect(html).toContain('aria-label="主题设置"');
    expect(html).toContain("外观主题");
    expect(html).toContain("当前：深色");
    expect(html).toContain('role="menuitemradio"');
    expect(html).toContain("跟随系统");
    expect(html).toContain("随系统外观自动切换浅色或深色");
    expect(html).toContain("浅色");
    expect(html).toContain("始终使用浅色界面");
    expect(html).toContain("深色");
    expect(html).toContain("始终使用深色界面");
    expect((html.match(/role="menuitemradio"/g) ?? []).length).toBe(3);
    expect((html.match(/aria-checked="true"/g) ?? []).length).toBe(1);
    expect((html.match(/aria-checked="false"/g) ?? []).length).toBe(2);
    expect(html).toContain("theme-menu-item is-selected");
    expect(html).toContain("selection-scope-panel theme-menu-panel");
  });
});
